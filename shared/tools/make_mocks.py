"""Builds shared/graph.json and the shared/mock_*.json files from nibiru data.
Also the reference implementation of the formulas in shared/contract.md (section 6).
Run from shared/:  python tools/make_mocks.py
"""
import json, math
from zlib import crc32
from pathlib import Path
import pandas as pd
import networkx as nx

HERE = Path(__file__).resolve().parent.parent
NIBIRU = HERE.parent / "nibiru"
ZONES = json.loads((HERE / "zones.json").read_text())["zones"]
Z = {z["id"]: z for z in ZONES}
STANDS = json.loads((HERE / "stands.json").read_text())["stands"]
QUEUE_STANDS = [s for s in STANDS if s["category"] in ("food", "coffee", "nightlife") and s["zone_id"]]

# ---- graph (proposal) ----
EDGES = [
    ("parking_bus", "entrance_nw"), ("camping", "entrance_nw"),
    ("entrance_nw", "beer_garden"), ("entrance_nw", "amusement_park"),
    ("beer_garden", "amusement_park"), ("beer_garden", "medical"), ("beer_garden", "roller_rink"),
    ("medical", "roller_rink"), ("roller_rink", "planet_park"),
    ("amusement_park", "sports_courts"), ("sports_courts", "food_court"), ("sports_courts", "planet_park"),
    ("planet_park", "nibiru_arena"),
    ("food_court", "nibiru_square"), ("food_court", "central_stage"),
    ("nibiru_square", "comedy_club"), ("nibiru_square", "fashion_street"), ("nibiru_square", "nibiru_arena"),
    ("central_stage", "fashion_street"),
    ("fashion_street", "hype_play"), ("fashion_street", "entrance_se"),
    ("comedy_club", "hype_play"), ("comedy_club", "nibiru_arena"),
    ("hype_play", "nibiru_arena"), ("hype_play", "entrance_se"), ("nibiru_arena", "entrance_se"),
]
WALK_SPEED_M_PER_MIN = 70   # ~4.2 km/h
DETOUR = 1.3                # paths are not straight lines

def meters(a, b):
    R = 6371000
    p1, p2 = math.radians(a["lat"]), math.radians(b["lat"])
    dp, dl = p2 - p1, math.radians(b["lng"] - a["lng"])
    h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * R * math.asin(math.sqrt(h))

graph = {"_note": "Undirected. walk_minutes = straight distance (lat/lng) x 1.3 / 70 m per min, min 1. PROPOSAL, check against the map.",
         "edges": []}
for a, b in EDGES:
    m = meters(Z[a], Z[b]) * DETOUR
    graph["edges"].append({"from": a, "to": b, "meters": round(m), "walk_minutes": max(1.0, round(m / WALK_SPEED_M_PER_MIN, 1))})
(HERE / "graph.json").write_text(json.dumps(graph, indent=2))

# ---- formulas (contract section 6) ----
def level(d):
    return "high" if d >= 0.8 else "medium" if d >= 0.5 else "low"

def trend(d_now, d_prev):
    delta = d_now - d_prev
    return "up" if delta >= 0.05 else "down" if delta <= -0.05 else "stable"

QUEUE = {"entrance": (1.0, 100), "food": (0.15, 90)}  # type -> (queue_share, served_per_min)
def wait_minutes(zone, count):
    if zone["type"] not in QUEUE:
        return None
    share, rate = QUEUE[zone["type"]]
    return round(count * share / rate)

FULL_ZONE_WAIT = 8000 * 0.15 / 90  # minutes at an average stand when its zone is full (same as food_court)
def popularity(stand_id: str) -> float:
    """0.5 to 1.5, fixed per stand. Invented: there is no public data about individual stands."""
    return 0.5 + crc32(stand_id.encode()) % 101 / 100

def stand_queues(density_by_zone: dict[str, float]) -> list[dict]:
    """Estimated queue at each food, coffee and nightlife stand, from how full its zone is."""
    queues = []
    for s in QUEUE_STANDS:
        minutes = round(FULL_ZONE_WAIT * min(density_by_zone[s["zone_id"]], 1.2) * popularity(s["id"]))
        queues.append({"stand_id": s["id"], "zone_id": s["zone_id"], "category": s["category"],
                       "wait_minutes": minutes,
                       "queue_level": "high" if minutes >= 10 else "medium" if minutes >= 5 else "low"})
    return queues

def crowd_factor(d):
    return 1 + 2 * min(d, 1.2) ** 2

def build_graph(dens):
    G = nx.Graph()
    for e in graph["edges"]:
        f = (crowd_factor(dens[e["from"]]) + crowd_factor(dens[e["to"]])) / 2
        G.add_edge(e["from"], e["to"], walk=e["walk_minutes"], cost=e["walk_minutes"] * f)
    return G

# ---- mocks from history.csv ----
h = pd.read_csv(NIBIRU / "data" / "history.csv")
NOW = pd.Timestamp("2026-07-17T23:00")
def counts_at(t):
    s = h[h.timestamp == t.strftime("%Y-%m-%dT%H:%M")].set_index("zone_id").people_count
    return {zid: int(s[zid]) for zid in Z}

def state(m):
    t = NOW + pd.Timedelta(minutes=m)
    prev = NOW - pd.Timedelta(minutes=15) if m == 0 else NOW + pd.Timedelta(minutes={15: 0, 30: 15, 60: 30}[m])
    c, cp = counts_at(t), counts_at(prev)
    zones, alerts = [], []
    for zid, z in Z.items():
        d = c[zid] / z["capacity"]
        dp = cp[zid] / z["capacity"]
        zones.append({"id": zid, "count": c[zid], "density": round(d, 2), "level": level(d),
                      "trend": trend(d, dp), "wait_minutes": wait_minutes(z, c[zid]), "source": "prediction" if m > 0 else "replay"})
        if level(d) == "high":
            alerts.append({"zone_id": zid, "level": "high", "type": "overcrowded",
                           "message_key": "alert.overcrowded", "in_minutes": 0})
    if m == 0:
        c30 = counts_at(NOW + pd.Timedelta(minutes=30))
        for zid, z in Z.items():
            if level(c[zid] / z["capacity"]) != "high" and level(c30[zid] / z["capacity"]) == "high":
                alerts.append({"zone_id": zid, "level": "high", "type": "will_be_crowded",
                               "message_key": "alert.will_be_crowded", "in_minutes": 30})
    return {"time": t.strftime("%Y-%m-%dT%H:%M:%S"), "minutes_ahead": m, "is_prediction": m > 0,
            "mode": "replay", "zones": zones, "alerts": alerts,
            "queues": stand_queues({zid: c[zid] / z["capacity"] for zid, z in Z.items()})}

for m in (0, 15, 30, 60):
    (HERE / f"mock_state_{m}.json").write_text(json.dumps(state(m), indent=2))

def route(a, b, m):
    st = state(m)
    dens = {z["id"]: z["density"] for z in st["zones"]}
    G = build_graph(dens)
    path = nx.shortest_path(G, a, b, weight="cost")
    plain = nx.shortest_path(G, a, b, weight="walk")
    eta = sum(G[u][v]["cost"] for u, v in zip(path, path[1:]))
    walk = sum(G[u][v]["walk"] for u, v in zip(path, path[1:]))
    avoided = [z for z in plain if z not in path and dens[z] >= 0.8]
    return {"from": a, "to": b, "minutes_ahead": m, "time": st["time"], "path": path,
            "points": [[Z[z]["x"], Z[z]["y"]] for z in path],
            "coords": [[Z[z]["lat"], Z[z]["lng"]] for z in path],
            "walk_minutes": round(walk), "eta_minutes": max(1, round(eta)), "avoided": avoided}

(HERE / "mock_route.json").write_text(json.dumps(route("entrance_se", "beer_garden", 0), indent=2))
print(json.dumps(route("entrance_se", "beer_garden", 0)))
print(json.dumps(route("entrance_se", "food_court", 0)))
print(json.dumps(route("parking_bus", "nibiru_arena", 60)))
