# Prediction

`predict(zone_id, history, minutes_ahead) -> int`, exactly as in `shared/contract.md` section 5.5.

```python
from prediction.predict import predict
predict("nibiru_arena", history, 30)   # history = last 60 min of the zone, ascending, last = now
```

- Returns the estimated people count (int >= 0) at now + `minutes_ahead`. `0` returns the current count.
- Trained horizons: 15 / 30 / 60. Other values are interpolated, anything above 60 uses 60.
- About 6 ms per call on CPU (12 ms for interpolated values). 17 zones x 3 horizons is about 0.3 s, fine for the 10 s server refresh.
- Raises `ValueError` whose message starts with the contract error code (`unknown_zone`, `missing_parameter`,
  `invalid_minutes_ahead`), so the server can map it to the JSON error format.
- Works with live, irregular timestamps (one point is enough) and with the replay data.

## How it works

1. **Typical day:** mean density per zone, festival day or not, every 15 min (from `history.csv`).
2. **Today vs typical:** current count, its value 5/15/30/60 min ago, the trend, ratio to the typical day.
3. **Lineup:** who is on stage in the zone now and at the target time, minutes to the next show, popularity 1-10
   (`lineup.csv`), and what plays in the Arena (a headliner empties the other zones).
4. One gradient boosting model per horizon (scikit-learn) learns how these combine.

If `model.pkl` is missing or will not load (another scikit-learn version), `predict()` prints one line and falls back
to steps 1 + 2 only (`features.profile_forecast`). It never crashes because of the model.

## Files

| File | What |
|---|---|
| `predict.py` | `predict()`, plus `explain()` (main drivers, for debugging and the pitch) and `history_from_csv()` (builds `history` from the CSV) |
| `features.py` | features shared by training and prediction |
| `train.py` | evaluation + training, writes `model.pkl` and `metrics.json` |
| `lineup.csv` | artist popularity 1-10 (our estimate; replace with a real metric if there is time) |
| `test_predict.py` | contract tests: types, speed < 50 ms, all 17 zones, errors, headliner effect |
| `plot_eval.py` | `eval_chart.png` for the pitch |

Data is read from `nibiru/data/` (`history.csv`, `events.csv`) and `shared/zones.json`; set `CROWDWISE_DATA` to use another folder.

```
pip install -r prediction/requirements.txt
python prediction/train.py --test-csv path/to/seed7/history.csv   # ~20 s
python -m pytest prediction -q
python prediction/predict.py 2026-07-17T23:00:00                  # table for all zones
```

## Results (test days 25-26 Jul, never seen in training)

| Horizon | MAE "stays as now" | MAE typical day | MAE model | vs "stays as now" | red zones: precision / recall | early warnings |
|---|---|---|---|---|---|---|
| +15 min | 175 | 168 | **102** | -41% | 93% / 92% | 23 / 36 |
| +30 min | 288 | 225 | **133** | -54% | 94% / 93% | 55 / 66 |
| +60 min | 475 | 284 | **159** | -66% | 93% / 89% | 91 / 103 |

MAE = average error in people per zone. Early warning = zone not red now but red at the target time.
On another simulated season (`generate_history.py --seed 7`) the numbers are almost the same (-39% / -52% / -65%).
Caveat: the history is simulated, so these numbers show the pipeline works, not real-world accuracy.
In production the model would be retrained on real counts, for example from cameras.
