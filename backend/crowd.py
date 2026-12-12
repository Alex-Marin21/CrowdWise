"""Zone state, predictions and alerts. Formulas: shared/contract.md section 6."""
import json
import logging
import time
from datetime import datetime, timedelta

from . import replay

log = logging.getLogger("uvicorn.error")

try:
    from prediction.predict import predict
except Exception as e:  # a broken prediction module must not stop the server
    log.warning("prediction.predict not available, using flat predictions: %s", e)
    predict = None

ZONES = json.loads((replay.ROOT / "shared" / "zones.json").read_text(encoding="utf-8"))["zones"]
ZONE_IDS = {z["id"] for z in ZONES}

MINUTES_AHEAD = (0, 15, 30, 60)
PREVIOUS = {15: 0, 30: 15, 60: 30}  # what the trend compares each prediction with
PREDICTION_TTL = 10  # seconds
QUEUE = {"entrance": (1.0, 100), "food": (0.15, 90)}  # type -> (queue_share, served_per_min)


def level(density: float) -> str:
    return "high" if density >= 0.8 else "medium" if density >= 0.5 else "low"


def trend(density: float, previous: float) -> str:
    delta = density - previous
    return "up" if delta >= 0.05 else "down" if delta <= -0.05 else "stable"


def wait_minutes(zone_type: str, count: int) -> int | None:
    if zone_type not in QUEUE:
        return None
    share, served_per_min = QUEUE[zone_type]
    return round(count * share / served_per_min)


def predict_zone(zone_id: str, history: list[dict], minutes_ahead: int) -> int:
    """Vlad's predict(), or the last known value if it is missing or fails."""
    if predict is not None:
        try:
            return max(0, int(predict(zone_id, history, minutes_ahead)))
        except Exception:
            log.exception("predict() failed for %s +%d min", zone_id, minutes_ahead)
    return history[-1]["count"]


def predict_all(now: datetime) -> dict[int, dict[str, int]]:
    steps = [replay.floor_step(now) - i * replay.STEP for i in range(12, -1, -1)]  # last 60 min
    past = [(t, counts) for t in steps if (counts := replay.counts_at(t))]
    result = {m: {} for m in MINUTES_AHEAD if m > 0}
    for zone in ZONES:
        zid = zone["id"]
        history = [{"timestamp": t.isoformat(), "count": counts[zid]} for t, counts in past]
        for m in result:
            result[m][zid] = predict_zone(zid, history, m)
    return result


_cache: tuple[float, dict[int, dict[str, int]]] | None = None


def predictions(now: datetime) -> dict[int, dict[str, int]]:
    global _cache
    cached = _cache
    if cached is None or time.monotonic() - cached[0] >= PREDICTION_TTL:
        cached = _cache = (time.monotonic(), predict_all(now))
    return cached[1]


def get_state(minutes_ahead: int) -> dict:
    now = replay.clock.now()
    current = replay.counts_at(now)
    predicted = predictions(now)
    by_minutes = {0: current, **predicted}

    counts = by_minutes[minutes_ahead]
    if minutes_ahead == 0:
        # no data before opening time: compare with now, so the trend is "stable"
        previous = replay.counts_at(now - timedelta(minutes=15)) or current
    else:
        previous = by_minutes[PREVIOUS[minutes_ahead]]

    zones, overcrowded, will_be_crowded = [], [], []
    for zone in ZONES:
        zid, capacity = zone["id"], zone["capacity"]
        density = counts[zid] / capacity
        zones.append({
            "id": zid,
            "count": counts[zid],
            "density": round(density, 2),
            "level": level(density),
            "trend": trend(density, previous[zid] / capacity),
            "wait_minutes": wait_minutes(zone["type"], counts[zid]),
            "source": "prediction" if minutes_ahead > 0 else "replay",
        })
        if level(density) == "high":
            overcrowded.append(alert(zid, "overcrowded", 0))
        elif minutes_ahead == 0 and level(predicted[30][zid] / capacity) == "high":
            will_be_crowded.append(alert(zid, "will_be_crowded", 30))

    return {
        "time": (now + timedelta(minutes=minutes_ahead)).isoformat(),
        "minutes_ahead": minutes_ahead,
        "is_prediction": minutes_ahead > 0,
        "mode": "replay",
        "zones": zones,
        "alerts": overcrowded + will_be_crowded,
    }


def alert(zone_id: str, kind: str, in_minutes: int) -> dict:
    return {"zone_id": zone_id, "level": "high", "type": kind,
            "message_key": f"alert.{kind}", "in_minutes": in_minutes}
