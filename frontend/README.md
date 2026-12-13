# Frontend

Two React apps in one Vite project, both using the same server.

| App | Page | Code |
|---|---|---|
| Phone app, for visitors | `index.html` | `src/App.jsx`, `src/ui/`, `src/map/` |
| Command Center, for organizers (PC) | `command.html` | `src/desktop/` |

```bash
npm install
npm run dev      # http://localhost:5173 and http://localhost:5173/command.html
npm run build
npm run lint
```

The Command Center needs the server on port 8000 (see [backend/README.md](../backend/README.md)). The phone app starts with the sample data in `shared/`; set `USE_MOCK = false` in `src/api.js` to use the server.

## Where things are

| Path | What |
|---|---|
| `src/api.js` | Server calls of the phone app |
| `src/hooks/` | Live state (refreshed every 2 seconds), routes, evacuation, what-if |
| `src/map/` | 2D map (Leaflet on the official image), 3D navigation (three.js), rain |
| `src/ui/` | Panels of the phone app |
| `src/i18n/` | Romanian and English texts |
| `src/desktop/` | Command Center: views, 3D map, charts and its own texts |
| `public/nibiru_map.glb` | 3D model of the park, made by `nibiru/model3d/build_map.py` |

Without WebGL, the phone app uses the 2D map and the Command Center shows a picture of the 3D park.
