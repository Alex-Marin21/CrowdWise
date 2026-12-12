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
