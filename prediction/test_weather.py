"""Checks for the rain layer. Run: python -m pytest prediction -q"""
try:
    from prediction.predict import history_from_csv, predict
    from prediction.weather import RAIN_FACTOR, predict_with_rain, rain_alerts, rain_effect, rain_window_from_csv
except ImportError:
    from predict import history_from_csv, predict
    from weather import RAIN_FACTOR, predict_with_rain, rain_alerts, rain_effect, rain_window_from_csv

STORM = ("2026-07-21T19:00:00", "2026-07-21T21:30:00")
BEFORE = "2026-07-21T18:45:00"


def test_factors_measured_from_the_storm():
    assert RAIN_FACTOR["planet_park"] < 0.5          # open-air zones empty
    assert RAIN_FACTOR["food_court"] > 1.1            # covered food fills up
    assert rain_window_from_csv("2026-07-21")[0].startswith("2026-07-21T19:00")
    assert rain_window_from_csv("2026-07-17") is None


def test_no_rain_is_plain_predict():
    h = history_from_csv("food_court", BEFORE)
    assert predict_with_rain("food_court", h, 30, None) == predict("food_court", h, 30)


def test_rain_moves_people_indoors():
    hp, hf = history_from_csv("planet_park", BEFORE), history_from_csv("food_court", BEFORE)
    assert predict_with_rain("planet_park", hp, 30, STORM) < predict("planet_park", hp, 30)
    assert predict_with_rain("food_court", hf, 30, STORM) > predict("food_court", hf, 30)


def test_effect_ramps_in_and_out():
    assert rain_effect("planet_park", "2026-07-21T18:50", STORM) == 1.0
    assert rain_effect("planet_park", "2026-07-21T19:05", STORM) > rain_effect("planet_park", "2026-07-21T20:00", STORM)
    assert rain_effect("planet_park", "2026-07-21T22:00", STORM) == 1.0


def test_rain_alert_on_festival_night():
    # storm starting 23:40 on 17 Jul: Food Court turns red within 30 min because of the rain
    now, rain = "2026-07-17T23:30:00", ("2026-07-17T23:40:00", "2026-07-18T01:30:00")
    hs = {z: history_from_csv(z, now) for z in RAIN_FACTOR}
    alerts = rain_alerts(hs, rain, 30)
    assert [a["zone_id"] for a in alerts] == ["food_court"]
    assert alerts[0]["type"] == "rain_crowding"
