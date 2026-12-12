"""What if the organizer moves a show or closes a gate? (decision support, not an exact forecast)

Moved show: the rules that made history.csv (nibiru/data/generate_history.py: each show pulls a share of
the people on site, the rest spread over the other zones) run twice, with the program and with the change.
The ratio between the two is applied to the numbers of the evening.
Closed gate: its people use the other gate, and prediction/evacuation.py says how long it takes to get out.
"plan" = the evening in history.csv, also after now: a simulated evening, not predict().
"""
from datetime import datetime, timedelta

from nibiru.data import generate_history as rules

from . import crowd, replay

STEP = 5  # minutes, like history.csv
CLOSING = 28  # 04:00
WALKWAYS = 0.25  # generate(): weight of the people who are between zones
FULL = 1.12  # generate(): above this people go to the next places
MAX_DENSITY = 1.15  # generate(): nobody else fits
OVERFLOW = {"food_court": 0.4, "nibiru_square": 0.3, "fashion_street": 0.3}
SHIFTS = (-15, 20, 40)
MAX_SHOWS = 3
GATES = ("entrance_nw", "entrance_se")

CAPACITY = {z["id"]: z["capacity"] for z in crowd.ZONES}
INSIDE = [z for z in crowd.ZONES if z["type"] not in ("entrance", "outside")]
DAYS = {day: (festival, rain_from) for day, festival, _, _, rain_from in rules.DAYS}


def evening(now: datetime) -> tuple[str, float]:
    """Festival day and hours since its midnight (01:30 = 25.5)."""
    day = crowd.festival_day(now)
    return day.isoformat(), (now - datetime.combine(day, datetime.min.time())).total_seconds() / 3600


def clock(day: str, hour: float) -> str:
    return (datetime.fromisoformat(day) + timedelta(minutes=round(hour * 60))).isoformat()


def program(day: str) -> list[dict]:
    return [{**e, "id": f"{e['zone_id']}-{round(e['start'] * 60)}"} for e in rules.build_events(day, DAYS[day][0])]


def shows(now: datetime) -> list[dict]:
    """The biggest shows that did not start yet, and how many minutes earlier each can start."""
    day, hour = evening(now)
    todo = []
    for s in program(day):
        if s["start"] <= hour:
            continue
        before = [o["end"] for o in program(day) if o["zone_id"] == s["zone_id"] and o["start"] < s["start"]]
        todo.append({**s, "earlier": int((s["start"] - max([hour, *before])) * 60 + 1e-6)})
    top = max((s["pull"] for s in todo), default=0)  # next to a big show, the small ones make no difference
    biggest = sorted((s for s in todo if s["pull"] >= top / 2), key=lambda s: -s["pull"])[:MAX_SHOWS]
    return [{"id": s["id"], "name": s["name"], "zone_id": s["zone_id"], "start": clock(day, s["start"]),
             "shifts": [m for m in SHIFTS if m >= -s["earlier"]]} for s in sorted(biggest, key=lambda s: s["start"])]


def move(events: list[dict], show_id: str, minutes: int) -> list[dict]:
    """The program with one show moved; the next shows on that stage wait until it ends."""
    moved, free_from = [], {}
    for e in sorted(events, key=lambda e: e["start"]):
        start = e["start"] + (minutes / 60 if e["id"] == show_id else 0)
        start = max(start, free_from.get(e["zone_id"], 0))
        free_from[e["zone_id"]] = end = start + e["end"] - e["start"]
        moved.append({**e, "start": start, "end": end})
    return moved


def share(day: str, hour: float, events: list[dict]) -> dict[str, float]:
    """Share of the people on site in each zone, by the rules."""
    festival, rain_from = DAYS[day]
    raining = rain_from is not None and rain_from <= hour <= rain_from + 2.5
    weights, _ = rules.zone_weights(hour, INSIDE, festival, events, raining)
    total = sum(weights.values()) + WALKWAYS
    return {z: w / total for z, w in weights.items()}


def after_move(counts: dict[str, int], old: dict[str, float], new: dict[str, float]) -> dict[str, int]:
    result = {z: n * new[z] / old[z] if old.get(z) else n for z, n in counts.items()}
    changed = [z for z in result if result[z] > counts[z] * 1.001]
    too_many = {z: result[z] - CAPACITY[z] * FULL for z in changed if result[z] > CAPACITY[z] * FULL}
    for z, n in too_many.items():
        result[z] -= n
    for z, part in OVERFLOW.items():
        result[z] += sum(too_many.values()) * part
    # a zone that was already over the limit stays as it was
    return {z: round(min(n, max(CAPACITY[z] * MAX_DENSITY, counts[z]))) for z, n in result.items()}


def moments(now: datetime):
    day, hour = evening(now)
    first = int(-(-hour * 60 // STEP)) * STEP
    for minute in range(first, CLOSING * 60 + 1, STEP):
        counts = crowd.counts_at(datetime.fromisoformat(clock(day, minute / 60)))
        if counts:
            yield minute / 60, counts


def compare(now: datetime, rows: list[tuple[float, dict, dict]]) -> dict:
    """rows: (hour, counts with the plan, counts with the change)."""
    day, _ = evening(now)

    def red(i):
        return STEP * sum(crowd.level(r[i][z["id"]] / z["capacity"]) == "high" for r in rows for z in INSIDE)

    def difference(r):
        return sum(abs(r[2][z] - r[1][z]) / CAPACITY[z] for z in CAPACITY)

    def crowding(r):  # how much worse the zones that end up busy get
        return sum(max(r[2][z] - r[1][z], 0) / CAPACITY[z] for z in CAPACITY if r[2][z] / CAPACITY[z] >= 0.5)

    red_minutes = {"plan": red(1), "change": red(2)}  # zone-minutes until closing, the same plan for every change
    changed = [i for i, r in enumerate(rows) if difference(r) > 0.15]
    if changed:  # only the part of the evening that is different
        rows = rows[max(changed[0] - 2, 0):changed[-1] + 3]
    return {
        "worst": max(range(len(rows)), key=lambda i: (crowding(rows[i]), difference(rows[i])), default=0),
        "red_minutes": red_minutes,
        "moments": [{"time": clock(day, h), "plan": zone_states(a), "change": zone_states(b)} for h, a, b in rows],
    }


def zone_states(counts: dict[str, int]) -> list[dict]:
    states = []
    for z in crowd.ZONES:
        density = counts[z["id"]] / z["capacity"]
        states.append({"id": z["id"], "count": counts[z["id"]], "density": round(density, 2), "level": crowd.level(density)})
    return states


def move_show(now: datetime, show_id: str, minutes: int) -> dict:
    day, _ = evening(now)
    old = program(day)
    new = move(old, show_id, minutes)
    rows = [(h, counts, after_move(counts, share(day, h, old), share(day, h, new))) for h, counts in moments(now)]
    return compare(now, rows)


def close_gate(now: datetime, gate: str) -> dict:
    from prediction.evacuation import evacuation_plan  # here: a broken module must not stop the server

    other = next(g for g in GATES if g != gate)
    # the moment when getting everyone out takes longest with one gate
    hour, counts = max(moments(now), key=lambda m: evacuation_plan(m[1], gate)["total_minutes"])
    plan, change = evacuation_plan(counts), evacuation_plan(counts, gate)
    changed = {**counts, gate: 0, other: counts[gate] + counts[other]}
    return {**compare(now, [(hour, counts, changed)]), "closed_gate": gate, "other_gate": other, "evacuation": {
        "plan": plan["total_minutes"], "change": change["total_minutes"],
        "target": plan["target_minutes"], "people": plan["total_people"]}}
