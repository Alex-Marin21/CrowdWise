"""Pitch chart: +30 min prediction vs reality on 25 Jul, a day the model never saw.
    python plot_eval.py   ->  eval_chart.png"""
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

from features import FEATURES, Context, data_paths
from train import HIGH, TEST_DAYS, fit_models, make_dataset

H, DAY = 30, "2026-07-25"
paths = data_paths()
hist = pd.read_csv(paths["history"])
train = hist[~hist.date.isin(TEST_DAYS)]
ctx = Context(paths["zones"], paths["events"], paths["lineup"], train)
model = fit_models(make_dataset(train, ctx))[H]
ds = make_dataset(hist[hist.date == DAY], ctx)
ds = ds[ds.horizon == H]

fig, axes = plt.subplots(2, 1, figsize=(12, 7), sharex=True)
for ax, z, title in [(axes[0], "nibiru_arena", "Nibiru Arena (Charlotte de Witte 23:00)"),
                     (axes[1], "food_court", "Food Court")]:
    d = ds[ds.zone_id == z].sort_values("ts")
    cap = d.capacity.iloc[0]
    pred = np.clip(model.predict(d[FEATURES]), 0, None) * cap
    target_t = d.ts + pd.Timedelta(minutes=H)
    ax.plot(d.ts, d.dens_now * cap, color="#9ca3af", lw=1.6, label="actual")
    ax.plot(target_t, pred, color="#7c3aed", lw=2.2, label=f"predicted {H} min earlier")
    ax.axhline(HIGH * cap, color="#dc2626", ls="--", lw=1)
    ax.text(d.ts.iloc[3], HIGH * cap * 1.03, "red level (density 0.8)", color="#dc2626", fontsize=9)
    alert = d.ts[(pred >= HIGH * cap) & (d.dens_now < HIGH)].min()
    real = d.ts[d.dens_now >= HIGH].min()
    if pd.notna(alert) and pd.notna(real):
        ax.annotate(f"will_be_crowded raised at {alert:%H:%M}\nzone actually red at {real:%H:%M}",
                    xy=(alert + pd.Timedelta(minutes=H), HIGH * cap), xytext=(alert - pd.Timedelta(hours=4), cap * 1.02),
                    arrowprops=dict(arrowstyle="->", color="#374151"), fontsize=9)
    ax.set_title(title, loc="left", fontsize=11)
    ax.set_ylabel("people")
    ax.set_ylim(0, cap * 1.3)
    ax.spines[["top", "right"]].set_visible(False)
axes[0].legend(loc="upper left", frameon=False)
fig.suptitle(f"CrowdWise AI: +{H} min prediction on {DAY} (not used for training)", x=0.01, ha="left")
fig.tight_layout()
fig.savefig("eval_chart.png", dpi=130)
print("eval_chart.png")
