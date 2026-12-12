"""Contract checks for predict() (section 5.5). Run: python -m pytest prediction/ -q  (or python test_predict.py)"""
import time

import pytest

try:                                   # python -m pytest prediction  (from the repo root)
    from prediction.predict import MODEL_OK, history_from_csv, predict
    from prediction.features import data_paths, load_zones
except ImportError:                    # python -m pytest  (from inside prediction/)
    from predict import MODEL_OK, history_from_csv, predict
    from features import data_paths, load_zones

T = "2026-07-17T23:00:00"


def test_signature_and_type():
    h = history_from_csv("nibiru_arena", T)
    for m in (0, 15, 30, 60):
        v = predict("nibiru_arena", h, m)
        assert isinstance(v, int) and v >= 0


def test_zero_is_now():
    h = history_from_csv("food_court", T)
    assert predict("food_court", h, 0) == h[-1]["count"]


def test_all_zones_and_fast():
    zones = [z["id"] for z in load_zones(data_paths()["zones"])]
    assert len(zones) == 17
    hs = {z: history_from_csv(z, T) for z in zones}
    t0 = time.perf_counter()
    n = 0
    for z in zones:
        for m in (15, 30, 60):
            predict(z, hs[z], m); n += 1
    per_call_ms = (time.perf_counter() - t0) * 1000 / n
    assert per_call_ms < 50, per_call_ms


def test_short_and_irregular_history():
    # one point only, and live-like irregular timestamps
    assert predict("nibiru_arena", [{"timestamp": T, "count": 12000}], 30) >= 0
    h = [{"timestamp": "2026-07-17T22:58:10", "count": 11800},
         {"timestamp": "2026-07-17T22:59:40", "count": 12100},
         {"timestamp": T, "count": 12000}]
    assert predict("nibiru_arena", h, 15) >= 0


def test_reacts_to_live_count():
    base = history_from_csv("food_court", T)
    crowded = [dict(x, count=int(x["count"] * 1.6)) for x in base]
    assert predict("food_court", crowded, 15) > predict("food_court", base, 15)


def test_headliner_fills_arena():
    # 23:15 on the 17th: Arena between Ozuna and DJ Snake (10/10) -> should be full 30 min later
    h = history_from_csv("nibiru_arena", "2026-07-17T23:15:00")
    assert predict("nibiru_arena", h, 30) > 0.9 * 15000


def test_errors():
    with pytest.raises(ValueError, match="unknown_zone"):
        predict("main_stage", [{"timestamp": T, "count": 1}], 15)
    with pytest.raises(ValueError, match="missing_parameter"):
        predict("nibiru_arena", [], 15)


def test_model_loaded():
    assert MODEL_OK, "model.pkl missing: run python train.py (fallback still works)"


if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-q"]))
