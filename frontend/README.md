# CrowdWise frontend (React + Vite + Tailwind + react-leaflet)

```bash
cd frontend
npm install
npm run dev        # http://localhost:5173 (and http://<your-ip>:5173 from the phone)
```

- Needs `../shared/` (zones.json, stands.json, graph.json, mock_*.json) and `public/harta.jpg`.
- `src/api.js` is the only file that calls the server. `USE_MOCK = true` uses the mocks from `shared/`; set it to `false` when the FastAPI server runs on `localhost:8000`.
- First screen: swipe up → alerts. Swipe down (or "Open map") → map.
- "You" are fixed in `ME_ZONE` (App.jsx) because the demo has no GPS.

Folders: `src/map/` map (Alexia) · `src/ui/` panels, slider, RO/EN (Maria) · `src/hooks/` polling, route, swipe · `src/i18n/` en.json / ro.json.
