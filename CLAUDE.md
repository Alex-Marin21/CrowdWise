# CrowdWise AI

Crowd management web app for the **NIBIRU** festival park in Costinesti (official map: nibiru.net/harta), built in a 24h hackathon (hackstage.ai) by a team of 5.
It shows how crowded each zone is **now and 15/30/60 minutes ahead**, and suggests the least crowded route between two zones.

> **Source of truth:** `shared/contract.md` (zone ids, endpoints, JSON fields, formulas, mocks).
> It changes **only after telling the whole team**. If this file disagrees with it, `shared/contract.md` wins: update this file.

## How it fits together

```
nibiru/data/history.csv (synthetic) --> FastAPI server (backend/) --GET /api/state, /api/route--> React app (frontend/)
                                               |
                                     predict() from prediction/

video + YOLO (detection/): separate demo that counts people on a clip, NOT connected to the server
```

- The server is the single source of truth: it computes density, level, trend, wait, predictions and routes. The frontend only displays.
- Frontend polls `GET /api/state` every 2s (no WebSockets).
- Prediction is a plain Python function imported by the server, not a separate service.
- **Data = replay:** we have no cameras. The server replays `history.csv` (synthetic data) on an accelerated clock; it is the app's only data source.
- **Detection is a standalone demo** on a video, to show that counting people with YOLO works. Nothing in the app depends on it.

## Stack

- **Detection:** Python, ultralytics YOLOv8n on **CPU** (no dedicated GPU), OpenCV. Counts people (class `person`) in a video clip.
- **Prediction:** Python, pandas. Simple and explainable beats clever.
- **Backend:** FastAPI. Routing = **Dijkstra** via NetworkX (`nx.shortest_path(G, a, b, weight="cost")`), edge cost = walk time x crowd factor.
- **Frontend:** React + Vite + Tailwind + react-leaflet, installable PWA. The map is the **official NIBIRU map image** as background
  (`L.CRS.Simple` + `ImageOverlay`, 1920x1008 px); zones are placed with their `x`,`y` pixel coordinates. `lat`/`lng` are kept as a fallback.
- **i18n:** all code and UI text in English; RO/EN toggle via `en.json` / `ro.json`. No hardcoded UI strings. Zone display names come from the translation files (`zones.<id>`).

## Repo layout

```
detection/     Ada    YOLO demo on a video, not connected to the server
prediction/    Vlad   predict.py with predict()
backend/       Alex   FastAPI app, NetworkX routing
frontend/      Alexia + Maria  React/Vite
  public/harta.jpg    official map image (1920x1008)
  src/map/     Alexia MapView and map layers
  src/ui/      Maria  side panel, time slider, RO/EN
  src/api.js   Alexia the only place that calls fetch
nibiru/        all    data/ (history.csv, events.csv: replay + prediction), official map, YOLO clips
shared/        all    contract.md, zones.json, stands.json, graph.json, mock_*.json
```

## Team and branches

| Person | Role | Branch | Works in |
|---|---|---|---|
| Ada | Detection (YOLO, CPU) | `feat/detection` | `detection/` |
| Vlad | Prediction | `feat/prediction` | `prediction/` |
| Alex (lead) | Backend, routing, integration, PR review | `feat/backend` | `backend/`, `shared/` |
| Alexia | Map | `frontend-map` | `frontend/src/map/`, `src/api.js` |
| Maria | UI panel, time slider, RO/EN, pitch | `feat/frontend-ui` | `frontend/src/ui/` |

## Zones (17, from the real NIBIRU map)

Full data (name, type, capacity, `x`/`y` on the map image, `lat`/`lng`, `map_letter`) is in **`shared/zones.json`**. Do not copy the list elsewhere: read it.
Capacities are **estimates** (no official numbers exist): ~70,000 peak visitors/day split by area.

`entrance_nw`, `entrance_se`, `nibiru_arena` (main stage), `central_stage`, `beer_garden`, `comedy_club`, `nibiru_square`, `food_court`,
`fashion_street`, `hype_play`, `amusement_park`, `planet_park`, `sports_courts`, `roller_rink`, `medical`, `camping`, `parking_bus`.

The old proposal (`main_stage`, `essence_stage`, `arena_stage`, `fun_zone`) is **gone**: those zones are not on the real map (Essence is a beauty stand).
`main_stage` -> `nibiru_arena`.

- `shared/stands.json`: all 182 stands from the official map (name, category, `x`/`y`, `lat`/`lng` for 145 of them, `zone_id`). Optional map layer.
- `shared/graph.json`: which zones connect by foot and the walk time in minutes (routing input).

Levels: `low` density < 0.5 (green), `medium` 0.5 to < 0.8 (yellow), `high` >= 0.8 (red). `density = count / capacity` (can go above 1.0).

## API (summary; exact JSON in `shared/contract.md`)

`minutes_ahead` is 0, 15, 30 or 60 (0 = now). Times are local ISO strings without timezone (`2026-07-17T23:00:00`, Europe/Bucharest).

1. `GET /api/zones`: static zone list, loaded once.
2. `GET /api/stands`: static stand list (optional layer).
3. `GET /api/state?minutes_ahead=0`: current or predicted state of all 17 zones + alerts + estimated queue per food/coffee/nightlife stand, same shape either way.
4. `GET /api/route?from=entrance_se&to=nibiru_arena&minutes_ahead=0`: `path` (zone ids), `points` ([x,y] on the map image), `coords` ([lat,lng]), `eta_minutes`, `avoided`.
   `from` is a Python keyword: use `Query(alias="from")` in FastAPI.
5. Prediction function (Vlad): `predict(zone_id: str, history: list[dict], minutes_ahead: int) -> int`.

Until the server is up, the frontend works from the `shared/mock_*.json` files, which use exactly these shapes. They replace Alexia's old `mockData.js`.

## Data and assets (prepared before the hackathon)

They live in `nibiru/`; the server reads `data/` directly, without copies:

- `zones.json`, `stands.json`, `harta-oficiala-1920x1008.jpg` (official map) -> go to `shared/` and `frontend/public/harta.jpg`.
- `data/`: **synthetic** prediction history for Vlad (no public per-zone data exists for any Romanian festival).
  `history.csv` = 5-min steps x 17 zones x 16-26 Jul 2026, 14:00-04:00; `events.csv` = show schedule; `generate_history.py` (seed 42, `--seed 7` for a test set); `README.md`.
  Anchored on real facts: ~70k/day at GALAXIA, 42k/day season average, program 18:00-03:00, real GALAXIA / NEBULA X lineups. Set times are invented.
  Also the data the server replays.
- **YOLO test videos (chosen):** "Inside NIBIRU at Night" walking tour https://www.youtube.com/watch?v=Y-8By2uWtWI (eye-level crowd, best for YOLOv8n; real start 2:47)
  and the sunset drone flight https://www.youtube.com/watch?v=QeeWpmvAj04 (people are small: use tiling/SAHI, or just for the map overview).
  YouTube is blocked from the cloud: download locally with `yt-dlp` (commands in `video/README.md`). Fallback: `fallback-opencv-vtest.avi` (fixed camera, pedestrians).

## Conventions

- **No direct pushes to `main`.** Work on your branch, open a PR, Alex merges.
- Small, frequent PRs (every 3 to 4 hours). `git pull origin main` and check it starts before opening one.
- Changes to `shared/` (contract, zones, mocks) only after telling the whole team: everyone depends on them.
- Never rename JSON fields or zone ids without updating `shared/contract.md` and telling the team.
- `App.jsx` is edited by one person at a time.
- Keep it simple: this is a 24h demo. Prefer hardcoded config, JSON files and in-memory state over databases, auth or extra services.
- **The demo must run with no network.** Download the video clip for the YOLO demo in advance.

## Checkpoints

- H+4: frontend runs on the shared mocks.
- H+10: real server with data from `history.csv`.
- H+18: feature freeze, only fixes.
- H+22: pitch rehearsal.
