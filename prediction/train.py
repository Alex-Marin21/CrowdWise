"""Train and evaluate the crowd prediction models.

    python train.py              # evaluate, then train on all days and write model.pkl
    python train.py --eval-only  # metrics only
    python train.py --test-csv ../tools/seed7/history.csv   # extra test on another simulated season

Split: train 16-24 Jul, test 25-26 Jul (days the model never saw).
Compared against:
  persistence  "it stays as it is now"
  profile      typical day + correction from now (features.profile_forecast)
"""
import argparse
import json
import pickle
import time

import numpy as np
import pandas as pd
import sklearn
from sklearn.ensemble import HistGradientBoostingRegressor

from features import (FEATURES, HORIZONS, LAGS, HERE, Context, data_paths,
                      profile_forecast)

TEST_DAYS = ["2026-07-25", "2026-07-26"]
HIGH = 0.8            # contract: level "high" from 0.8
MODEL_FILE = HERE / "model.pkl"


def make_dataset(df, ctx):
    """One row per (zone, timestamp, horizon) with the same features predict() builds."""
    df = df.sort_values(["zone_id", "timestamp"]).reset_index(drop=True)
    df["ts"] = pd.to_datetime(df["timestamp"])
    df["dens_now"] = df["people_count"] / df["capacity"]
    g = df.groupby(["zone_id", "date"])["dens_now"]
    prev = df["dens_now"]
    for lag in LAGS:                                   # missing (start of day) -> reuse the shorter lag
        df[f"dens_lag{lag}"] = g.shift(lag // 5).fillna(prev)
        prev = df[f"dens_lag{lag}"]
    rows = []
    for h in HORIZONS:
        tgt = g.shift(-h // 5)
        ok = tgt.notna()
        part = df[ok]
        ctxf = pd.DataFrame([ctx.context_features(z, t, h) for z, t in zip(part.zone_id, part.ts)],
                            index=part.index)
        x = pd.concat([part[["zone_id", "date", "ts", "dens_now"] + [f"dens_lag{l}" for l in LAGS]], ctxf], axis=1)
        # same formulas as features.finish(), vectorized
        x["trend_15"] = x["dens_now"] - x["dens_lag15"]
        x["trend_60"] = x["dens_now"] - x["dens_lag60"]
        x["ratio_to_profile"] = np.minimum(x["dens_now"] / np.maximum(x["profile_now"], 0.02), 5.0)
        x["horizon"] = h
        x["target"] = tgt[ok]
        rows.append(x)
    return pd.concat(rows, ignore_index=True)


def new_model():
    return HistGradientBoostingRegressor(max_iter=350, learning_rate=0.06, max_leaf_nodes=31,
                                         min_samples_leaf=30, l2_regularization=0.1,
                                         categorical_features=[0], random_state=0)


def fit_models(ds):
    models = {}
    for h in HORIZONS:
        d = ds[ds.horizon == h]
        m = new_model()
        m.fit(d[FEATURES], d["target"])
        models[h] = m
    return models


def evaluate(models, ds, label):
    print(f"\n== {label} ==")
    print(f"{'horizon':>8} | {'MAE persistence':>16} | {'MAE profile':>12} | {'MAE model':>10} | "
          f"{'vs persist.':>11} | {'high: prec/recall':>17} | {'early warning':>13}")
    res = {}
    for h in HORIZONS:
        d = ds[ds.horizon == h]
        cap = d["capacity"].values
        y = d["target"].values
        p_model = np.clip(models[h].predict(d[FEATURES]), 0, None)
        p_prof = d.apply(lambda r: profile_forecast(r, h), axis=1).values
        p_pers = d["dens_now"].values
        mae = lambda p: np.mean(np.abs(p - y) * cap)          # in people
        y_hi, p_hi = y >= HIGH, p_model >= HIGH
        tp = (y_hi & p_hi).sum()
        prec, rec = tp / max(p_hi.sum(), 1), tp / max(y_hi.sum(), 1)
        early = (p_pers < HIGH) & y_hi                        # not red now, red at target
        caught = (early & p_hi).sum()
        r = dict(mae_persistence=round(mae(p_pers)), mae_profile=round(mae(p_prof)), mae_model=round(mae(p_model)),
                 improvement_pct=round(100 * (1 - mae(p_model) / mae(p_pers)), 1),
                 high_precision=round(float(prec), 3), high_recall=round(float(rec), 3),
                 early_warnings_caught=int(caught), early_warnings_total=int(early.sum()))
        res[h] = r
        print(f"{'+' + str(h) + ' min':>8} | {r['mae_persistence']:>16,} | {r['mae_profile']:>12,} | "
              f"{r['mae_model']:>10,} | {r['improvement_pct']:>+10.0f}% | "
              f"{prec:>8.0%} / {rec:<6.0%} | {caught:>5} / {early.sum():<5}")
    print("MAE = mean absolute error in people per zone. 'early warning' = zone not red now but red at "
          "the target time; shows how many the model flagged in advance.")
    return res


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--eval-only", action="store_true")
    ap.add_argument("--test-csv", help="extra test set, e.g. generate_history.py --seed 7")
    args = ap.parse_args()

    paths = data_paths()
    hist = pd.read_csv(paths["history"])
    t0 = time.time()

    train_df, test_df = hist[~hist.date.isin(TEST_DAYS)], hist[hist.date.isin(TEST_DAYS)]
    ctx = Context(paths["zones"], paths["events"], paths["lineup"], train_df)   # profile from training days only
    ds_train, ds_test = make_dataset(train_df, ctx), make_dataset(test_df, ctx)
    models = fit_models(ds_train)
    report = {"test_days": evaluate(models, ds_test, f"Test on unseen days {TEST_DAYS} (trained on 16-24 Jul)")}
    if args.test_csv:
        other = pd.read_csv(args.test_csv)
        other = other[other.date.isin(TEST_DAYS)]
        report["other_season"] = evaluate(models, make_dataset(other, ctx),
                                          f"Test on {args.test_csv}, days {TEST_DAYS} (different random season)")
    (HERE / "metrics.json").write_text(json.dumps(report, indent=2))

    if not args.eval_only:
        ctx_all = Context(paths["zones"], paths["events"], paths["lineup"], hist)
        models_all = fit_models(make_dataset(hist, ctx_all))
        with open(MODEL_FILE, "wb") as f:
            pickle.dump({"models": models_all, "features": FEATURES, "horizons": HORIZONS,
                         "sklearn": sklearn.__version__}, f)
        print(f"\nSaved {MODEL_FILE.name} (trained on all {hist.date.nunique()} days) in {time.time() - t0:.0f}s")


if __name__ == "__main__":
    main()
