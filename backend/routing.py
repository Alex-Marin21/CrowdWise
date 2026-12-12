"""Least crowded route: Dijkstra over shared/graph.json (contract section 6.4)."""
import json

import networkx as nx

from . import crowd, replay

EDGES = json.loads((replay.ROOT / "shared" / "graph.json").read_text(encoding="utf-8"))["edges"]
ZONES = {z["id"]: z for z in crowd.ZONES}


def crowd_factor(density: float) -> float:
    return 1 + 2 * min(density, 1.2) ** 2


def find_route(start: str, end: str, minutes_ahead: int) -> dict:
    """Raises nx.NetworkXNoPath or nx.NodeNotFound if the zones are not connected."""
    state = crowd.get_state(minutes_ahead)
    zones = {z["id"]: z for z in state["zones"]}

    graph = nx.Graph()
    for e in EDGES:
        a, b, walk = e["from"], e["to"], e["walk_minutes"]
        factor = (crowd_factor(zones[a]["density"]) + crowd_factor(zones[b]["density"])) / 2
        graph.add_edge(a, b, walk=walk, cost=walk * factor)

    path = nx.shortest_path(graph, start, end, weight="cost")
    shortest = nx.shortest_path(graph, start, end, weight="walk")
    return {
        "from": start,
        "to": end,
        "minutes_ahead": minutes_ahead,
        "time": state["time"],
        "path": path,
        "points": [[ZONES[z]["x"], ZONES[z]["y"]] for z in path],
        "coords": [[ZONES[z]["lat"], ZONES[z]["lng"]] for z in path],
        "walk_minutes": round(nx.path_weight(graph, path, "walk")),
        "eta_minutes": 0 if start == end else max(1, round(nx.path_weight(graph, path, "cost"))),
        "avoided": [z for z in shortest if z not in path and zones[z]["level"] == "high"],
    }
