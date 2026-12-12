# Video Nibiru pentru detectie (YOLOv8n)

Verificate pe 2026-12-11 (am facut contact sheet cu cadre din fiecare).

| # | Link | Ce e | Bun pentru |
|---|------|------|-----------|
| 1 | https://www.youtube.com/watch?v=Y-8By2uWtWI | Walking tour noaptea, 1h24, fara taieturi, oameni la nivelul ochilor, aglomerat. Start real la 2:47 | Cel mai bun pt YOLO. 2:37 intrarea (arcada NIBIRU), 23:36 promenada, 44:35 parada, 49:49 / 65:33 multime densa |
| 2 | https://www.youtube.com/watch?v=CUdlN-b-5aU | Walking tour 4K la apus, 13 min, continuu | 0:25 intrare/multime, 1:15-2:55 promenada centrala, 5:25 roata, 10:26-12:56 food/standuri |
| 3 | https://www.youtube.com/watch?v=QeeWpmvAj04 | Drona la apus, 4:39, vedere de sus peste tot parcul | Overview harta / slide. Oamenii sunt mici, YOLOv8n prinde putin (merge cu tiling/SAHI) |
| 4 | https://www.youtube.com/watch?v=-Ov73TLsyNk | Aftermovie oficial, 2 min, taieturi rapide | Doar 0:49 si 1:50 (multime de sus la scena / Space Theater) |
| 5 | https://www.youtube.com/watch?v=kVhYGEP0FzM | Drona ziua, parcul gol | Baseline "zona goala" (0 persoane) |

Fallback static (camera fixa, pietoni): `fallback-opencv-vtest.avi` (din samples OpenCV, 768x576, 80s).

## Download (pe laptop, YouTube nu merge din cloud-ul meu)

```bash
pip install -U yt-dlp
# noaptea, 10 min de la 2:47, max 1080p
yt-dlp -f "bv*[height<=1080][ext=mp4]" --download-sections "*2:47-12:47" -o nibiru_night.mp4 https://www.youtube.com/watch?v=Y-8By2uWtWI
# walking tour 4K, tot (13 min), 1080p
yt-dlp -f "bv*[height<=1080][ext=mp4]" -o nibiru_walk.mp4 https://www.youtube.com/watch?v=CUdlN-b-5aU
# drona
yt-dlp -f "bv*[height<=1080][ext=mp4]" -o nibiru_drone.mp4 https://www.youtube.com/watch?v=QeeWpmvAj04
```
(`--download-sections` cere ffmpeg instalat.)

Nota: clipurile sunt ale autorilor lor; ok pt demo intern, in pitch zi sursa.
