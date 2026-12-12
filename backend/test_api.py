"""Run from the repo root: python -m pytest backend"""
import json
from datetime import datetime, timedelta

import pytest
from fastapi.testclient import TestClient

from backend import crowd, replay
from backend.main import app

client = TestClient(app, raise_server_exceptions=False)
SHARED = replay.ROOT / "shared"


def freeze(monkeypatch, iso):
    monkeypatch.setattr(replay.clock, "now", lambda: datetime.fromisoformat(iso))
    monkeypatch.setattr(crowd, "_cache", None)


def real_future(zone_id, history, minutes_ahead):
    """The mocks use the real future values from history.csv as predictions."""
    t = datetime.fromisoformat(history[-1]["timestamp"]) + timedelta(minutes=minutes_ahead)
    return replay.counts_at(t)[zone_id]


@pytest.mark.parametrize("minutes", [0, 15, 30, 60])
def test_state_matches_shared_mock(monkeypatch, minutes):
    freeze(monkeypatch, "2026-07-17T23:00:00")
    monkeypatch.setattr(crowd, "predict", real_future)
    expected = json.loads((SHARED / f"mock_state_{minutes}.json").read_text())
    assert client.get(f"/api/state?minutes_ahead={minutes}").json() == expected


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
        monkeypatch.setattr(replay.time, "monotonic", lambda: clock.started + real_seconds)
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
