"""CrowdWise AI - crowd prediction (contract section 5.5).

    from prediction.predict import predict
    predict("nibiru_arena", history, 30)  -> int

history = [{"timestamp": "2026-07-17T22:00:00", "count": 14210}, ...]
          last 60 min of the zone, ascending, ~5 min step, last item = now.

How it works (explainable in one sentence for the jury):
  "typical day for this zone and time" + "how today differs from typical right now"
  + "who is on stage now and who starts soon (popularity 1-10)" -> gradient boosting
  model per horizon (15/30/60), trained on 16-24 Jul and tested on unseen days.
If model.pkl is missing or cannot be loaded, the same profile logic runs without
the model (features.profile_forecast), so predict() never fails because of the model.

Loads history.csv / events.csv / zones.json once at import. No network.
"""
import pickle
import warnings

import numpy as np
import pandas as pd


try:                                      # imported as a package: from prediction.predict import predict
    from .features import HERE, Context, data_paths, finish, lag_densities, profile_forecast
except ImportError:                       # run as a script or with prediction/ on sys.path
    from features import HERE, Context, data_paths, finish, lag_densities, profile_forecast

_paths = data_paths()
_ctx = Context(_paths["zones"], _paths["events"], _paths["lineup"], pd.read_csv(_paths["history"]))

_models, _features, MODEL_OK = {}, None, False
try:
    with open(HERE / "model.pkl", "rb") as f:
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")          # sklearn version warnings
            _bundle = pickle.load(f)
    _models, _features = _bundle["models"], _bundle["features"]
    MODEL_OK = True
except Exception as e:                               # missing file, other sklearn version, ...
    print(f"[prediction] model.pkl not loaded ({e.__class__.__name__}): using profile fallback. "
          f"Run `python prediction/train.py` to rebuild it.")

MAX_DENSITY = 1.25                                   # a zone can be packed a bit over capacity, not more


_ready = {}                                          # model answers computed by prefetch()


def _key(zone_id, now, lags, h):
    return zone_id, now, tuple(lags.values()), h


def prefetch(items: list[tuple[str, list[dict]]]) -> None:
    """Optional, only for speed: ask the model once for many zones, [(zone_id, history), ...].
    predict() gives the same numbers without it, but one model call per zone (about 20 ms each)."""
    if not MODEL_OK:
        return
    if len(_ready) > 5000:
        _ready.clear()
    rows = [(z, *lag_densities(history, _ctx.capacity[z])) for z, history in items]
    for h, model in _models.items():
        todo = [r for r in rows if _key(*r, h) not in _ready]
        if todo:
            feats = [finish({**lags, **_ctx.context_features(z, now, h)}) for z, now, lags in todo]
            x = pd.DataFrame([[f[c] for c in _features] for f in feats], columns=_features, dtype=float)
            _ready.update({_key(*r, h): float(d) for r, d in zip(todo, model.predict(x))})


def _density(zone_id, now, lags, h):
    """Predicted density at now + h for a trained horizon h."""
    d = _ready.get(_key(zone_id, now, lags, h))
    if d is not None:
        return min(max(d, 0.0), MAX_DENSITY)
    row = finish({**lags, **_ctx.context_features(zone_id, now, h)})
    if MODEL_OK and h in _models:
        x = pd.DataFrame([[row[c] for c in _features]], columns=_features, dtype=float)
        d = float(_models[h].predict(x)[0])
    else:
        d = profile_forecast(row, h)
    return min(max(d, 0.0), MAX_DENSITY)


def predict(zone_id: str, history: list[dict], minutes_ahead: int) -> int:
    """Return the estimated people count (int >= 0) in zone_id at now + minutes_ahead.
    now = history[-1]["timestamp"]. minutes_ahead 0 returns the current count.
    Values between the trained horizons (15/30/60) are interpolated; above 60 use 60."""
    if zone_id not in _ctx.capacity:
        raise ValueError(f"unknown_zone: Zone '{zone_id}' does not exist")
    if not history:
        raise ValueError("missing_parameter: history is empty")
    minutes_ahead = int(minutes_ahead)
    if minutes_ahead < 0:
        raise ValueError("invalid_minutes_ahead: must be >= 0")
    if minutes_ahead == 0:
        return max(int(round(float(history[-1]["count"]))), 0)

    cap = _ctx.capacity[zone_id]
    now, lags = lag_densities(history, cap)
    known = [0, 15, 30, 60]
    m = min(minutes_ahead, 60)
    lo = max(k for k in known if k <= m)
    hi = min(k for k in known if k >= m)
    d_lo = lags["dens_now"] if lo == 0 else _density(zone_id, now, lags, lo)
    if hi == lo:
        d = d_lo
    else:
        d_hi = _density(zone_id, now, lags, hi)
        d = d_lo + (d_hi - d_lo) * (m - lo) / (hi - lo)
    return max(int(round(d * cap)), 0)


def explain(zone_id: str, history: list[dict], minutes_ahead: int) -> dict:
    """Optional helper (not in the contract): the main drivers behind a prediction.
    Useful for debugging and for the pitch. Field names are English, values are data."""
    cap = _ctx.capacity[zone_id]
    now, lags = lag_densities(history, cap)
    h = min((15, 30, 60), key=lambda k: abs(k - minutes_ahead))
    row = finish({**lags, **_ctx.context_features(zone_id, now, h)})
    target = now + pd.Timedelta(minutes=minutes_ahead)
    return dict(
        zone_id=zone_id, now=now.isoformat(), target=target.isoformat(),
        count_now=int(round(lags["dens_now"] * cap)),
        count_predicted=predict(zone_id, history, minutes_ahead),
        typical_count_at_target=int(round(row["profile_target"] * cap)),
        today_vs_typical=round(row["ratio_to_profile"], 2),
        change_last_15_min=int(round(row["trend_15"] * cap)),
        show_now=_ctx.event_at(zone_id, now),
        show_at_target=_ctx.event_at(zone_id, target),
        next_show_in_minutes=None if row["min_to_next"] >= 180 else int(row["min_to_next"]),
        arena_show_at_target=_ctx.event_at("nibiru_arena", target),
        model="gradient_boosting" if MODEL_OK else "profile_fallback",
    )


def history_from_csv(zone_id: str, now: str, minutes: int = 60) -> list[dict]:
    """Build the `history` argument from history.csv (for tests, demo and replay)."""
    df = _history_df()
    now = pd.Timestamp(now)
    d = df[(df.zone_id == zone_id) & (df.ts > now - pd.Timedelta(minutes=minutes + 1)) & (df.ts <= now)]
    return [{"timestamp": t.isoformat(), "count": int(c)} for t, c in zip(d.ts, d.people_count)]


_hist_cache = None


def _history_df():
    global _hist_cache
    if _hist_cache is None:
        df = pd.read_csv(_paths["history"], usecols=["timestamp", "zone_id", "people_count"])
        df["ts"] = pd.to_datetime(df["timestamp"])
        _hist_cache = df.sort_values(["zone_id", "ts"])
    return _hist_cache


if __name__ == "__main__":
    import json
    import sys
    t = sys.argv[1] if len(sys.argv) > 1 else "2026-07-17T23:00:00"
    print(f"{'zone':<16}{'now':>8}{'+15':>8}{'+30':>8}{'+60':>8}   drivers")
    for z in _ctx.zone_ids:
        hst = history_from_csv(z, t)
        vals = [predict(z, hst, m) for m in (0, 15, 30, 60)]
        e = explain(z, hst, 30)
        info = ", ".join(f"{k}={v}" for k, v in
                         [("show_now", e["show_now"]), ("at+30", e["show_at_target"]),
                          ("arena+30", e["arena_show_at_target"])] if v)
        print(f"{z:<16}" + "".join(f"{v:>8,}" for v in vals) + "   " + info)
    print("\nexplain('nibiru_arena', +30):")
    print(json.dumps(explain("nibiru_arena", history_from_csv("nibiru_arena", t), 30), indent=2))
