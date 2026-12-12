"""Checks for evacuation_plan(). Run: python -m pytest prediction -q"""
import pytest

try:
    from prediction.evacuation import GATES, OUTSIDE, _zones, evacuation_at, evacuation_plan
except ImportError:
    from evacuation import GATES, OUTSIDE, _zones, evacuation_at, evacuation_plan

PEAK = "2026-07-17T23:15:00"          # Arena full: between Ozuna and DJ Snake
QUIET = "2026-07-17T16:00:00"


def counts(n=1000):
    return {z: n for z in _zones}


def test_everyone_gets_a_gate():
    p = evacuation_plan(counts())
    assert p["cut_off"] == []
    assert all(z["gate"] in GATES for z in p["zones"])
    assert sum(g["people"] for g in p["gates"]) == p["total_people"]


def test_outside_zones_not_evacuated():
    p = evacuation_plan(counts())
    assert not {z["zone_id"] for z in p["zones"]} & OUTSIDE


def test_routes_avoid_incident_zone():
    for inc in ("nibiru_arena", "food_court", "fashion_street", "beer_garden"):
        p = evacuation_plan(counts(), inc)
        for z in p["zones"]:
            if z["zone_id"] != inc:
                assert inc not in z["path"], (inc, z)


def test_incident_at_gate_closes_it():
    p = evacuation_plan(counts(), "entrance_se")
    assert [g["gate"] for g in p["gates"]] == ["entrance_nw"]


def test_more_people_take_longer():
    assert evacuation_plan(counts(3000))["total_minutes"] > evacuation_plan(counts(500))["total_minutes"]


def test_gates_are_balanced():
    p = evacuation_plan(counts(2000))
    assert all(g["share"] < 0.8 for g in p["gates"])


def test_peak_is_riskier_than_afternoon():
    assert evacuation_at(PEAK, "nibiru_arena")["total_minutes"] > evacuation_at(QUIET, "nibiru_arena")["total_minutes"]


def test_unknown_zone():
    with pytest.raises(ValueError, match="unknown_zone"):
        evacuation_plan(counts(), "main_stage")
