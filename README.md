# CrowdWise AI

Crowd management web app for the **NIBIRU** festival park in Costinești, built in 24 hours at [hackstage.ai](https://hackstage.ai).

It shows how crowded each of the 17 zones is **now and 15, 30 and 60 minutes ahead**, estimates the queues at food, coffee and bar stands, and suggests the least crowded route between two zones.

![Crowd density per zone, festival day vs normal day](nibiru/data/preview.png)

## How it works

```
history.csv (simulated) --> FastAPI server --> React app
                                 |
                             predict()

video + YOLO: separate demo, not connected to the server
```

- The **server** replays the data on an accelerated clock and computes density, trend, queues, alerts, predictions and routes.
- The **app** only displays what the server sends, refreshed every 2 seconds.
- **Routes** use Dijkstra, where crowded zones cost more to walk through.

## About the data

The crowd numbers are **simulated**: there is no public per-zone data for any Romanian festival. They are anchored in real facts (about 70,000 visitors a day, the real schedule hours and line-up, the official map). Zone capacities and the differences between stands are estimates.

We have no cameras on site. The YOLO demo shows on a video how people could be counted in production. Details: [nibiru/data/README.md](nibiru/data/README.md).

## Run the server

You need Python 3.10 or newer. From the repo root:

```bash
python3 -m venv backend/.venv
backend/.venv/bin/pip install -r backend/requirements.txt
backend/.venv/bin/uvicorn backend.main:app --reload --port 8000
```

On Windows, use `backend\.venv\Scripts\` instead of `backend/.venv/bin/`.

Then open http://localhost:8000/docs. Settings and tests: [backend/README.md](backend/README.md).

## Two apps, one server

| App | For | Local | Live |
|---|---|---|---|
| Phone app | visitors | http://localhost:5173 | https://crowdwise-nibiru.vercel.app |
| Command Center (PC) | organizers | http://localhost:5173/command.html | https://crowdwise-nibiru.vercel.app/organizator |

Run the frontend with `cd frontend && npm install && npm run dev`. The Command Center always needs the server; the phone app starts with mock data (see `frontend/src/api.js`).

The Command Center (`frontend/src/desktop/`) shows the problems of the next hour and the best fix for each. The fixes come from `backend/command.py`: it simulates the realistic options (who can be sent where, which show can move, how to share the queues) and keeps the best one.

**Publish:** `npx vercel --prod` from the repo root, on an up to date `main`. The settings are in `vercel.json`.

## Repo and team

| Folder | What | Who | Status |
|---|---|---|---|
| `backend/` | API, routing, alerts, queues | Alex | done |
| `prediction/` | crowd prediction | Vlad | in progress |
| `detection/` | YOLO demo on a video | Ada | in progress |
| `frontend/` | map, panels, RO/EN | Alexia, Maria | in progress (branch `frontend-map`) |
| `shared/` | API contract, zones, stands, mocks | everyone | v1.2 |
| `nibiru/` | simulated data, official map, video links | everyone | done |

**Before you write code, read [shared/contract.md](shared/contract.md)**: it is the source of truth for zone ids, endpoints, JSON fields and formulas.

## Working together

1. Work on your own branch, never directly on `main`.
2. Run `git pull origin main` often.
3. Open a small Pull Request when something works. Alex reviews and merges it.
4. Tell the whole team before changing anything in `shared/`.
