"""Shared feature code for training (train.py) and inference (predict.py).

Both sides call the same functions, so the model always sees features
computed the same way.
"""
import json
import os
from pathlib import Path

import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
REPO = HERE.parent

HORIZONS = (15, 30, 60)          # models are trained for these; other values are interpolated
LAGS = (5, 15, 30, 60)           # minutes back, read from the 60-min history window
DAY_START_HOUR = 12              # a timestamp before 12:00 belongs to the previous festival day


def _find(name, candidates):
    env = os.environ.get("CROWDWISE_DATA")
    if env:
        candidates = [Path(env)] + list(candidates)
    for d in candidates:
        if (Path(d) / name).exists():
            return Path(d) / name
    raise FileNotFoundError(f"{name} not found in {[str(c) for c in candidates]} (set CROWDWISE_DATA)")


def data_paths():
    data_dirs = [REPO / "backend" / "data", REPO / "nibiru" / "data", REPO / "data", HERE / "data"]
    return dict(
        history=_find("history.csv", data_dirs),
        events=_find("events.csv", data_dirs),
        zones=_find("zones.json", [REPO / "shared", REPO / "backend" / "data", REPO / "nibiru", HERE / "data"]),
        lineup=HERE / "lineup.csv",
    )


def load_zones(path):
    zones = json.loads(Path(path).read_text(encoding="utf-8"))
    return zones["zones"] if isinstance(zones, dict) else zones


def festival_day(ts):
    """Date of the festival day a timestamp belongs to (01:30 on the 18th -> the 17th)."""
    ts = pd.Timestamp(ts)
    d = ts.normalize()
    return d - pd.Timedelta(days=1) if ts.hour < DAY_START_HOUR else d


def hours_into_day(ts):
    """Hours since midnight of the festival day: 23:00 -> 23.0, 01:30 next day -> 25.5."""
    ts = pd.Timestamp(ts)
    return (ts - festival_day(ts)).total_seconds() / 3600.0


class Context:
    """Static knowledge loaded once: zones, show schedule + popularity, festival days, profile."""

    def __init__(self, zones_path, events_path, lineup_path, history_df=None):
        self.zones = load_zones(zones_path)
        self.zone_ids = [z["id"] for z in self.zones]
        self.zone_code = {z: i for i, z in enumerate(self.zone_ids)}
        self.capacity = {z["id"]: float(z["capacity"]) for z in self.zones}

        ev = pd.read_csv(events_path, parse_dates=["start", "end"])
        lu = pd.read_csv(lineup_path)
        pop = dict(zip(lu.artist, lu.popularity))
        base = ev["name"].str.replace(r"\s+\d+$", "", regex=True)
        ev["popularity"] = ev["name"].map(pop).fillna(base.map(pop)).fillna(3).astype(float)
        self.events = ev
        self._ev = {}
        for zid in self.zone_ids:
            e = ev[ev.zone_id == zid]
            self._ev[zid] = (e.start.values.astype("datetime64[m]"), e.end.values.astype("datetime64[m]"),
                             e.popularity.values, e["name"].values)
        # festival days = days with a festival label other than "none"
        self.fest_days = set(pd.to_datetime(ev.loc[ev.festival != "none", "date"]).dt.normalize())
        self.profile = None
        if history_df is not None:
            self.build_profile(history_df)

    # ---- typical day ("profile"): mean density by zone, festival/normal day, time of day
    def build_profile(self, df):
        d = df.copy()
        d["is_fest"] = (d["festival"] != "none").astype(int)
        d["slot"] = (d["minutes_since_open"] // 15).astype(int)
        p = d.groupby(["zone_id", "is_fest", "slot"])["density"].mean()
        self.profile = {k: v for k, v in p.items()}
        self.max_slot = int(d["slot"].max())

    def profile_at(self, zone_id, is_fest, ts):
        slot = int((hours_into_day(ts) - 14) * 60 // 15)
        slot = min(max(slot, 0), self.max_slot)
        return self.profile.get((zone_id, is_fest, slot), 0.0)

    def is_fest(self, ts):
        return int(festival_day(ts) in self.fest_days)

    # ---- show schedule
    def _pop_at(self, zone_id, t):
        s, e, p, _ = self._ev[zone_id]
        on = (s <= t) & (t < e)
        return float(p[on].max()) if on.any() else 0.0

    def event_at(self, zone_id, ts):
        s, e, _, n = self._ev[zone_id]
        t = np.datetime64(pd.Timestamp(ts), "m")
        on = (s <= t) & (t < e)
        return str(n[on][0]) if on.any() else None

    def context_features(self, zone_id, now, minutes_ahead):
        """Everything that does not depend on the live counts."""
        now = pd.Timestamp(now)
        t0 = np.datetime64(now, "m")
        th = t0 + np.timedelta64(int(minutes_ahead), "m")
        s, _, p, _ = self._ev[zone_id]
        mins = (s - t0).astype("timedelta64[m]").astype(float)
        up = mins > 0
        if up.any():
            i = np.argmin(np.where(up, mins, np.inf))
            min_to_next, pop_next = min(mins[i], 180.0), float(p[i])
        else:
            min_to_next, pop_next = 180.0, 0.0
        fest = self.is_fest(now)
        target_ts = now + pd.Timedelta(minutes=int(minutes_ahead))
        return dict(
            zone_code=self.zone_code[zone_id],
            capacity=self.capacity[zone_id],
            hour_f=hours_into_day(now),
            is_fest=fest,
            pop_now=self._pop_at(zone_id, t0),
            pop_target=self._pop_at(zone_id, th),
            min_to_next=min_to_next,
            pop_next=pop_next,
            arena_pop_now=self._pop_at("nibiru_arena", t0),
            arena_pop_target=self._pop_at("nibiru_arena", th),
            profile_now=self.profile_at(zone_id, fest, now),
            profile_target=self.profile_at(zone_id, fest, target_ts),
        )


def lag_densities(history, capacity):
    """history: [{"timestamp", "count"}, ...] ascending, last = now.
    Returns density now and LAGS minutes back (linear interpolation; if the window
    is shorter, the oldest value is reused)."""
    ts = pd.to_datetime([h["timestamp"] for h in history])
    cnt = np.array([float(h["count"]) for h in history])
    order = np.argsort(ts.values)
    ts, cnt = ts[order], cnt[order]
    now = ts[-1]
    rel = (ts - now).total_seconds().values / 60.0           # <= 0
    out = {"dens_now": cnt[-1] / capacity}
    for lag in LAGS:
        out[f"dens_lag{lag}"] = float(np.interp(-lag, rel, cnt)) / capacity if len(rel) > 1 else cnt[-1] / capacity
    return now, out


FEATURES = ["zone_code", "capacity", "hour_f", "is_fest",
            "dens_now"] + [f"dens_lag{l}" for l in LAGS] + [
            "trend_15", "trend_60",
            "pop_now", "pop_target", "min_to_next", "pop_next", "arena_pop_now", "arena_pop_target",
            "profile_now", "profile_target", "ratio_to_profile"]


def finish(row):
    row["trend_15"] = row["dens_now"] - row["dens_lag15"]
    row["trend_60"] = row["dens_now"] - row["dens_lag60"]
    row["ratio_to_profile"] = min(row["dens_now"] / max(row["profile_now"], 0.02), 5.0)
    return row


def profile_forecast(row, minutes_ahead):
    """Explainable fallback: typical density at the target time, scaled by how far
    today is from typical right now. The scaling fades with the horizon."""
    w = np.exp(-minutes_ahead / 45.0)
    r = row["ratio_to_profile"]
    r = min(max(r, 0.3), 3.0)
    pred = row["profile_target"] * (1 + (r - 1) * w)
    if row["profile_target"] < 0.02:               # nothing typical here: drift slowly from now
        pred = row["dens_now"] * (0.5 + 0.5 * w)
    return max(pred, 0.0)