"""
Generate a synthetic but realistic crowd history for the NIBIRU map zones.

Why synthetic: nobody publishes per-zone, per-minute crowd counts for NIBIRU
(or any Romanian festival). What IS public, and what this generator is anchored on:
  - ~70,000 entries/day on average in the first 4 days (GALAXIA weekend), zilesinopti.ro 20 Jul 2026
  - ~42,000 visitors/day season average (2M+ over 16 Jul - 31 Aug 2026), zilesinopti.ro 1 Sep 2026
  - evening program 18:00-03:00, promenade opens ~17:00
  - real festival calendar: GALAXIA 17-19 Jul (Fri-Sun), NEBULA X 23-26 Jul (Thu-Sun)
  - real stages from the official map (zones.json): Arena, Central Stage, Beer Garden (1000 seats,
    concert nightly), The Fool comedy, Piata Nibiru / Space Theatre, etc.
Set times per stage are NOT published, so they follow a typical festival pattern
(openers 19:30, main act ~22:30, headliner ~00:00).

Output (same folder):
  history.csv  one row per (timestamp, zone), 5-minute steps
  events.csv   the program used (which zone has a show when)

Run:  python generate_history.py            (deterministic, seed=42)
      python generate_history.py --seed 7   (another plausible "season")
"""
import argparse
import json
from datetime import datetime, timedelta
from pathlib import Path

import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
ZONES_FILE = HERE.parent / "zones.json"

STEP_MIN = 5
OPEN_HOUR = 14       # data window per "festival day": 14:00 -> 04:00 next morning
WINDOW_HOURS = 14

# ---- Calendar: 16 Jul (opening) to 26 Jul 2026 -------------------------------------------
# entries = total people entering that day. Festival days ~70k (published average for
# the GALAXIA weekend), normal promenade days ~35-45k (season average 42k).
DAYS = [
    # date,        festival,   entries, temp_c, rain_from_hour (None = dry)
    ("2026-07-16", "opening",   45000, 29, None),
    ("2026-07-17", "galaxia",   72000, 31, None),
    ("2026-07-18", "galaxia",   68000, 30, None),
    ("2026-07-19", "galaxia",   74000, 32, None),
    ("2026-07-20", "none",      34000, 28, None),
    ("2026-07-21", "none",      31000, 26, 19),     # evening storm, drops attendance
    ("2026-07-22", "none",      36000, 29, None),
    ("2026-07-23", "nebula_x",  55000, 30, None),
    ("2026-07-24", "nebula_x",  60000, 31, None),
    ("2026-07-25", "nebula_x",  66000, 30, None),
    ("2026-07-26", "nebula_x",  62000, 29, None),
]

# Headliners per day (real lineups). Arena sets: (start_hour, duration_h, artist, pull)
# pull = share of people on site drawn to the Arena while the set runs.
ARENA_SETS = {
    "2026-07-16": [(21.0, 1.5, "Opening show", 0.35)],
    "2026-07-17": [(19.5, 1.0, "Stefania", 0.25), (20.75, 1.0, "Inna", 0.40),
                   (22.25, 1.25, "Ozuna", 0.55), (23.75, 1.5, "DJ Snake", 0.65),
                   (1.5, 1.0, "Timmy Trumpet", 0.40)],
    "2026-07-18": [(20.5, 1.0, "Gordo", 0.35), (22.0, 1.25, "Olly Alexander", 0.50),
                   (23.5, 1.5, "Hugel", 0.60)],
    "2026-07-19": [(19.0, 1.0, "Andrei Ursu", 0.25), (20.25, 1.0, "Alina Eremia", 0.35),
                   (21.5, 1.0, "Antonia", 0.45), (22.75, 1.25, "Nicky Jam", 0.60),
                   (0.25, 1.25, "Clean Bandit", 0.55), (1.75, 1.0, "Farruko", 0.40)],
    "2026-07-23": [(22.0, 2.0, "Shimza", 0.45), (0.0, 2.5, "Black Coffee", 0.60)],
    "2026-07-24": [(23.0, 3.0, "John Summit", 0.60)],
    "2026-07-25": [(23.0, 3.0, "Charlotte de Witte", 0.65)],
    "2026-07-26": [(22.0, 1.5, "Mahony", 0.40), (23.5, 2.0, "The Martinez Brothers", 0.55),
                   (1.5, 1.5, "Marco Carola", 0.50)],
}
HEADLINER_PULL = 0.55  # sets with pull >= this are flagged is_headliner


def hour_of(ts, day_start):
    """Hours since midnight of the festival day (so 01:00 next day = 25.0)."""
    return (ts - day_start).total_seconds() / 3600.0


def norm_h(h):
    """Set start hours < 12 mean after midnight."""
    return h + 24 if h < 12 else h


def bump(h, center, width):
    return np.exp(-0.5 * ((h - center) / width) ** 2)


def on_site_fraction(h):
    """Share of the day's entries that are inside at hour h (0..1, peak ~0.62 around 23:00).
    People overlap (arrive 17-23, stay ~4h), so peak simultaneous < daily entries."""
    ramp_in = 1 / (1 + np.exp(-(h - 19.5) / 1.1))
    ramp_out = 1 / (1 + np.exp((h - 26.3) / 0.7))
    afternoon = 0.10 * bump(h, 16.5, 1.5)          # families / beach crowd before evening
    return 0.62 * ramp_in * ramp_out + afternoon * (1 - ramp_in)


def build_events(day, festival):
    """Return list of dicts: zone_id, start, end (hours), name, pull."""
    ev = []
    for start, dur, artist, pull in ARENA_SETS.get(day, []):
        s = norm_h(start)
        ev.append(dict(zone_id="nibiru_arena", start=s, end=s + dur, name=artist, pull=pull))
    # Central Stage: "8 shows per day" on the promenade, every ~75 min from 17:30
    for i in range(8):
        s = 17.5 + i * 1.25
        ev.append(dict(zone_id="central_stage", start=s, end=s + 0.75, name=f"Central show {i+1}",
                       pull=0.10 if festival == "none" else 0.06))
    # Beer garden: nightly live band
    ev.append(dict(zone_id="beer_garden", start=21.0, end=23.5, name="Live band", pull=0.05))
    # Comedy: two shows
    ev.append(dict(zone_id="comedy_club", start=20.0, end=21.25, name="Stand-up 1", pull=0.03))
    ev.append(dict(zone_id="comedy_club", start=22.5, end=23.75, name="Stand-up 2", pull=0.03))
    # Space Theatre / Piata Nibiru: two shows
    ev.append(dict(zone_id="nibiru_square", start=19.0, end=19.75, name="Space Theatre", pull=0.05))
    ev.append(dict(zone_id="nibiru_square", start=21.5, end=22.25, name="Space Theatre", pull=0.05))
    return ev


def zone_weights(h, zones, festival, events, rain):
    """Attractiveness weight of each inside zone at hour h (before events)."""
    is_fest = festival in ("galaxia", "nebula_x", "opening")
    w = {}
    for z in zones:
        zid, t = z["id"], z["type"]
        if t == "food":
            w[zid] = 0.10 + 0.22 * bump(h, 19.75, 1.0) + 0.12 * bump(h, 25.0, 0.8)
        elif t == "shopping":
            w[zid] = 0.05 + 0.10 * bump(h, 18.5, 1.5) + 0.04 * bump(h, 22.0, 1.0)
        elif t == "fun":
            size = (z["capacity"] / 3000) ** 0.5   # bigger park area attracts more
            w[zid] = size * (0.04 + 0.12 * bump(h, 18.0, 2.0)) * (0.6 if is_fest else 1.0)
        elif t == "sport":
            w[zid] = 0.015 + 0.03 * bump(h, 18.0, 1.5)
        elif t == "medical":
            w[zid] = 0.0           # handled separately
        elif t == "stage":
            w[zid] = 0.03
        else:
            w[zid] = 0.0
        if zid == "nibiru_arena" and not is_fest:
            w[zid] = 0.005         # Arena idle on non-festival days
        if rain and t in ("fun", "sport"):
            w[zid] *= 0.3          # open-air zones empty in rain
        if rain and zid in ("food_court", "beer_garden"):
            w[zid] *= 1.6          # people shelter under roofs
    # events: add pull, with 15 min warm-up and 20 min drain after
    active = {}
    for e in events:
        if e["start"] - 0.25 <= h <= e["end"] + 0.33:
            if h < e["start"]:
                f = (h - (e["start"] - 0.25)) / 0.25
            elif h > e["end"]:
                f = 1 - (h - e["end"]) / 0.33
            else:
                f = 1.0
            f = max(0.0, min(1.0, f))
            w[e["zone_id"]] = w.get(e["zone_id"], 0) + e["pull"] * 1.8 * f
            if f > 0.5:
                active[e["zone_id"]] = e
    return w, active


def generate(seed=42):
    rng = np.random.default_rng(seed)
    zones = json.loads(ZONES_FILE.read_text(encoding="utf-8"))["zones"]
    inside = [z for z in zones if z["type"] not in ("entrance", "outside")]
    cap = {z["id"]: z["capacity"] for z in zones}
    ztype = {z["id"]: z["type"] for z in zones}

    rows, event_rows = [], []
    noise = {z["id"]: 0.0 for z in zones}  # AR(1) multiplicative noise state

    for day, festival, entries, temp, rain_from in DAYS:
        day0 = datetime.fromisoformat(day)
        events = build_events(day, festival)
        for e in events:
            event_rows.append(dict(
                date=day, festival=festival, zone_id=e["zone_id"], name=e["name"],
                start=(day0 + timedelta(hours=e["start"])).isoformat(timespec="minutes"),
                end=(day0 + timedelta(hours=e["end"])).isoformat(timespec="minutes"),
                is_headliner=e["pull"] >= HEADLINER_PULL))
        day_entries = entries * rng.normal(1.0, 0.04)
        n_steps = WINDOW_HOURS * 60 // STEP_MIN
        prev_on_site = None
        for k in range(n_steps + 1):
            ts = day0 + timedelta(hours=OPEN_HOUR, minutes=k * STEP_MIN)
            h = hour_of(ts, day0)
            rain = rain_from is not None and rain_from <= h <= rain_from + 2.5
            on_site = day_entries * on_site_fraction(h) * (0.85 if rain else 1.0)
            # flows per 5 min (positive = arriving, negative = leaving)
            flow = 0.0 if prev_on_site is None else on_site - prev_on_site
            prev_on_site = on_site
            inflow = max(flow, 0) + 0.04 * on_site / 12   # constant churn
            outflow = max(-flow, 0) + 0.04 * on_site / 12

            w, active = zone_weights(h, inside, festival, events, rain)
            # walkways / in transit take the rest, not counted in any zone
            w_transit = 0.25
            total_w = sum(w.values()) + w_transit
            counts = {zid: on_site * wz / total_w for zid, wz in w.items()}

            # soft capacity: overflow spills to food court / square / fashion street
            spill = 0.0
            for zid in list(counts):
                limit = cap[zid] * 1.12
                if counts[zid] > limit:
                    spill += counts[zid] - limit
                    counts[zid] = limit * (1 - 0.03 * rng.random())
            for zid, share in (("food_court", 0.4), ("nibiru_square", 0.3), ("fashion_street", 0.3)):
                counts[zid] += spill * share

            # medical: proportional to crowd, more late on festival nights and when hot
            heat = max(0, temp - 27) * 0.08
            late = 1.0 + (1.5 / (1 + np.exp(-(h - 23) / 0.4)) if festival in ("galaxia", "nebula_x") else 0)
            counts["medical"] = on_site * 0.0006 * late * (1 + heat)

            # entrances: queue ~ 6 min of arrivals + 3 min of departures
            # entrance_nw (train + parking) takes 65%, entrance_se 35%
            gate_load = inflow * (6 / STEP_MIN) + outflow * (3 / STEP_MIN)
            counts["entrance_nw"] = gate_load * 0.65
            counts["entrance_se"] = gate_load * 0.35
            # outside zones
            counts["parking_bus"] = 0.35 * gate_load * 2.2 + 0.02 * on_site
            camping_base = 0.06 * day_entries if festival in ("galaxia", "nebula_x") else 0.02 * day_entries
            counts["camping"] = camping_base * (1.0 - 0.75 * on_site_fraction(h) / 0.62)

            for z in zones:
                zid = z["id"]
                noise[zid] = 0.8 * noise[zid] + rng.normal(0, 0.05)
                c = counts.get(zid, 0.0) * np.exp(noise[zid])
                # hard physical limit after noise: a zone can be packed a bit over its
                # comfortable capacity (red alert), never far beyond it
                c = min(c, cap[zid] * (1.15 - 0.04 * rng.random()))
                c = max(0, int(round(c)))
                ev = active.get(zid)
                rows.append(dict(
                    timestamp=ts.isoformat(timespec="minutes"),
                    date=day,
                    festival=festival,
                    weekday=day0.strftime("%a"),
                    hour=ts.hour,
                    minute=ts.minute,
                    minutes_since_open=int((h - OPEN_HOUR) * 60),
                    zone_id=zid,
                    zone_type=ztype[zid],
                    capacity=cap[zid],
                    people_count=c,
                    density=round(c / cap[zid], 3),
                    event_on=ev is not None,
                    event_name=ev["name"] if ev else "",
                    is_headliner=bool(ev and ev["pull"] >= HEADLINER_PULL),
                    temperature_c=temp,
                    rain=bool(rain),
                    total_on_site=int(round(on_site)),
                ))

    df = pd.DataFrame(rows)
    ev = pd.DataFrame(event_rows)
    return df, ev


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--seed", type=int, default=42)
    args = ap.parse_args()
    df, ev = generate(args.seed)
    df.to_csv(HERE / "history.csv", index=False)
    ev.to_csv(HERE / "events.csv", index=False)
    print(f"history.csv: {len(df)} rows, {df.zone_id.nunique()} zones, "
          f"{df.date.nunique()} days, {df.timestamp.min()} -> {df.timestamp.max()}")
    print(f"events.csv: {len(ev)} events")


if __name__ == "__main__":
    main()
