"""Command Center: the organizer sees what comes in the next hour, why, and what to prepare.

Nothing here is a fixed text or a guess of a language model. Nobody is "moved": the app anticipates, the crew prepares.
  1. the predictions (prediction/) say which zone gets too full, when, and how fast it fills (prepare())
  2. from that: the time it reaches 80% and 100%, the extra crew, the accesses (graph.json) where it stands
  3. options the organizer controls are simulated: moving a show, the free stands shown in the app, the rain
     (`tested` = how many were simulated)
The answers have ids and numbers only, the app writes the sentences (RO/EN).
"""
from datetime import datetime, timedelta
from functools import lru_cache
import math

from . import balance, crowd, replay, routing, whatif

# Assumptions (estimates, shown in the app)
STAFF_PER = 250  # one more person of the crew for every 250 more visitors
FULL = 0.8  # "high" level of the contract
MAIN_ACCESSES = 2  # the busiest neighbour zones get the extra crew
SHOW_NOTICE = 30  # minutes; a show cannot be moved to start sooner than this
MIN_RED_SAVED = 15  # zone-minutes; below this moving a show is not worth it
MIN_QUEUE_SAVED = 1.0  # minutes on average
RAIN_NOTICE = 45  # minutes
RAIN_GROWTH = 0.10  # density

ZONES = {z["id"]: z for z in crowd.ZONES}
INSIDE = [z["id"] for z in whatif.INSIDE if z["type"] != "medical"]
PROGRAM_AHEAD = 120  # minutes


def density(counts: dict[str, int], zone_id: str) -> float:
    return counts[zone_id] / ZONES[zone_id]["capacity"]


def event_in(zone_id: str, start: datetime, end: datetime) -> dict | None:
    """The biggest show of the zone between start and end: the reason why it fills up."""
    events = [e for e in program(start) if e["zone_id"] == zone_id
              and datetime.fromisoformat(e["start"]) <= end and datetime.fromisoformat(e["end"]) >= start]
    best = max(events, key=lambda e: e["pull"], default=None)
    return best and {k: best[k] for k in ("name", "start", "end")}


def program(now: datetime) -> list[dict]:
    day, _ = whatif.evening(now)
    return sorted(({"zone_id": e["zone_id"], "name": e["name"], "pull": e["pull"],
                    "start": whatif.clock(day, e["start"]), "end": whatif.clock(day, e["end"])}
                   for e in whatif.program(day)), key=lambda e: e["start"])


def crossing(by_minutes: dict[int, float], threshold: float) -> int | None:
    """Minutes from now when the zone reaches `threshold`: straight line between the predictions (0/15/30/60).
    0 = already there, None = not in the next hour."""
    points = sorted(by_minutes.items())
    if points[0][1] >= threshold:
        return 0
    for (m1, d1), (m2, d2) in zip(points, points[1:]):
        if d1 < threshold <= d2:
            return round(m1 + (threshold - d1) / (d2 - d1) * (m2 - m1))
    return None


def accesses(zone_id: str, counts: dict[str, int]) -> list[dict]:
    """The neighbour zones in shared/graph.json: the ways people come in. Busiest first."""
    found = {}
    for e in routing.EDGES:
        if zone_id in (e["from"], e["to"]):
            other = e["to"] if e["from"] == zone_id else e["from"]
            found[other] = {"zone_id": other, "walk_minutes": e["walk_minutes"],
                            "people_now": counts[other], "density_now": round(density(counts, other), 2)}
    return sorted(found.values(), key=lambda a: -a["people_now"])


def prepare(zone_id: str, horizons: dict[int, dict[str, int]], now: datetime) -> dict | None:
    """A zone that is, or will be, too full: what comes, when, and what to prepare. Nobody is moved.
    pace      people per minute, from now to the predicted peak
    at_80/100 minutes until it is full / over capacity (between two predictions: a straight line)
    staff     STAFF_PER visitors more = one more person of the crew (our assumption, shown in the app)
    accesses  the neighbour zones in the graph, where the extra crew stands"""
    capacity = ZONES[zone_id]["capacity"]
    by_minutes = {m: density(c, zone_id) for m, c in horizons.items()}
    over = [m for m, d in sorted(by_minutes.items()) if crowd.level(d) == "high"]
    if not over:
        return None
    peak = max(by_minutes, key=by_minutes.get)
    people_now, people_peak = horizons[0][zone_id], horizons[peak][zone_id]
    pace = (people_peak - people_now) / peak if peak else 0.0
    extra = max(people_peak - people_now, people_peak - FULL * capacity, 0)
    at_100 = crossing(by_minutes, 1.0)
    roads = accesses(zone_id, horizons[0])
    return {
        "id": f"prepare-{zone_id}", "kind": "prepare", "zone_id": zone_id,
        "severity": "high" if by_minutes[peak] >= 1 or 0 in over else "medium",
        "in_minutes": over[0], "peak_in": peak,
        "density_now": round(by_minutes[0], 2), "density_peak": round(by_minutes[peak], 2),
        "people_now": people_now, "people_peak": people_peak, "capacity": capacity,
        "pace": round(pace, 1),
        "at_80": crossing(by_minutes, FULL), "at_100": at_100,
        "extra_people": round(extra), "staff_per": STAFF_PER, "staff": math.ceil(extra / STAFF_PER),
        "accesses": roads, "main_accesses": [a["zone_id"] for a in roads[:MAIN_ACCESSES]],
        # over capacity in the next hour: prepare the controlled access for that moment
        "controlled_access_in": at_100,
        "event": event_in(zone_id, now, now + timedelta(minutes=max(peak, 15))),
        "tested": 0,
    }


def share_queues(now: datetime, counts: dict[str, int]) -> dict | None:
    spread = balance.balance({z: density(counts, z) for z in ZONES})
    before, same, after = spread["now"], spread["same_tip"], spread["crowdwise"]
    if before["total_minutes"] - after["total_minutes"] < MIN_QUEUE_SAVED:
        return None
    tips = [{"from_stand_id": t["from_stand_id"], **to} for t in after["tips"] for to in t["to"]]
    busiest = max(after["queues"], key=lambda q: next(b["wait_minutes"] for b in before["queues"] if b["stand_id"] == q["stand_id"]))
    return {
        "id": "queues", "kind": "queues", "zone_id": busiest["zone_id"], "severity": "medium" if before["longest_wait"] >= 12 else "opportunity",
        "in_minutes": 0, "minutes_before": before["total_minutes"], "minutes_same_tip": same["total_minutes"],
        "minutes_after": after["total_minutes"], "longest_before": before["longest_wait"], "longest_after": after["longest_wait"],
        "people": after["moved_people"], "app_share": spread["app_share"],
        "tips": sorted(tips, key=lambda t: -t["people"])[:4], "tested": 2,
    }


def move_a_show(now: datetime) -> dict | None:
    options, plan = [], 0
    for s in whatif.shows(now):
        for shift in s["shifts"]:
            start = datetime.fromisoformat(s["start"])
            if start + timedelta(minutes=min(shift, 0)) < now + timedelta(minutes=SHOW_NOTICE):
                continue
            red = whatif.move_show(now, s["id"], shift)["red_minutes"]
            plan = red["plan"]
            options.append({"show_id": s["id"], "name": s["name"], "zone_id": s["zone_id"], "start": s["start"],
                            "shift": shift, "red_minutes": red["change"]})
    options.sort(key=lambda o: o["red_minutes"])
    if not options or plan - options[0]["red_minutes"] < MIN_RED_SAVED:
        return None
    best = options[0]
    start = datetime.fromisoformat(best["start"])
    return {"id": f"show-{best['show_id']}", "kind": "show", "zone_id": best["zone_id"], "severity": "opportunity",
            "in_minutes": round((start - now).total_seconds() / 60), "show": best,
            "new_start": (start + timedelta(minutes=best["shift"])).isoformat(),
            "red_before": plan, "red_after": best["red_minutes"], "options": options, "tested": len(options)}


def prepare_for_rain(now: datetime, rain, dry: dict[int, dict[str, int]], wet: dict[int, dict[str, int]]) -> dict | None:
    if not rain:
        return None
    wait = (datetime.fromisoformat(rain[0]) - now).total_seconds() / 60
    if not 0 < wait <= RAIN_NOTICE:
        return None
    growth = []
    for z in INSIDE:
        m = max(wet, key=lambda m: density(wet[m], z) - density(dry[m], z))
        if density(wet[m], z) - density(dry[m], z) >= RAIN_GROWTH:
            growth.append({"zone_id": z, "in_minutes": m, "people": wet[m][z] - dry[m][z],
                           "density_dry": round(density(dry[m], z), 2), "density_rain": round(density(wet[m], z), 2)})
    if not growth:
        return None
    growth.sort(key=lambda g: -g["density_rain"])
    return {"id": f"rain-{rain[0]}", "kind": "rain", "zone_id": growth[0]["zone_id"],
            "severity": "medium" if crowd.level(growth[0]["density_rain"]) == "high" else "opportunity",
            "in_minutes": round(wait), "start": rain[0], "end": rain[1], "growth": growth[:3], "tested": 2}


SEVERITY = {"high": 0, "medium": 1, "opportunity": 2}


def decide(now: datetime) -> list[dict]:
    """Most urgent first."""
    rain = crowd.rain_forecast(now)
    # not crowd.predictions(): its cache can be a few minutes old, and _report() keeps this answer for 5 minutes
    current, dry = crowd.counts_at(now), crowd.predict_all(now)
    predicted = crowd.predict_all(now, rain) if rain else dry
    horizons = {0: current, **predicted}

    def urgency(z):
        return -max(max(density(c, z) - 0.8, 0) * ZONES[z]["capacity"] / (1 + m / 30) for m, c in horizons.items())

    decisions = [d for z in sorted(INSIDE, key=urgency) if (d := prepare(z, horizons, now))]
    decisions += filter(None, (share_queues(now, current), prepare_for_rain(now, rain, dry, predicted), move_a_show(now)))
    return sorted(decisions, key=lambda d: SEVERITY[d["severity"]])  # stable: keeps the urgency inside a level


@lru_cache(maxsize=32)
def _report(step: datetime, showers) -> dict:
    """The numbers only change every 5 minutes of the replay: the same step always gives the same decisions."""
    decisions = decide(step)
    return {"decisions": decisions, "tested": sum(d["tested"] for d in decisions)}


def people_inside(counts: dict[str, int]) -> int:
    return sum(n for z, n in counts.items() if ZONES[z]["type"] != "outside")


def report(now: datetime) -> dict:
    step, showers = replay.floor_step(now), crowd.showers_of(crowd.festival_day(now))
    counts = crowd.counts_at(now)
    before = crowd.counts_at(now - timedelta(minutes=15)) or counts
    rain = crowd.rain_forecast(now)
    until = now + timedelta(minutes=PROGRAM_AHEAD)
    return {
        "time": now.isoformat(), "people": people_inside(counts), "people_15_min_ago": people_inside(before),
        "raining": crowd.is_raining(now, rain), "rain": rain and {"start": rain[0], "end": rain[1]},
        "program": [{k: e[k] for k in ("zone_id", "name", "start", "end")} for e in program(now)
                    if e["end"] > now.isoformat() and e["start"] <= until.isoformat()],
        "assumptions": {"staff_per": STAFF_PER, "full": FULL},
        **_report(step, showers),
    }


def timeline(now: datetime) -> dict:
    """People per zone since 14:00, every 5 minutes, then the predictions."""
    day = crowd.festival_day(now)
    t, last = datetime.combine(day, datetime.min.time()) + timedelta(hours=14), replay.floor_step(now)
    steps = []
    while t <= last:
        if counts := crowd.counts_at(t):
            steps.append((t, counts))
        t += replay.STEP
    ahead = crowd.predictions(now, crowd.rain_forecast(now))
    return {"times": [t.isoformat() for t, _ in steps],
            "counts": {z: [c[z] for _, c in steps] for z in ZONES},
            "predicted": [{"time": (last + timedelta(minutes=m)).isoformat(), "minutes_ahead": m, "counts": c} for m, c in ahead.items()]}
