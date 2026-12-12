# CrowdWise frontend – map part (Alexia, branch `frontend-map`)

```bash
cd frontend
npm install
npm run dev        # http://localhost:5173
```

- `src/api.js` – the only file that calls the server. `USE_MOCK = true` reads `../shared/` mocks; set `false` for FastAPI on `localhost:8000`.
  Exports `getZones`, `getStands`, `getState(minutesAhead)`, `getRoute(from, to, minutesAhead)`.
- `src/hooks/useCrowdState.js` – polls `/api/state` every 2 s (keeps last good state, `offline` flag).
- `src/hooks/useRoute.js` – loads `/api/route`, refreshes every 10 s.
- `src/map/MapView.jsx` – official map (`CRS.Simple`), 17 zones colored by `level`, stand queue pins, "You", route line, avoided zones. Props documented in the file; pass `t` from the UI for RO/EN names.
- `src/App.jsx` – map test screen with a small dev bar. Maria's UI (`src/ui/`, i18n, slider) replaces the dev bar.
