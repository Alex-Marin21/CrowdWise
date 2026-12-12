"""CrowdWise AI - emergency evacuation estimate (Vlad).

    from prediction.evacuation import evacuation_plan
    evacuation_plan(counts, incident_zone="nibiru_arena")   # counts = {zone_id: people}

For every zone: which gate to use, the route (avoiding the incident zone) and how long it takes.
Overall: how long until everyone is out, and how loaded each gate is.

Model (explainable in one sentence for the jury):
  time = walking time to the gate + waiting time at the gate (people / gate flow).
  Zones are assigned greedily, biggest crowd first, to the gate where they get out fastest,
  so one gate is not overloaded while the other is empty.

Pass current counts for "now", or predict() counts for "+30 min" (see evacuation_at()).
Decision support only: the real evacuation is run by the organizers and ISU.
No network, no extra dependencies (Dijkstra with heapq).
"""
import heapq
import json

try:
    from .features import REPO, data_paths, load_zones
except ImportError:
    from features import REPO, data_paths, load_zones

# --- Assumptions (estimates: NIBIRU does not publish gate widths) -------------------------------
GATES = ["entrance_nw", "entrance_se"]
OUTSIDE = {"camping", "parking_bus"}           # already outside the park: nobody to evacuate there
GATE_WIDTH_M = {"entrance_nw": 15, "entrance_se": 15}
FLOW_PER_M_PER_MIN = 82                        # UK Green Guide, level exit route (check before the pitch)
TARGET_MINUTES = 10                            # above this the plan is flagged as risky
CROWD_SLOWDOWN = 0.5                           # walking is up to 50% slower through a full zone

_zones = {z["id"]: z for z in load_zones(data_paths()["zones"])}
_edges = json.loads((REPO / "shared" / "graph.json").read_text(encoding="utf-8"))["edges"]


def gate_flow(gate: str) -> float:
    """People per minute through a gate."""
    return GATE_WIDTH_M[gate] * FLOW_PER_M_PER_MIN


def _graph(counts):
    """Adjacency list: zone -> [(neighbour, walk minutes)], slower through crowded zones."""
    g = {z: [] for z in _zones}
    for e in _edges:
        a, b = e["from"], e["to"]
        dens = max(counts.get(a, 0) / _zones[a]["capacity"], counts.get(b, 0) / _zones[b]["capacity"])
        w = e["walk_minutes"] * (1 + CROWD_SLOWDOWN * min(dens, 1.2))
        g[a].append((b, w))
        g[b].append((a, w))
    return g


def _dijkstra_from(gate, g, blocked):
    """Walk time from every zone to `gate`, never passing THROUGH a blocked zone
    (people inside a blocked zone can still leave it). Returns (dist, next_hop)."""
    dist, nxt = {gate: 0.0}, {gate: None}
    heap = [(0.0, gate)]
    while heap:
        d, u = heapq.heappop(heap)
        if d > dist[u] or (u in blocked and u != gate):
            continue                               # reached a blocked zone: do not go further through it
        for v, w in g[u]:
            if v in OUTSIDE:
                continue
            if d + w < dist.get(v, float("inf")):
                dist[v], nxt[v] = d + w, u
                heapq.heappush(heap, (d + w, v))
    return dist, nxt


def _path(zone, nxt):
    p = [zone]
    while nxt[p[-1]] is not None:
        p.append(nxt[p[-1]])
    return p


def evacuation_plan(counts: dict, incident_zone: str | None = None) -> dict:
    """counts: {zone_id: people}. incident_zone: zone nobody should walk through (or None).
    Raises ValueError("unknown_zone: ...") for an unknown incident zone."""
    if incident_zone is not None and incident_zone not in _zones:
        raise ValueError(f"unknown_zone: Zone '{incident_zone}' does not exist")
    blocked = {incident_zone} if incident_zone and incident_zone not in GATES else set()
    open_gates = [gt for gt in GATES if gt != incident_zone]   # an incident AT a gate closes that gate
    g = _graph(counts)
    routes = {gt: _dijkstra_from(gt, g, blocked) for gt in open_gates}

    load = {gt: 0 for gt in open_gates}
    first_arrival = {gt: float("inf") for gt in open_gates}
    assigned = {}
    todo = [z for z in _zones if z not in OUTSIDE and counts.get(z, 0) > 0]
    for z in sorted(todo, key=lambda z: -counts.get(z, 0)):         # biggest crowds choose first
        n = counts[z]
        best = None
        for gt in open_gates:
            walk = routes[gt][0].get(z)
            if walk is None:
                continue
            start = min(first_arrival[gt], walk)
            finish = max(start + (load[gt] + n) / gate_flow(gt), walk)
            if best is None or finish < best[0]:
                best = (finish, gt, walk)
        if best is None:
            assigned[z] = None                                       # cut off: no route to any gate
            continue
        _, gt, walk = best
        load[gt] += n
        first_arrival[gt] = min(first_arrival[gt], walk)
        assigned[z] = (gt, walk)

    gate_clear = {gt: (first_arrival[gt] + load[gt] / gate_flow(gt)) if load[gt] else 0.0
                  for gt in open_gates}
    for gt in open_gates:                                            # last group cannot finish before it walks there
        walks = [w for a in assigned.values() if a and a[0] == gt for w in [a[1]]]
        if walks:
            gate_clear[gt] = max(gate_clear[gt], max(walks))

    zones = []
    for z in sorted(todo, key=lambda z: -counts[z]):
        a = assigned[z]
        if a is None:
            zones.append({"zone_id": z, "people": counts[z], "gate": None, "path": [],
                          "walk_minutes": None, "evacuation_minutes": None})
            continue
        gt, walk = a
        zones.append({"zone_id": z, "people": counts[z], "gate": gt,
                      "path": _path(z, routes[gt][1]),
                      "walk_minutes": round(walk, 1),
                      "evacuation_minutes": round(gate_clear[gt], 1)})   # worst case: until its gate is clear

    total_people = sum(counts.get(z, 0) for z in todo)
    total_minutes = round(max(gate_clear.values(), default=0.0), 1)
    return {
        "incident_zone": incident_zone,
        "total_people": total_people,
        "total_minutes": total_minutes,
        "target_minutes": TARGET_MINUTES,
        "risk": "high" if total_minutes > TARGET_MINUTES else "ok",
        "gates": [{"gate": gt, "people": load[gt], "share": round(load[gt] / total_people, 2) if total_people else 0,
                   "flow_per_min": round(gate_flow(gt)), "clear_minutes": round(gate_clear[gt], 1)}
                  for gt in open_gates],
        "cut_off": [z for z, a in assigned.items() if a is None],
        "zones": zones,
    }


def evacuation_at(now: str, incident_zone: str | None = None, minutes_ahead: int = 0) -> dict:
    """Plan for an incident at now + minutes_ahead, using predict() for future counts
    (replay data from history.csv). Handy for the demo and the pitch."""
    try:
        from .predict import history_from_csv, predict
    except ImportError:
        from predict import history_from_csv, predict
    counts = {}
    for z in _zones:
        h = history_from_csv(z, now)
        counts[z] = predict(z, h, minutes_ahead) if h else 0
    plan = evacuation_plan(counts, incident_zone)
    plan["minutes_ahead"] = minutes_ahead
    return plan


if __name__ == "__main__":
    import sys
    t = sys.argv[1] if len(sys.argv) > 1 else "2026-07-17T23:15:00"
    inc = sys.argv[2] if len(sys.argv) > 2 else "nibiru_arena"
    for m in (0, 30):
        p = evacuation_at(t, inc, m)
        print(f"\nIncident in {inc}, {t} +{m} min: {p['total_people']:,} people, "
              f"everyone out in {p['total_minutes']} min (target {TARGET_MINUTES}) -> risk {p['risk']}")
        for gt in p["gates"]:
            print(f"  {gt['gate']:<12} {gt['people']:>7,} people ({gt['share']:.0%})  clear in {gt['clear_minutes']} min")
        for z in p["zones"][:5]:
            print(f"  {z['zone_id']:<15}{z['people']:>7,} -> {z['gate']:<12} via {' > '.join(z['path'])}")
