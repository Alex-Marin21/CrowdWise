"""CrowdWise AI - rain-aware prediction (Vlad).

    from prediction.weather import predict_with_rain
    predict_with_rain("food_court", history, 30, rain=("2026-07-21T19:00", "2026-07-21T21:30"))

predict() alone cannot know that rain will start in 20 minutes: it only sees counts and the
show schedule. This layer adds the weather forecast on top of it:

    rain-aware count = predict() x rain effect at the target time / rain effect now

The rain effect per zone is MEASURED from the data (the storm on 21 Jul): how full each zone was
during the rain compared with its typical day at the same hour. Open-air zones empty
(~25% of normal), Food Court and Beer Garden fill up. People take a few minutes to move,
so the effect ramps in and out over RAMP_MIN minutes.

Dividing by the effect "now" avoids counting the rain twice: if it already rains, the live
counts (and so predict()) already show it; if the rain stops before the target, zones recover.

Where the forecast comes from: in production a weather API for Costinesti; in the demo the
organizer types the rain window (or we use the `rain` column of history.csv).
Caveat: the history has ONE rainy evening, so the factors are a simple measured average,
not something the model learned across many storms.
"""
import pandas as pd

try:
    from .features import Context, data_paths
    from .predict import predict
except ImportError:
    from features import Context, data_paths
    from predict import predict

RAMP_MIN = 10            # minutes for people to move once it starts / stops raining
HIGH = 0.8               # contract: level "high" from 0.8
FACTOR_LIMITS = (0.15, 2.0)
MIN_TYPICAL = 0.03       # zones below 3% full during the storm get the whole-park effect (too few people to measure)

_paths = data_paths()
_hist = pd.read_csv(_paths["history"])


def _measure_rain_factors(hist):
    """Density during rain / typical density (profile from dry days), per zone."""
    rainy = hist[hist["rain"].astype(bool)]
    if rainy.empty:
        return {}
    ctx = Context(_paths["zones"], _paths["events"], _paths["lineup"],
                  hist[~hist["date"].isin(rainy["date"].unique())])
    rainy = rainy.assign(prof=[ctx.profile_at(z, ctx.is_fest(t), t)
                               for z, t in zip(rainy.zone_id, rainy.timestamp)])
    g = rainy.groupby("zone_id")[["density", "prof"]].mean()
    cap = rainy.groupby("zone_id")["capacity"].first()
    # whole park: people during rain / typical people (used for zones that were nearly empty anyway)
    park = (g.density * cap).sum() / (g.prof * cap).sum()
    lo, hi = FACTOR_LIMITS
    return {z: float(min(max(r.density / r.prof if r.prof >= MIN_TYPICAL else park, lo), hi))
            for z, r in g.iterrows()}


RAIN_FACTOR = _measure_rain_factors(_hist)
CAPACITY = Context(_paths["zones"], _paths["events"], _paths["lineup"]).capacity


def rain_window_from_csv(day: str):
    """(start, end) of the rain on a given festival day from history.csv, or None."""
    r = _hist[(_hist["date"] == day) & _hist["rain"].astype(bool)]
    if r.empty:
        return None
    return r["timestamp"].min(), (pd.Timestamp(r["timestamp"].max()) + pd.Timedelta(minutes=5)).isoformat()


def rain_effect(zone_id: str, ts, rain) -> float:
    """Multiplier for zone_id at time ts (1.0 = no effect). rain = (start, end) or None."""
    if not rain:
        return 1.0
    f = RAIN_FACTOR.get(zone_id, 1.0)
    ts, start, end = pd.Timestamp(ts), pd.Timestamp(rain[0]), pd.Timestamp(rain[1])
    m_in = (ts - start).total_seconds() / 60          # minutes since rain started
    m_out = (ts - end).total_seconds() / 60           # minutes since rain stopped
    if m_in <= 0:
        w = 0.0
    elif m_out <= 0:
        w = min(m_in / RAMP_MIN, 1.0)
    else:
        w = min(m_in / RAMP_MIN, 1.0) * max(1 - m_out / RAMP_MIN, 0.0)
    return 1 + (f - 1) * w


def without_rain(zone_id: str, history: list[dict], rain) -> list[dict]:
    """The same history, as full as the zone would have been on a dry evening."""
    return [dict(h, count=h["count"] / rain_effect(zone_id, h["timestamp"], rain)) for h in history]


def predict_with_rain(zone_id: str, history: list[dict], minutes_ahead: int, rain=None) -> int:
    """predict() corrected with a rain forecast. rain = (start_iso, end_iso) or None (dry: same as predict)."""
    if not rain or minutes_ahead <= 0:
        return predict(zone_id, history, minutes_ahead)
    now = pd.Timestamp(history[-1]["timestamp"])
    target = now + pd.Timedelta(minutes=int(minutes_ahead))
    if not pd.Timestamp(rain[0]) < target <= pd.Timestamp(rain[1]):
        # dry at the target time: predict() already pulls zones back towards their typical day
        # (tested on another season: better than correcting for the rain that just stopped)
        return predict(zone_id, history, minutes_ahead)
    # 1. remove the rain from the history: how full the zone would be if it were dry
    dry_history = without_rain(zone_id, history, rain)
    # 2. predict as on a dry day, 3. apply the rain effect at the target time
    dry = predict(zone_id, dry_history, minutes_ahead)
    return max(int(round(dry * rain_effect(zone_id, target, rain))), 0)


def rain_alerts(histories: dict, rain, minutes_ahead: int = 30) -> list[dict]:
    """Zones that turn red at now + minutes_ahead BECAUSE of the rain (not red without it).
    histories = {zone_id: history}. Same alert shape as the server's alerts."""
    alerts = []
    for z, h in histories.items():
        if not h:
            continue
        cap = CAPACITY[z]
        dry = predict(z, h, minutes_ahead) / cap
        wet = predict_with_rain(z, h, minutes_ahead, rain) / cap
        if wet >= HIGH > dry:
            alerts.append({"zone_id": z, "level": "high", "type": "rain_crowding",
                           "message_key": "alert.rain_crowding", "in_minutes": minutes_ahead})
    return alerts


if __name__ == "__main__":
    import sys
    try:
        from .predict import history_from_csv
    except ImportError:
        from predict import history_from_csv
    now = sys.argv[1] if len(sys.argv) > 1 else "2026-07-21T18:45:00"
    start = sys.argv[2] if len(sys.argv) > 2 else "2026-07-21T19:00:00"
    end = sys.argv[3] if len(sys.argv) > 3 else "2026-07-21T21:30:00"
    rain = (start, end)
    print(f"Now {now}, rain forecast {start} -> {end}\n")
    print("Rain effect measured on 21 Jul (1.00 = no change):")
    for z, f in sorted(RAIN_FACTOR.items(), key=lambda kv: kv[1]):
        print(f"  {z:<16}{f:5.2f}")
    print(f"\n{'zone':<16}{'now':>7}{'+30 dry':>9}{'+30 rain':>10}{'+60 dry':>9}{'+60 rain':>10}")
    for z in sorted(CAPACITY, key=lambda z: RAIN_FACTOR.get(z, 1)):
        h = history_from_csv(z, now)
        if not h:
            continue
        v = [h[-1]["count"], predict(z, h, 30), predict_with_rain(z, h, 30, rain),
             predict(z, h, 60), predict_with_rain(z, h, 60, rain)]
        print(f"{z:<16}" + f"{v[0]:>7,}{v[1]:>9,}{v[2]:>10,}{v[3]:>9,}{v[4]:>10,}")
