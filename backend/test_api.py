"""Run from the repo root: python -m pytest backend"""
import json
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta

import pytest
from fastapi.testclient import TestClient

from backend import crowd, replay, routing
from backend.main import app

client = TestClient(app, raise_server_exceptions=False)
SHARED = replay.ROOT / "shared"


@pytest.fixture(autouse=True)
def no_demo_showers(monkeypatch):
    monkeypatch.setattr(crowd, "DEMO_RAIN", "")
    crowd.demo_showers.cache_clear()
    crowd._counts_at_step.cache_clear()
    yield
    crowd.demo_showers.cache_clear()
    crowd._counts_at_step.cache_clear()


def freeze(monkeypatch, iso):
    monkeypatch.setattr(replay.clock, "now", lambda: datetime.fromisoformat(iso))
    monkeypatch.setattr(crowd, "_cache", {})


def real_future(zone_id, history, minutes_ahead):
    """The mocks use the real future values from history.csv as predictions."""
    t = datetime.fromisoformat(history[-1]["timestamp"]) + timedelta(minutes=minutes_ahead)
    return replay.counts_at(t)[zone_id]


@pytest.mark.parametrize("minutes", [0, 15, 30, 60])
def test_state_matches_shared_mock(monkeypatch, minutes):
    freeze(monkeypatch, "2026-07-17T23:00:00")
    monkeypatch.setattr(crowd, "predict", real_future)
    expected = json.loads((SHARED / f"mock_state_{minutes}.json").read_text())
    body = client.get(f"/api/state?minutes_ahead={minutes}").json()
    assert body.pop("raining") is False  # not in the contract yet
    assert body == expected


def test_predict_gets_last_60_minutes(monkeypatch):
    freeze(monkeypatch, "2026-07-17T23:02:30")
    seen = []
    monkeypatch.setattr(crowd, "predict", lambda z, h, m: seen.append(h) or 1)
    client.get("/api/state")
    assert len(seen) == 17 * 3  # cached for all horizons at once
    assert len(seen[0]) == 13
    assert (seen[0][0]["timestamp"], seen[0][-1]["timestamp"]) == ("2026-07-17T22:00:00", "2026-07-17T23:00:00")
    client.get("/api/state?minutes_ahead=30")
    assert len(seen) == 17 * 3


def test_broken_predict_falls_back_to_current_value(monkeypatch):
    freeze(monkeypatch, "2026-07-17T23:00:00")
    monkeypatch.setattr(crowd, "predict", lambda z, h, m: 1 / 0)
    now, later = (client.get(f"/api/state?minutes_ahead={m}").json() for m in (0, 60))
    assert [z["count"] for z in now["zones"]] == [z["count"] for z in later["zones"]]


def test_state_at_opening_time(monkeypatch):
    freeze(monkeypatch, "2026-07-17T14:00:00")
    body = client.get("/api/state").json()
    assert {z["trend"] for z in body["zones"]} == {"stable"}


def test_clock_loops_at_closing_time(monkeypatch):
    clock = replay.ReplayClock(datetime(2026, 7, 17, 21), speed=10)
    assert clock.window == 7 * 3600
    clock.started = 0  # a real start time makes the float math below off by a fraction of a second
    for real_seconds, expected in [(6, "21:01:00"), (2519, "03:59:50"), (2520, "21:00:00")]:
        monkeypatch.setattr(replay.time, "time", lambda: clock.started + real_seconds)
        assert clock.now().strftime("%H:%M:%S") == expected


@pytest.mark.parametrize("start, speed", [("2026-07-17T10:00", 10), ("2030-01-01T21:00", 10), ("2026-07-17T21:00", 0)])
def test_bad_replay_config_is_rejected(start, speed):
    with pytest.raises(ValueError):
        replay.ReplayClock(datetime.fromisoformat(start), speed)


def test_static_lists():
    assert client.get("/api/zones").json() == json.loads((SHARED / "zones.json").read_text())["zones"]
    assert len(client.get("/api/stands").json()) == 182
    food = client.get("/api/stands?zone_id=food_court").json()
    assert food and {s["zone_id"] for s in food} == {"food_court"}


@pytest.mark.parametrize("url, status, code", [
    ("/api/state?minutes_ahead=20", 400, "invalid_minutes_ahead"),
    ("/api/state?minutes_ahead=abc", 400, "invalid_minutes_ahead"),
    ("/api/stands?zone_id=main_stage", 404, "unknown_zone"),
    ("/api/route?from=entrance_se", 400, "missing_parameter"),
    ("/api/route?from=entrance_se&to=main_stage", 404, "unknown_zone"),
    ("/api/route?from=entrance_se&to=camping&minutes_ahead=5", 400, "invalid_minutes_ahead"),
    ("/api/evacuation?incident_zone=main_stage", 404, "unknown_zone"),
    ("/api/evacuation?minutes_ahead=5", 400, "invalid_minutes_ahead"),
    ("/api/state?rain_start=2026-07-17T23:40:00", 400, "invalid_rain"),
    ("/api/state?rain_start=tonight&rain_end=2026-07-18T01:30:00", 400, "invalid_rain"),
    ("/api/state?rain_start=2026-07-18T01:30:00&rain_end=2026-07-17T23:40:00", 400, "invalid_rain"),
    ("/api/state?rain_start=2026-07-17T23:40:00Z&rain_end=2026-07-18T01:30:00Z", 400, "invalid_rain"),
    ("/api/nope", 404, "not_found"),
])
def test_errors(url, status, code):
    r = client.get(url)
    assert (r.status_code, r.json()["error"]["code"]) == (status, code)


def test_unexpected_error(monkeypatch):
    monkeypatch.setattr(crowd, "get_state", lambda m: 1 / 0)
    r = client.get("/api/state")
    assert (r.status_code, r.json()["error"]["code"]) == (500, "internal_error")


def test_route_matches_shared_mock(monkeypatch):
    freeze(monkeypatch, "2026-07-17T23:00:00")
    expected = json.loads((SHARED / "mock_route.json").read_text())
    assert client.get("/api/route?from=entrance_se&to=beer_garden").json() == expected


def test_every_pair_of_zones_has_a_route(monkeypatch):
    freeze(monkeypatch, "2026-07-17T23:00:00")
    for a in crowd.ZONE_IDS:
        for b in crowd.ZONE_IDS:
            body = client.get(f"/api/route?from={a}&to={b}").json()
            assert (body["path"][0], body["path"][-1]) == (a, b)
            if a == b:
                assert (body["path"], body["eta_minutes"], body["walk_minutes"], body["avoided"]) == ([a], 0, 0, [])


def test_queues_follow_the_crowd_and_the_zone_wait(monkeypatch):
    stands = {s["id"]: s for s in crowd.QUEUE_STANDS}
    assert len(stands) == len(crowd.QUEUE_STANDS)
    full = crowd.stand_queues({z: 1.0 for z in crowd.ZONE_IDS})
    assert {q["wait_minutes"] for q in crowd.stand_queues({z: 0.0 for z in crowd.ZONE_IDS})} == {0}
    assert all(7 <= q["wait_minutes"] <= 20 for q in full)
    food_court = [q["wait_minutes"] for q in full if q["zone_id"] == "food_court"]
    assert abs(sum(food_court) / len(food_court) - crowd.wait_minutes("food", 8000)) <= 2


RAIN = "&rain_start=2026-07-17T23:40:00&rain_end=2026-07-18T01:30:00"


def test_rain_moves_people_and_adds_an_alert(monkeypatch):
    freeze(monkeypatch, "2026-07-17T23:30:00")
    get = lambda m, rain="": client.get(f"/api/state?minutes_ahead={m}{rain}").json()
    count = lambda body, zone: next(z["count"] for z in body["zones"] if z["id"] == zone)
    dry, wet = get(30), get(30, RAIN)
    assert dry.keys() == wet.keys()
    assert count(wet, "planet_park") < count(dry, "planet_park")
    assert count(wet, "food_court") > count(dry, "food_court")

    assert get(0, RAIN)["zones"] == get(0)["zones"]  # a forecast does not change the present
    rain_alerts = lambda body: [a["zone_id"] for a in body["alerts"] if a["type"] == "rain_crowding"]
    assert (rain_alerts(get(0)), rain_alerts(get(0, RAIN))) == ([], ["food_court"])
    assert get(30) == dry  # asking with rain leaves the normal answer alone


def test_broken_weather_falls_back_to_predict(monkeypatch):
    freeze(monkeypatch, "2026-07-17T23:30:00")
    monkeypatch.setattr(crowd, "predict_with_rain", lambda z, h, m, r: 1 / 0)
    wet, dry = (client.get("/api/state?minutes_ahead=30" + r).json() for r in (RAIN, ""))
    assert wet["zones"] == dry["zones"]


@pytest.mark.parametrize("minutes", [0, 30])
def test_evacuation_uses_the_people_of_the_state(monkeypatch, minutes):
    freeze(monkeypatch, "2026-07-17T23:15:00")
    plan = client.get(f"/api/evacuation?incident_zone=nibiru_arena&minutes_ahead={minutes}").json()
    state = client.get(f"/api/state?minutes_ahead={minutes}").json()
    assert (plan["time"], plan["incident_zone"], plan["cut_off"]) == (state["time"], "nibiru_arena", [])
    assert {z["zone_id"]: z["people"] for z in plan["zones"]} == {
        z["id"]: z["count"] for z in state["zones"] if z["id"] not in ("camping", "parking_bus") and z["count"]}
    assert all("nibiru_arena" not in z["path"] for z in plan["zones"] if z["zone_id"] != "nibiru_arena")


def test_evacuation_for_every_incident_zone(monkeypatch):
    freeze(monkeypatch, "2026-07-17T23:15:00")
    for zone in [None, *crowd.ZONE_IDS]:
        r = client.get("/api/evacuation", params={"incident_zone": zone} if zone else {})
        assert (r.status_code, r.json()["incident_zone"]) == (200, zone)


@pytest.mark.parametrize("now, minutes, raining", [
    ("2026-07-21T18:45:00", 0, False), ("2026-07-21T18:45:00", 15, True), ("2026-07-21T18:45:00", 60, True),
    ("2026-07-21T20:00:00", 0, True), ("2026-07-21T21:20:00", 0, True), ("2026-07-21T21:20:00", 30, False),
    ("2026-07-17T23:00:00", 30, False), ("2026-07-22T01:00:00", 0, False),
])
def test_it_rains_when_the_data_says_so(monkeypatch, now, minutes, raining):
    freeze(monkeypatch, now)
    assert client.get(f"/api/state?minutes_ahead={minutes}").json()["raining"] is raining


def test_predictions_know_about_the_rain_in_the_data(monkeypatch):
    freeze(monkeypatch, "2026-07-21T18:45:00")
    body = client.get("/api/state?minutes_ahead=30").json()
    counts = {z["id"]: z["count"] for z in body["zones"]}
    dry = crowd.predict_all(replay.clock.now())[30]
    assert counts["planet_park"] < dry["planet_park"] and counts["food_court"] > dry["food_court"]


def test_only_one_request_computes_the_predictions(monkeypatch):
    now = datetime(2026, 7, 17, 23)
    calls = []

    def slow(now, rain=None):
        calls.append(rain)
        time.sleep(0.2)
        return len(calls)

    monkeypatch.setattr(crowd, "_cache", {})
    monkeypatch.setattr(crowd, "predict_all", slow)
    ask = lambda _: crowd.predictions(now)
    with ThreadPoolExecutor(8) as pool:
        assert list(pool.map(ask, range(8))) == [1] * 8  # nothing yet: all wait for the same result
        crowd._cache[None, 0, None] = (time.monotonic() - crowd.PREDICTION_TTL - 1, "old")
        assert sorted(map(str, pool.map(ask, range(8)))) == ["2"] + ["old"] * 7
    assert len(calls) == 2


@pytest.mark.parametrize("now, minutes, raining", [
    ("2026-07-17T21:00:00", 0, False), ("2026-07-17T21:00:00", 30, True), ("2026-07-17T21:30:00", 0, True),
    ("2026-07-17T22:00:00", 0, False), ("2026-07-17T21:55:00", 60, False), ("2026-07-18T00:30:00", 60, True),
    ("2026-07-18T01:10:00", 0, True), ("2026-07-18T03:45:00", 0, False), ("2026-07-21T22:30:00", 60, False),
])
def test_demo_showers(monkeypatch, now, minutes, raining):
    monkeypatch.setattr(crowd, "DEMO_RAIN", "21:20-22:00,23:10-23:50,01:00-01:40")
    freeze(monkeypatch, now)
    assert client.get(f"/api/state?minutes_ahead={minutes}").json()["raining"] is raining


def test_people_move_during_a_demo_shower(monkeypatch):
    monkeypatch.setattr(crowd, "DEMO_RAIN", "21:20-22:00")
    during, before, after = (datetime.fromisoformat(f"2026-07-17T{t}") for t in ("21:45", "21:15", "22:15"))
    assert crowd.counts_at(during)["planet_park"] < replay.counts_at(during)["planet_park"]
    assert crowd.counts_at(during)["food_court"] > replay.counts_at(during)["food_court"]
    assert (crowd.counts_at(before), crowd.counts_at(after)) == (replay.counts_at(before), replay.counts_at(after))
    freeze(monkeypatch, during.isoformat())
    state, plan = client.get("/api/state").json(), client.get("/api/evacuation").json()
    people = {z["id"]: z["count"] for z in state["zones"]}
    assert people == crowd.counts_at(during)
    assert all(z["people"] == people[z["zone_id"]] for z in plan["zones"])


def test_balance_spreads_people(monkeypatch):
    freeze(monkeypatch, "2026-07-18T00:30:00")
    body = client.get("/api/balance").json()
    now, same_tip, crowdwise = body["now"], body["same_tip"], body["crowdwise"]
    assert now["queues"] == client.get("/api/state").json()["queues"]  # "now" = what the map shows
    assert crowdwise["total_minutes"] < now["total_minutes"] < same_tip["total_minutes"]
    assert crowdwise["longest_wait"] < now["longest_wait"] < same_tip["longest_wait"]
    category = {s["id"]: s["category"] for s in crowd.STANDS}
    tips = [(t["from_stand_id"], to) for t in crowdwise["tips"] for to in t["to"]]
    assert sum(to["people"] for _, to in tips) == crowdwise["moved_people"]
    assert all(category[a] == category[to["stand_id"]] for a, to in tips)  # food for food, coffee for coffee


def test_balance_with_empty_queues():
    from backend.balance import balance
    body = balance({z: 0 for z in crowd.ZONE_IDS})
    assert body["crowdwise"]["moved_people"] == 0 and body["crowdwise"]["total_minutes"] == 0


DJ_SNAKE = "nibiru_arena-1425"  # 23:45


def whatif(**query):
    return client.get("/api/whatif", params={"at": "2026-07-17T23:20:00", **query})


def test_whatif_lists_shows_that_can_move(monkeypatch):
    freeze(monkeypatch, "2026-07-17T23:20:00")
    body = client.get("/api/whatif/shows").json()
    dj = next(s for s in body["shows"] if s["id"] == DJ_SNAKE)
    assert dj["name"] == "DJ Snake" and dj["shifts"] == [-15, 20, 40]  # Ozuna ends 15 minutes before
    assert all(s["start"] > body["time"] for s in body["shows"])
    freeze(monkeypatch, "2026-07-18T03:30:00")
    assert client.get("/api/whatif/shows").json()["shows"] == []


def test_whatif_late_show_fills_other_zones():
    body = whatif(show=DJ_SNAKE, shift=20).json()
    worst = body["moments"][body["worst"]]
    plan, change = ({z["id"]: z for z in worst[k]} for k in ("plan", "change"))
    assert change["nibiru_arena"]["count"] < plan["nibiru_arena"]["count"] / 2
    assert change["nibiru_square"]["level"] == "high" and plan["nibiru_square"]["level"] != "high"
    assert body["red_minutes"]["change"] > body["red_minutes"]["plan"]
    for m in body["moments"]:  # nobody fits above the limit of a zone
        limit = {z["id"]: max(1.15, z["density"]) for z in m["plan"]}
        assert all(z["density"] <= limit[z["id"]] for z in m["change"])


def test_whatif_next_show_waits():
    from backend.whatif import move, program
    old = [s for s in program("2026-07-17") if s["zone_id"] == "nibiru_arena"]
    new = move(old, DJ_SNAKE, 40)
    assert all(a["end"] <= b["start"] for a, b in zip(new, new[1:]))
    assert move(old, DJ_SNAKE, 0) == old


def test_whatif_closed_gate_slows_the_evacuation():
    body = whatif(close_gate="entrance_nw").json()
    assert body["other_gate"] == "entrance_se" and body["evacuation"]["change"] > 1.5 * body["evacuation"]["plan"]


@pytest.mark.parametrize("query,status,code", [
    ({"show": "nope", "shift": 20}, 404, "unknown_show"),
    ({"show": DJ_SNAKE, "shift": -60}, 400, "invalid_shift"),
    ({"close_gate": "medical"}, 404, "unknown_gate"),
    ({"close_gate": "entrance_nw", "at": "2026-07-17T09:00:00"}, 400, "invalid_time"),
])
def test_whatif_errors(query, status, code):
    r = whatif(**query)
    assert r.status_code == status and r.json()["error"]["code"] == code


@pytest.fixture
def clock_at_21(monkeypatch):
    """The real clock, stopped at 21:00."""
    clock = replay.ReplayClock(datetime(2026, 7, 17, 21), speed=10)
    clock.started = 0
    monkeypatch.setattr(replay, "clock", clock)
    monkeypatch.setattr(clock, "started", replay.time.time() + 1e-3)
    monkeypatch.setattr(clock, "speed", 1e-9)
    monkeypatch.setattr(crowd, "_cache", {})


def test_demo_panel_moves_the_clock_of_one_visitor(clock_at_21):
    hour = lambda query="": client.get("/api/state" + query).json()["time"]
    start = datetime.fromisoformat(hour())
    later = datetime.fromisoformat(hour(f"?demo_offset={3 * 3600}"))
    assert later - start == timedelta(hours=3)
    assert datetime.fromisoformat(hour(f"?demo_offset={10 * 3600}")) - start == timedelta(hours=3)  # 7 h evening, again
    assert hour() == start.isoformat()  # the others did not jump
    at_midnight = client.get(f"/api/state?minutes_ahead=30&demo_offset={3 * 3600}").json()["zones"]
    assert at_midnight != client.get("/api/state?minutes_ahead=30").json()["zones"]  # predictions are not shared


def test_demo_panel_rain(clock_at_21, monkeypatch):
    monkeypatch.setattr(crowd, "DEMO_RAIN", "21:20-22:00")
    half_past = "/api/state?demo_offset=1800"
    count = lambda url, zone: next(z["count"] for z in client.get(url).json()["zones"] if z["id"] == zone)
    assert client.get(half_past).json()["raining"] is True
    assert client.get(half_past + "&demo_rain=off").json()["raining"] is False
    own = "/api/state?demo_offset=7200&demo_rain=2026-07-17T22:45:00"  # 23:00
    assert client.get(own).json()["raining"] is True
    assert client.get("/api/state?demo_offset=7200").json()["raining"] is False
    assert count(own, "planet_park") < count("/api/state?demo_offset=7200", "planet_park")


@pytest.mark.parametrize("query", ["demo_offset=abc", "demo_rain=later", "demo_rain=2026-07-17T22:45:00Z"])
def test_demo_panel_errors(query):
    r = client.get(f"/api/state?{query}")
    assert r.status_code == 400 and r.json()["error"]["code"] == "invalid_demo"


def test_prefetch_only_makes_predictions_faster(monkeypatch):
    from prediction import predict as model
    now, rain = datetime(2026, 7, 17, 23, 30), ("2026-07-17T23:10:00", "2026-07-17T23:50:00")
    model._ready.clear()
    together = crowd.predict_all(now, rain)
    assert model._ready
    model._ready.clear()
    monkeypatch.setattr(crowd, "prefetch", lambda items: None)
    assert crowd.predict_all(now, rain) == together


# ---------------------------------------------------------------- Command Center (command.py)
def decisions_at(monkeypatch, iso):
    from backend import command

    freeze(monkeypatch, iso)
    monkeypatch.setattr(crowd, "predict", real_future)
    monkeypatch.setattr(crowd, "prefetch", lambda items: None)
    command._report.cache_clear()
    res = client.get("/api/command")
    command._report.cache_clear()
    assert res.status_code == 200
    return res.json()


def test_command_prepares_a_full_arena(monkeypatch):
    body = decisions_at(monkeypatch, "2026-07-17T22:30:00")
    arena = next(d for d in body["decisions"] if d["id"] == "prepare-nibiru_arena")
    assert arena["severity"] == "high" and arena["event"]["name"] == "Ozuna"
    assert arena["at_80"] == 0 and arena["controlled_access_in"] == 0  # already over capacity
    assert arena["staff"] == -(-arena["extra_people"] // arena["staff_per"]) > 0
    neighbours = {e["to"] if e["from"] == "nibiru_arena" else e["from"] for e in routing.EDGES if "nibiru_arena" in (e["from"], e["to"])}
    assert {a["zone_id"] for a in arena["accesses"]} == neighbours
    assert arena["main_accesses"] == [a["zone_id"] for a in arena["accesses"][:2]]


def test_command_moves_nobody(monkeypatch):
    """The organizer is told what comes and what to prepare: no decision sends people anywhere."""
    for iso in ("2026-07-17T20:30:00", "2026-07-17T22:30:00", "2026-07-18T00:30:00"):
        for d in decisions_at(monkeypatch, iso)["decisions"]:
            assert "moves" not in d and "hold_from" not in d
            if d["kind"] == "prepare":
                assert d["density_peak"] >= 0.8 and d["peak_in"] in (0, 15, 30, 60)
                if d["at_80"] is not None and d["at_100"] is not None:
                    assert d["at_80"] <= d["at_100"]


def test_crossing_times():
    from backend import command

    assert command.crossing({0: 0.5, 15: 0.7, 30: 0.9, 60: 1.0}, 0.8) == 23  # halfway between 15 and 30
    assert command.crossing({0: 0.85, 15: 0.9, 30: 0.9, 60: 0.9}, 0.8) == 0
    assert command.crossing({0: 0.5, 15: 0.6, 30: 0.7, 60: 0.79}, 0.8) is None


def test_command_is_quiet_when_the_park_is_empty(monkeypatch):
    assert {d["severity"] for d in decisions_at(monkeypatch, "2026-07-17T15:00:00")["decisions"]} <= {"opportunity"}


def test_command_timeline(monkeypatch):
    freeze(monkeypatch, "2026-07-17T22:30:00")
    body = client.get("/api/command/timeline").json()
    assert body["times"][0] == "2026-07-17T14:00:00" and body["times"][-1] == "2026-07-17T22:30:00"
    assert all(len(c) == len(body["times"]) for c in body["counts"].values())
    assert [p["minutes_ahead"] for p in body["predicted"]] == [15, 30, 60]
