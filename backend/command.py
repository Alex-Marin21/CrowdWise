"""Command Center: finds the problems of the next hour, tries the possible fixes and keeps the best one.

Nothing here is a fixed text or a guess of a language model. For every problem:
  1. the predictions (prediction/) say which zone gets too full, when, and by how much
  2. every realistic fix is simulated: who can be sent where, which show can move, which queue can be shared
  3. the fix with the lowest cost is the recommendation; `tested` = how many were simulated
The answers have ids and numbers only, the app writes the sentences (RO/EN).
"""
from datetime import datetime, timedelta
from functools import lru_cache
from itertools import combinations

import networkx as nx

from . import balance, crowd, replay, routing, whatif

# Assumptions (estimates, shown in the app)
SHARES = (0.05, 0.10, 0.15)  # part of a crowd that follows the crew, the screens and the app
MAX_WALK = 8  # minutes; nobody leaves a show for a longer walk
TARGET = 0.78  # just under "high" (0.8)
FREE = 0.55  # only send people to zones that stay below this
MAX_TARGETS = 3
GROUP = 1500  # people that can walk to one place without filling the alley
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


def walks_from(zone_id: str, counts: dict[str, int]) -> dict[str, tuple[float, list[str]]]:
    """zone -> (minutes in this crowd, path), never through a full zone."""
    graph = nx.Graph()
    for e in routing.EDGES:
        ends = e["from"], e["to"]
        if any(z != zone_id and density(counts, z) >= 0.8 for z in ends):
            continue
        factor = sum(routing.crowd_factor(min(density(counts, z), 0.8)) for z in ends) / 2
        graph.add_edge(*ends, cost=e["walk_minutes"] * factor)
    if zone_id not in graph:
        return {}
    minutes, paths = nx.single_source_dijkstra(graph, zone_id, weight="cost")
    return {z: (minutes[z], paths[z]) for z in minutes if z != zone_id}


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


def redirect(zone_id: str, horizons: dict[int, dict[str, int]], planned: dict[str, int], now: datetime) -> dict | None:
    """Best way to take people out of a zone that is, or will be, too full.
    planned: people already sent to each zone by the decisions before this one."""
    by_minutes = {m: density(c, zone_id) for m, c in horizons.items()}
    over = [m for m, d in by_minutes.items() if crowd.level(d) == "high"]
    if not over:
        return None
    peak = max(by_minutes, key=by_minutes.get)
    people, capacity = horizons[peak][zone_id], ZONES[zone_id]["capacity"]
    walks = walks_from(zone_id, horizons[0])

    room = {}  # how many more people fit, at the worst moment of the next hour
    for z in INSIDE:
        if z == zone_id or z not in walks or walks[z][0] > MAX_WALK:
            continue
        free = min(FREE * ZONES[z]["capacity"] - c[z] for c in horizons.values()) - planned.get(z, 0)
        if free >= 50:
            room[z] = int(free)
    nearest = sorted(room, key=lambda z: walks[z][0] - 4 * room[z] / max(room.values()))[:6]

    tested, best = 0, None
    for share in SHARES:
        wanted = int(min(people * share, people - TARGET * capacity))
        if wanted < 20:
            continue
        for n in range(1, MAX_TARGETS + 1):
            for targets in combinations(nearest, n):
                tested += 1
                space = sum(room[z] for z in targets)
                sent = {z: min(room[z], round(wanted * room[z] / space)) for z in targets}
                after = people - sum(sent.values())
                cost = (max(after / capacity - TARGET, 0) * 100  # still too full
                        + sum(p * walks[z][0] for z, p in sent.items()) / max(sum(sent.values()), 1)  # long walk
                        + n  # more places = more crew
                        + sum(max(p - GROUP, 0) for p in sent.values()) / 200  # a full alley
                        + 20 * max((horizons[peak][z] + planned.get(z, 0) + p) / ZONES[z]["capacity"] for z, p in sent.items()))
                if best is None or cost < best[0]:
                    best = cost, sent
    moves = []
    for z, p in sorted(best[1].items() if best else [], key=lambda t: -t[1]):
        p = round(p, -1)
        if p <= 0:
            continue
        before = density(horizons[peak], z)
        moves.append({"from": zone_id, "to": z, "people": p, "walk_minutes": max(1, round(walks[z][0])), "path": walks[z][1],
                      "density_before": round(before, 2), "density_after": round(before + p / ZONES[z]["capacity"], 2)})
    after = (people - sum(m["people"] for m in moves)) / capacity
    growing = by_minutes[peak] - by_minutes[0] >= 0.05
    neighbours = sorted({b if a == zone_id else a for a, b in ((e["from"], e["to"]) for e in routing.EDGES) if zone_id in (a, b)},
                        key=lambda z: -horizons[0][z])
    return {
        "id": f"redirect-{zone_id}", "kind": "redirect", "zone_id": zone_id,
        "severity": "high" if by_minutes[peak] >= 1 or 0 in over else "medium",
        "in_minutes": over[0], "peak_in": peak,
        "density_now": round(by_minutes[0], 2), "density_peak": round(by_minutes[peak], 2), "density_after": round(after, 2),
        "people_over": max(round(people - 0.8 * capacity), 0),
        "event": event_in(zone_id, now, now + timedelta(minutes=max(peak, 15))),
        # full and still growing: also stop the people who come in from the two busiest neighbours
        "hold_from": neighbours[:2] if growing and by_minutes[peak] >= 1 else [],
        "moves": moves, "tested": tested,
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
    """Most urgent first. Each decision counts the people already sent somewhere by the ones before it."""
    rain = crowd.rain_forecast(now)
    # not crowd.predictions(): its cache can be a few minutes old, and _report() keeps this answer for 5 minutes
    current, dry = crowd.counts_at(now), crowd.predict_all(now)
    predicted = crowd.predict_all(now, rain) if rain else dry
    horizons = {0: current, **predicted}

    def urgency(z):
        return -max(max(density(c, z) - 0.8, 0) * ZONES[z]["capacity"] / (1 + m / 30) for m, c in horizons.items())

    decisions, planned = [], {}
    for z in sorted(INSIDE, key=urgency):
        if d := redirect(z, horizons, planned, now):
            decisions.append(d)
            for m in d["moves"]:
                planned[m["to"]] = planned.get(m["to"], 0) + m["people"]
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
        "assumptions": {"max_share": SHARES[-1], "max_walk": MAX_WALK},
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
