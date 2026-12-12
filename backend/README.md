# Backend

Run everything from the **repo root**:

```bash
python3 -m venv backend/.venv
backend/.venv/bin/pip install -r backend/requirements.txt
backend/.venv/bin/uvicorn backend.main:app --reload --port 8000   # keeps running, Ctrl+C to stop
```

Tests (in another terminal, the server does not have to be running):

```bash
backend/.venv/bin/python -m pytest backend
```

Interactive docs: http://localhost:8000/docs

| variable | default | |
|---|---|---|
| `REPLAY_START` | `2026-07-17T21:00:00` | must be inside opening hours (14:00-04:00) |
| `REPLAY_SPEED` | `10` | 1 real second = 10 simulated; at closing time the replay loops back to the start |

Data is read directly from `shared/` and `nibiru/data/`, not from copies.
If `prediction/predict.py` is missing or fails, predictions are flat (the current value).

## New, not in the contract yet

**Evacuation plan** (`prediction/evacuation.py`): `GET /api/evacuation?incident_zone=nibiru_arena&minutes_ahead=0`

- `incident_zone` (optional): nobody is sent through it; if it is a gate, that gate is closed. `minutes_ahead`: 0, 15, 30 or 60.
- Answer: `time`, `minutes_ahead`, `incident_zone`, `total_people`, `total_minutes`, `target_minutes`, `risk` (`ok` / `high`),
  `gates[]` (`gate`, `people`, `share`, `flow_per_min`, `clear_minutes`), `cut_off[]` (zones with no way out),
  `zones[]` (`zone_id`, `people`, `gate`, `path`, `walk_minutes`, `evacuation_minutes`).

**Rain** (`prediction/weather.py`): `GET /api/state` has a new field, `raining` (true / false): does it rain at `time`?

- The forecast is the `rain` column of `history.csv`: it rains only on 21 Jul, 19:00-21:30. The predictions take it into account.
  To see it: `REPLAY_START=2026-07-21T18:40:00 backend/.venv/bin/uvicorn backend.main:app --port 8001`
- To try another forecast: `GET /api/state?minutes_ahead=30&rain_start=2026-07-17T23:40:00&rain_end=2026-07-18T01:30:00`.
  400 `invalid_rain` if one of the two is missing, is not a local time, or the start is not before the end.
- With `minutes_ahead=0`, zones that turn red in 30 min only because of the rain get an alert of type `rain_crowding`
  (`message_key`: `alert.rain_crowding`, not in `en.json` / `ro.json` yet).
