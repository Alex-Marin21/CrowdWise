"""Spread people over the stands instead of sending everyone to the same "shortest" queue.

Three versions of the same moment, with the same number of people in the queues:
  now        the estimated queues, nobody gets advice
  same_tip   the app users of a zone all get the same tip: the best stand when they look
  crowdwise  each app user gets the best stand after counting the people already sent there
Formulas: queue_people = wait * SERVED_PER_MIN (contract section 6.3), walk = crowded walk time (6.4).
"""
import math
from collections import defaultdict
from itertools import zip_longest

import networkx as nx

from . import crowd, routing

APP_SHARE = 0.5  # assumption for the demo: half of the people in the queues follow the app
SERVED_PER_MIN = 2  # people per minute at one stand
SWITCH_MINUTES = 1  # walk to another stand of the same zone
MIN_SAVE = 2  # minutes; for less than this nobody changes the queue


def walk_times(density: dict[str, float]) -> dict[str, dict[str, float]]:
    graph = nx.Graph()
    for e in routing.EDGES:
        factor = (routing.crowd_factor(density[e["from"]]) + routing.crowd_factor(density[e["to"]])) / 2
        graph.add_edge(e["from"], e["to"], cost=e["walk_minutes"] * factor)
    return dict(nx.all_pairs_dijkstra_path_length(graph, weight="cost"))


def balance(density: dict[str, float]) -> dict:
    stands = {s["id"]: s for s in crowd.QUEUE_STANDS}
    queues = crowd.stand_queues(density)
    people = {q["stand_id"]: q["wait_minutes"] * SERVED_PER_MIN for q in queues}
    walks = walk_times(density)
    by_category = defaultdict(list)
    for s in stands.values():
        by_category[s["category"]].append(s["id"])

    def walk(a: str, b: str) -> float:
        if a == b:
            return 0
        return walks[stands[a]["zone_id"]].get(stands[b]["zone_id"], math.inf) or SWITCH_MINUTES

    options = {a: [(b, w) for b in by_category[stands[a]["category"]] if (w := walk(a, b)) < math.inf] for a in stands}
    # the app users, one from each queue at a time, so no queue gets all the good places
    users = [a for row in zip_longest(*([a] * int(n * APP_SHARE) for a, n in people.items())) for a in row if a]

    def send(count_the_sent: bool) -> dict:
        total = dict(people)
        moves = defaultdict(int)
        for a in users:
            seen = total if count_the_sent else people
            best, w = min(options[a], key=lambda o: o[1] + seen[o[0]] / SERVED_PER_MIN)
            if best != a and (seen[a] - seen[best]) / SERVED_PER_MIN - w >= MIN_SAVE:
                total[a] -= 1
                total[best] += 1
                moves[a, best] += 1
        return summary(total, moves)

    def summary(total: dict[str, int], moves: dict[tuple[str, str], int]) -> dict:
        wait = {s: n / SERVED_PER_MIN for s, n in total.items()}
        everyone = sum(total.values())
        walking = sum(n * walk(a, b) for (a, b), n in moves.items())
        tips = defaultdict(list)
        for (a, b), n in sorted(moves.items(), key=lambda m: -m[1]):
            tips[a].append({"stand_id": b, "people": n})
        return {
            "total_minutes": round((sum(total[s] * wait[s] for s in total) + walking) / everyone, 1) if everyone else 0,
            "longest_wait": round(max(wait.values())),
            "moved_people": sum(moves.values()),
            "queues": [{**q, "wait_minutes": (m := round(wait[q["stand_id"]])), "queue_level": crowd.queue_level(m)} for q in queues],
            "tips": [{"from_stand_id": a, "to": to} for a, to in tips.items()],
        }

    return {"app_share": APP_SHARE, "now": summary(people, {}), "same_tip": send(False), "crowdwise": send(True)}
