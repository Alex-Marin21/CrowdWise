"""Zone state, predictions and alerts. Formulas: shared/contract.md section 6."""
import json
import logging
import os
import time
from contextvars import ContextVar
from datetime import date, datetime, timedelta
from functools import lru_cache
from threading import Lock
from zlib import crc32

from . import replay

log = logging.getLogger("uvicorn.error")

try:
    from prediction.predict import predict, prefetch
except Exception as e:  # a broken prediction module must not stop the server
    log.warning("prediction.predict not available, using flat predictions: %s", e)
    predict = prefetch = None

try:
    from prediction.weather import RAMP_MIN, predict_with_rain, rain_effect, rain_window_from_csv, without_rain
except Exception as e:
    log.warning("prediction.weather not available, rain forecasts are ignored: %s", e)
    predict_with_rain = rain_effect = rain_window_from_csv = without_rain = None

Rain = tuple[str, str]  # (start, end) of the forecast rain, local ISO strings

# Invented showers for the demo, on every evening that is dry in history.csv ("" = none).
# One every 110 min = every 11 real minutes at REPLAY_SPEED 10, so the jury sees one.
DEMO_RAIN = os.getenv("DEMO_RAIN", "21:20-22:00,23:10-23:50,01:00-01:40,02:50-03:30")

# Hidden demo panel, only for the request that asks for it (see replay.demo_offset):
# "off" = no showers, an ISO time = one shower from then, None = the DEMO_RAIN showers.
demo_rain: ContextVar[str | None] = ContextVar("demo_rain", default=None)
DEMO_RAIN_MINUTES = 40

ZONES = json.loads((replay.ROOT / "shared" / "zones.json").read_text(encoding="utf-8"))["zones"]
ZONE_IDS = {z["id"] for z in ZONES}
STANDS = json.loads((replay.ROOT / "shared" / "stands.json").read_text(encoding="utf-8"))["stands"]
QUEUE_STANDS = [s for s in STANDS if s["category"] in ("food", "coffee", "nightlife") and s["zone_id"]]

MINUTES_AHEAD = (0, 15, 30, 60)
PREVIOUS = {15: 0, 30: 15, 60: 30}  # what the trend compares each prediction with
PREDICTION_TTL = 10  # seconds
QUEUE = {"entrance": (1.0, 100), "food": (0.15, 90)}  # type -> (queue_share, served_per_min)
FULL_ZONE_WAIT = 8000 * 0.15 / 90  # minutes at an average stand when its zone is full (same as food_court)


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


def popularity(stand_id: str) -> float:
    """0.5 to 1.5, fixed per stand. Invented: there is no public data about individual stands."""
    return 0.5 + crc32(stand_id.encode()) % 101 / 100


def queue_level(minutes: int) -> str:
    return "high" if minutes >= 10 else "medium" if minutes >= 5 else "low"


def stand_queues(density_by_zone: dict[str, float]) -> list[dict]:
    """Estimated queue at each food, coffee and nightlife stand, from how full its zone is."""
    queues = []
    for s in QUEUE_STANDS:
        minutes = round(FULL_ZONE_WAIT * min(density_by_zone[s["zone_id"]], 1.2) * popularity(s["id"]))
        queues.append({"stand_id": s["id"], "zone_id": s["zone_id"], "category": s["category"],
                       "wait_minutes": minutes,
                       "queue_level": queue_level(minutes)})
    return queues


def predict_zone(zone_id: str, history: list[dict], minutes_ahead: int, rain: Rain | None = None) -> int:
    """Vlad's predict() (with a rain forecast: predict_with_rain()), or the last known value if it is missing or fails."""
    if rain and predict_with_rain is not None:
        try:
            return max(0, int(predict_with_rain(zone_id, history, minutes_ahead, rain)))
        except Exception:
            log.exception("predict_with_rain() failed for %s +%d min", zone_id, minutes_ahead)
    if predict is not None:
        try:
            return max(0, int(predict(zone_id, history, minutes_ahead)))
        except Exception:
            log.exception("predict() failed for %s +%d min", zone_id, minutes_ahead)
    return history[-1]["count"]


def predict_all(now: datetime, rain: Rain | None = None) -> dict[int, dict[str, int]]:
    steps = [replay.floor_step(now) - i * replay.STEP for i in range(12, -1, -1)]  # last 60 min
    past = [(t, counts) for t in steps if (counts := counts_at(t))]
    histories = {z["id"]: [{"timestamp": t.isoformat(), "count": counts[z["id"]]} for t, counts in past] for z in ZONES}
    try:  # only faster: one question to the model instead of 51
        prefetch(list(histories.items()))
        if rain:
            prefetch([(zid, without_rain(zid, history, rain)) for zid, history in histories.items()])
    except Exception:
        log.exception("prefetch() failed, predicting zone by zone")
    return {m: {zid: predict_zone(zid, history, m, rain) for zid, history in histories.items()}
            for m in MINUTES_AHEAD if m > 0}


def festival_day(t: datetime) -> date:
    return (t - timedelta(hours=6)).date()  # after midnight it is still the same evening


@lru_cache
def demo_showers(day: date) -> list[Rain]:
    if not DEMO_RAIN or rain_window_from_csv is None or rain_window_from_csv(day.isoformat()):
        return []

    def at(clock: str) -> str:
        t = datetime.fromisoformat(f"{day}T{clock}")
        return (t if t.hour >= 6 else t + timedelta(days=1)).isoformat()

    return [tuple(at(clock) for clock in shower.split("-")) for shower in DEMO_RAIN.split(",")]


def showers_of(day: date) -> tuple[Rain, ...]:
    """demo_showers(), or what the demo panel asked for."""
    start = demo_rain.get()
    if start is None:
        return tuple(demo_showers(day))
    if start == "off" or festival_day(datetime.fromisoformat(start)) != day:
        return ()
    return ((start, (datetime.fromisoformat(start) + timedelta(minutes=DEMO_RAIN_MINUTES)).isoformat()),)


def rain_forecast(now: datetime) -> Rain | None:
    """The rain of this evening, now or next: the `rain` column of history.csv, or the demo showers."""
    if rain_window_from_csv is None:
        return None
    day = festival_day(now)
    showers = showers_of(day) or [rain_window_from_csv(day.isoformat())]
    return next((r for r in showers if r and now < datetime.fromisoformat(r[1])), None)


@lru_cache(maxsize=256)
def _counts_at_step(t: datetime, showers: tuple[Rain, ...]) -> dict[str, int] | None:
    counts = replay.counts_at(t)
    for start, end in showers if counts else []:
        if datetime.fromisoformat(start) < t < datetime.fromisoformat(end) + timedelta(minutes=RAMP_MIN):
            return {z: round(n * rain_effect(z, t, (start, end))) for z, n in counts.items()}
    return counts


def counts_at(t: datetime) -> dict[str, int] | None:
    """People per zone at t. history.csv does not know about the demo showers: move the people here."""
    t = replay.floor_step(t)
    return _counts_at_step(t, showers_of(festival_day(t)))


def is_raining(t: datetime, rain: Rain | None) -> bool:
    return rain is not None and datetime.fromisoformat(rain[0]) <= t < datetime.fromisoformat(rain[1])


_cache: dict[tuple, tuple[float, dict[int, dict[str, int]]]] = {}
_cache_lock = Lock()


def predictions(now: datetime, rain: Rain | None = None) -> dict[int, dict[str, int]]:
    """predict_all(), at most once every PREDICTION_TTL. It is slow (about 1 s), so only one request
    computes it; the others get the previous result meanwhile."""
    def fresh(entry):
        return entry is not None and time.monotonic() - entry[0] < PREDICTION_TTL

    key = (rain, replay.demo_offset.get(), demo_rain.get())
    entry = _cache.get(key)
    if fresh(entry):
        return entry[1]
    if not _cache_lock.acquire(blocking=entry is None):
        return entry[1]
    try:
        entry = _cache.get(key)
        if not fresh(entry):
            if key not in _cache and len(_cache) >= 12:  # these come from the URL: do not keep them all
                _cache.clear()
            entry = _cache[key] = (time.monotonic(), predict_all(now, rain))
        return entry[1]
    finally:
        _cache_lock.release()


def get_state(minutes_ahead: int, rain: Rain | None = None) -> dict:
    """rain: another forecast instead of rain_forecast()."""
    now = replay.clock.now()
    rain = rain or rain_forecast(now)
    current = counts_at(now)
    dry = predictions(now)
    predicted = predictions(now, rain) if rain else dry
    by_minutes = {0: current, **predicted}

    counts = by_minutes[minutes_ahead]
    if minutes_ahead == 0:
        # no data before opening time: compare with now, so the trend is "stable"
        previous = counts_at(now - timedelta(minutes=15)) or current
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
            because_of_rain = level(dry[30][zid] / capacity) != "high"
            will_be_crowded.append(alert(zid, "rain_crowding" if because_of_rain else "will_be_crowded", 30))

    return {
        "time": (now + timedelta(minutes=minutes_ahead)).isoformat(),
        "minutes_ahead": minutes_ahead,
        "is_prediction": minutes_ahead > 0,
        "mode": "replay",
        "raining": is_raining(now + timedelta(minutes=minutes_ahead), rain),
        "zones": zones,
        "alerts": overcrowded + will_be_crowded,
        "queues": stand_queues({z["id"]: counts[z["id"]] / z["capacity"] for z in ZONES}),
    }


def alert(zone_id: str, kind: str, in_minutes: int) -> dict:
    return {"zone_id": zone_id, "level": "high", "type": kind,
            "message_key": f"alert.{kind}", "in_minutes": in_minutes}
