# CrowdWise: contractul API (v1.2)

> **Regula:** schimbari doar cu anunt la toata echipa.
> Fisierul asta e sursa unica de adevar pentru id-uri de zone, endpoint-uri, campuri JSON, formule si mock-uri.
> Daca `CLAUDE.md`, brief-ul PDF sau codul nu se potrivesc cu el, **contractul castiga**.
> Orice schimbare: anunti pe grupul echipei, cresti versiunea (v1.1, v1.2...) si scrii ce s-a schimbat in sectiunea 11.

Status: **v1.2, propunere pentru aprobare** (Alex). Partile marcate *PROPUNERE* sunt formule de aprobat la sedinta; dupa aprobare scoatem marcajul.

---

## 1. Conventii generale

- Cod, chei JSON, id-uri: **engleza**, `snake_case`. Textul afisat vine din `en.json` / `ro.json` (fara stringuri hardcodate in UI).
- Server: FastAPI pe `http://localhost:8000`. Toate endpoint-urile incep cu `/api`. CORS deschis pentru `http://localhost:5173` (Vite).
- Timp: ora locala (Europe/Bucharest), ISO **fara timezone**, cu secunde: `"2026-07-17T23:00:00"`. `time` e ceasul simulat (sectiunea 10), nu ora reala.
- `minutes_ahead`: unul din `0`, `15`, `30`, `60`. `0` = acum. Orice alta valoare = eroare 400.
- Numere: `count` intreg; `density` float rotunjit la 2 zecimale; minutele intregi.
- `null` inseamna "nu se aplica" (ex. `wait_minutes` la o scena), nu "lipseste". Campurile sunt mereu prezente.

## 2. Zonele (17, harta reala NIBIRU)

Sursa: **`shared/zones.json`** (copie din `nibiru/zones.json`). Nu copiati lista in cod; o cititi din fisier sau din `GET /api/zones`.

| id | tip (`type`) | capacitate (estimare) |
|---|---|---|
| `entrance_nw` | entrance | 2000 |
| `entrance_se` | entrance | 2000 |
| `nibiru_arena` | stage | 15000 |
| `central_stage` | stage | 12000 |
| `beer_garden` | stage | 3000 |
| `comedy_club` | stage | 1500 |
| `nibiru_square` | stage | 5000 |
| `food_court` | food | 8000 |
| `fashion_street` | shopping | 6000 |
| `hype_play` | fun | 3000 |
| `amusement_park` | fun | 3000 |
| `planet_park` | fun | 10000 |
| `sports_courts` | sport | 1000 |
| `roller_rink` | sport | 1000 |
| `medical` | medical | 200 |
| `camping` | outside | 5000 |
| `parking_bus` | outside | 4000 |

- Tabelul e doar pentru citit repede; daca difera de `zones.json`, castiga `zones.json`.
- Capacitatile sunt **estimari** (nu exista cifre oficiale): ~70.000 vizitatori/zi la varf, impartiti dupa suprafata.
- `x`, `y` = pixel pe `harta-oficiala-1920x1008.jpg` (centrul zonei, +-30px). `lat`, `lng` = aproximativ, fallback.
- Numele afisate: cheile `zones.<id>` in `ro.json` / `en.json`. Campul `name` din `zones.json` e doar referinta (in romana).
- **Nu mai exista:** `main_stage` (acum `nibiru_arena`), `essence_stage`, `arena_stage`, `fun_zone`.
- `shared/stands.json`: cele 182 de standuri (nume, categorie, `x`/`y`, `lat`/`lng` la 145, `zone_id`). Strat optional pe harta.

### Harta in frontend

Fundal = imaginea oficiala `frontend/public/harta.jpg` (1920x1008) cu `L.CRS.Simple`:

```js
const bounds = [[0, 0], [1008, 1920]];           // [height, width]
const toLatLng = ([x, y]) => [1008 - y, x];      // pixel (x,y din JSON) -> punct Leaflet
// <MapContainer crs={L.CRS.Simple} bounds={bounds}> <ImageOverlay url="/harta.jpg" bounds={bounds}/> ...
```

Toate coordonatele pentru harta vin ca `[x, y]` in pixeli (campurile `x`, `y` si `points`). `toLatLng` e singura conversie, o tine Alexia in `src/map/`.

## 3. Nivele de aglomerare

`density = count / capacity` (poate trece de 1.0, ex. 1.12 la un headliner).

| level | density | culoare | hex |
|---|---|---|---|
| `low` | `< 0.5` | verde | `#22c55e` |
| `medium` | `0.5` pana la `< 0.8` | galben | `#eab308` |
| `high` | `>= 0.8` | rosu | `#ef4444` |

Pragurile sunt doar in backend. Frontend-ul coloreaza dupa `level`, nu recalculeaza din `density`.

## 4. Endpoint-uri

### 4.1 `GET /api/health`

Ca sa vezi daca serverul merge si la ce ora simulata e.

```json
{"status": "ok", "mode": "replay", "time": "2026-07-17T23:00:00"}
```
`mode` e mereu `"replay"` (datele vin din `history.csv`).

### 4.2 `GET /api/zones`

Lista statica, ceruta o data la pornirea aplicatiei. Raspuns = array-ul `zones` din `zones.json`, exact cu aceleasi campuri:

```json
[
  {"id": "nibiru_arena", "name": "Nibiru Arena", "map_letter": "A", "x": 1290, "y": 790,
   "capacity": 15000, "type": "stage", "lat": 43.96341, "lng": 28.643009, "stand_count": 3}
]
```

### 4.3 `GET /api/stands?zone_id=food_court`

Optional. Fara `zone_id` intoarce toate cele 182. Raspuns = array-ul `stands` din `stands.json`, aceleasi campuri:

```json
[
  {"id": "5_to_go", "nibiru_id": "nib-029", "name": "5 to Go", "category": "coffee", "category_ro": "Cafea",
   "lat": 43.964848, "lng": 28.643576, "x": 1266, "y": 500, "zone_id": "food_court", "description": "..."}
]
```

### 4.4 Detectia (Ada): nu trece prin API

`POST /api/detections` **a fost scos in v1.1**. Nu avem camere, deci aplicatia merge doar pe datele simulate din `history.csv`.
Detectia e o demonstratie separata: scriptul din `detection/` ruleaza YOLO pe un video si arata cati oameni vede. Nu trimite nimic la server.

### 4.5 `GET /api/state?minutes_ahead=0`

Starea tuturor celor **17 zone** + alerte. Aceeasi forma pentru acum si pentru predictie. Polling la **2 s**.

```json
{
  "time": "2026-07-17T23:00:00",
  "minutes_ahead": 0,
  "is_prediction": false,
  "mode": "replay",
  "zones": [
    {"id": "nibiru_arena", "count": 15942, "density": 1.06, "level": "high",
     "trend": "stable", "wait_minutes": null, "source": "replay"},
    {"id": "food_court", "count": 4105, "density": 0.51, "level": "medium",
     "trend": "stable", "wait_minutes": 7, "source": "replay"},
    {"id": "entrance_nw", "count": 231, "density": 0.12, "level": "low",
     "trend": "stable", "wait_minutes": 2, "source": "replay"}
  ],
  "alerts": [
    {"zone_id": "nibiru_arena", "level": "high", "type": "overcrowded",
     "message_key": "alert.overcrowded", "in_minutes": 0}
  ],
  "queues": [
    {"stand_id": "5_to_go", "zone_id": "food_court", "category": "coffee", "wait_minutes": 4, "queue_level": "low"}
  ]
}
```

| camp | ce e |
|---|---|
| `time` | momentul descris: acum + `minutes_ahead` |
| `is_prediction` | `true` cand `minutes_ahead > 0`. UI-ul arata clar "estimare" |
| `zones[].trend` | `"up"` / `"down"` / `"stable"` (formula 6.2) |
| `zones[].wait_minutes` | int sau `null` (formula 6.3). Doar `entrance` si `food` au valoare |
| `zones[].source` | `"replay"` (date simulate din `history.csv`) / `"prediction"` (cand `is_prediction`) |
| `alerts[].type` | `"overcrowded"` (e rosu acum / la momentul cerut) sau `"will_be_crowded"` (doar la `minutes_ahead=0`: va fi rosu in 30 min) |
| `alerts[].message_key` | `"alert.overcrowded"` / `"alert.will_be_crowded"`, cheie in `ro.json`/`en.json` |
| `alerts[].in_minutes` | `0` sau `30` |
| `queues[]` | coada estimata la fiecare stand cu `category` `food`, `coffee` sau `nightlife` care are `zone_id` (formula 6.6). `stand_id` = `id` din `stands.json` |
| `queues[].wait_minutes` | int, minute de stat la coada |
| `queues[].queue_level` | `"low"` sub 5 min / `"medium"` 5-9 min / `"high"` de la 10 min |

`zones` are mereu 17 elemente, in ordinea din `zones.json`.

### 4.6 `GET /api/route?from=entrance_se&to=beer_garden&minutes_ahead=0`

Drumul cel mai putin aglomerat intre doua zone, calculat cu densitatile de la `minutes_ahead`. In FastAPI: `frm: str = Query(alias="from")`.

```json
{
  "from": "entrance_se",
  "to": "beer_garden",
  "minutes_ahead": 0,
  "time": "2026-07-17T23:00:00",
  "path": ["entrance_se", "hype_play", "comedy_club", "nibiru_square", "food_court",
           "sports_courts", "amusement_park", "beer_garden"],
  "points": [[1690, 895], [1515, 740], [1470, 650], [1415, 555], [1330, 430], [1180, 410], [1035, 275], [885, 365]],
  "coords": [[43.962154, 28.645225], [43.963227, 28.644523], [43.963743, 28.644466], [43.964302, 28.64436],
             [43.965062, 28.644141], [43.96544, 28.643263], [43.96636, 28.642698], [43.966211, 28.641549]],
  "walk_minutes": 12,
  "eta_minutes": 18,
  "avoided": ["nibiru_arena"]
}
```

| camp | ce e |
|---|---|
| `path` | id-urile zonelor, de la `from` la `to` inclusiv |
| `points` | `[x, y]` pe imaginea hartii, pentru `Polyline` (cu `toLatLng`) |
| `coords` | `[lat, lng]`, fallback daca folosim harta reala |
| `walk_minutes` | timpul de mers fara aglomeratie pe drumul ales |
| `eta_minutes` | timpul estimat cu aglomeratia (formula 6.4) |
| `avoided` | zonele rosii de pe drumul cel mai scurt (fara aglomeratie) pe care ruta aleasa le ocoleste. Poate fi `[]` |

`from == to` -> `path: [from]`, `eta_minutes: 0`, `walk_minutes: 0`, `avoided: []`.

### 4.7 Functia de predictie (Vlad, in `prediction/predict.py`)

```python
def predict(zone_id: str, history: list[dict], minutes_ahead: int) -> int:
    """history = [{"timestamp": "2026-07-17T22:00:00", "count": 14210}, ...]
    ultimele 60 min ale zonei, ordonate crescator, pas ~5 min (ultimul = acum).
    Returneaza count estimat (int >= 0) la acum + minutes_ahead."""
```

- Ora curenta = `history[-1]["timestamp"]` (din ea scoti ora/ziua pentru profil).
- Poate citi `history.csv` / `events.csv` o singura data la import (profil pe ora). Fara retea, raspuns < 50 ms per apel.
- Daca `history` e gol sau ceva crapa: serverul foloseste ultima valoare cunoscuta (predictie "plata") si nu cade.

## 5. Graful zonelor (rutare)

Fisier: **`shared/graph.json`** (serverul il citeste direct de aici). Neorientat.

```json
{"edges": [{"from": "entrance_se", "to": "hype_play", "meters": 171, "walk_minutes": 2.4}]}
```

- 26 de muchii, toate cele 17 zone legate. *PROPUNERE:* vecinatatile sunt citite de pe harta; le verificam la sedinta.
- `walk_minutes = max(1.0, distanta_in_linie_dreapta * 1.3 / 70)` (1.3 = ocoluri, 70 m/min ~ 4.2 km/h).
- Generat de `shared/tools/make_mocks.py`. Daca schimbam muchii, rulam din nou scriptul.

## 6. Formule (*PROPUNERE*, de aprobat)

Toate se calculeaza **doar in backend**. Implementare de referinta: `shared/tools/make_mocks.py`.

### 6.1 Level
Vezi sectiunea 3.

### 6.2 `trend`
Comparam densitatea momentului afisat cu cea de acum 15 minute fata de el:

```
prev = densitatea la (time - 15 min)
  minutes_ahead = 0  -> prev = valoarea reala de acum 15 min (din istoric)
  minutes_ahead = 15 -> prev = acum
  minutes_ahead = 30 -> prev = predictia de la +15
  minutes_ahead = 60 -> prev = predictia de la +30   (pas mai mare, acceptat)
delta = density - prev
trend = "up" daca delta >= 0.05, "down" daca delta <= -0.05, altfel "stable"
```
De ce asa: foloseste doar valori pe care serverul le are deja, si sageata inseamna acelasi lucru la orice pozitie a slider-ului.

### 6.3 `wait_minutes`
Doar unde exista coada (intrari si food court), in rest `null`:

```
wait_minutes = round(count * queue_share / served_per_min)
  entrance: queue_share = 1.0,  served_per_min = 100   (cam 10 benzi x 10 pers/min)
  food:     queue_share = 0.15, served_per_min = 90    (~15% stau la coada, 45 standuri x 2 pers/min)
```
Exemplu: food_court cu 4105 oameni -> 4105 * 0.15 / 90 = 6.8 -> 7 min. La capacitate plina (8000) -> 13 min.

### 6.4 Ruta: cost, `eta_minutes`, `avoided`
Dijkstra cu NetworkX: `nx.shortest_path(G, frm, to, weight="cost")`.

```
crowd_factor(d) = 1 + 2 * min(d, 1.2)^2         # 0.2 -> 1.08, 0.5 -> 1.5, 0.8 -> 2.28, 1.0 -> 3.0
cost(muchie a-b) = walk_minutes * (crowd_factor(d_a) + crowd_factor(d_b)) / 2
eta_minutes      = max(1, round(suma cost pe path))
walk_minutes     = round(suma walk_minutes pe path)
avoided          = zonele cu level high de pe drumul cel mai scurt dupa walk_minutes care nu sunt in path
```
Densitatile `d` sunt cele de la `minutes_ahead` (deci ruta "peste 30 min" foloseste predictia). Zona de start si destinatia nu se evita niciodata.

### 6.5 Alerte
- `overcrowded`: orice zona cu `level == "high"` la momentul cerut.
- `will_be_crowded`: doar la `minutes_ahead = 0`, zona care acum nu e rosie dar predictia la +30 e rosie.

### 6.6 Cozile pe stand (`queues`)

```
popularity(stand) = 0.5 + crc32(stand_id) % 101 / 100      # intre 0.5 si 1.5, fix pentru fiecare stand
wait_minutes      = round(13.33 * min(density_zona, 1.2) * popularity)     # 13.33 = 8000 * 0.15 / 90
```
13.33 min e coada medie la food court plin (formula 6.3). `popularity` e **inventata**, ca standurile din aceeasi zona sa nu aiba toate aceeasi coada: nu exista date publice pe stand.

## 7. Erori

Acelasi format pentru toate erorile (handler propriu in FastAPI, inlocuieste formatul default `detail`):

```json
{"error": {"code": "unknown_zone", "message": "Zone 'main_stage' does not exist"}}
```

| HTTP | `code` | cand |
|---|---|---|
| 400 | `invalid_minutes_ahead` | `minutes_ahead` nu e 0/15/30/60 |
| 400 | `missing_parameter` | lipseste `from` sau `to` |
| 404 | `unknown_zone` | `zone_id` / `from` / `to` care nu e in `zones.json` |
| 404 | `no_route` | nu exista drum (nu ar trebui, graful e conex) |
| 404 | `not_found` | URL care nu exista |
| 500 | `internal_error` | orice altceva; serverul logheaza si nu cade |

Frontend: la eroare pastreaza ultima stare buna si arata un mic indicator "offline" (cheie `status.offline`).

## 8. Polling si cache

| ce | cine | cat de des |
|---|---|---|
| `GET /api/zones`, `GET /api/stands` | frontend | o data, la pornire |
| `GET /api/state?minutes_ahead=N` | frontend | la fiecare **2 s**, cu N-ul de pe slider; imediat cand se misca slider-ul |
| `GET /api/route` | frontend | cand se aleg from/to, cand se misca slider-ul, si la fiecare 10 s cat timp ruta e afisata |

Serverul calculeaza predictiile o data la **10 s** (cache per `minutes_ahead`), nu la fiecare request.

## 9. Mock-uri (in `shared/`)

Generate din `history.csv` pe **17 iul 2026, 23:00** (GALAXIA, intre Ozuna si DJ Snake), cu formulele de mai sus. Pentru predictii, mock-ul pune valorile reale din istoric de la +15/+30/+60.

| fisier | ce raspuns imita |
|---|---|
| `zones.json` | `GET /api/zones` (cheia `zones`) |
| `stands.json` | `GET /api/stands` (cheia `stands`) |
| `graph.json` | doar pentru backend |
| `mock_state_0.json` | `GET /api/state?minutes_ahead=0` |
| `mock_state_15.json`, `mock_state_30.json`, `mock_state_60.json` | `GET /api/state?minutes_ahead=15/30/60` |
| `mock_route.json` | `GET /api/route?from=entrance_se&to=beer_garden&minutes_ahead=0` |
| `tools/make_mocks.py` | regenereaza `graph.json` + mock-urile (`pip install pandas networkx`, apoi `python tools/make_mocks.py` din `shared/`) |

In `src/api.js`, un singur switch `USE_MOCK = true` alege intre mock si server. Restul aplicatiei nu stie diferenta. Mock-urile inlocuiesc vechiul `mockData.js`.

## 10. Datele aplicatiei (replay)

Singura sursa de date e `nibiru/data/history.csv` (date simulate), redat de server pe un ceas accelerat.

- Configurare: `REPLAY_START=2026-07-17T21:00:00`, `REPLAY_SPEED=10` (1 s real = 10 s simulate).
- Fiecare zona primeste `people_count` de la ceasul simulat. `time` din raspunsuri e ceasul simulat.
- La ora inchiderii (04:00) ceasul o ia de la capat, de la `REPLAY_START`, ca demo-ul sa nu ramana fara date.

## 11. Istoric versiuni

| versiune | data | ce |
|---|---|---|
| v1.0 | 2026-12-11 | Prima versiune: 17 zone reale NIBIRU, harta oficiala CRS.Simple, API `minutes_ahead`, Dijkstra, formule propuse. |
| v1.1 | 2026-12-12 | Fara camere: aplicatia merge doar pe `history.csv`. Scoase `POST /api/detections`, modurile `live`/`mixed` (`CROWDWISE_MODE`), `source: "camera"` si eroarea `invalid_payload`. Adaugata eroarea `not_found`. Graful si datele se citesc direct din `shared/` si `nibiru/data/`, fara copii in `backend/data/`. Pentru frontend si predictie JSON-ul ramane la fel. |
| v1.2 | 2026-12-12 | Camp nou `queues` in `GET /api/state`: coada estimata pe stand (formula 6.6). Restul campurilor raman la fel; mock-urile au si ele `queues`. |

## 12. Ce e acum depasit (fata de documentele vechi)

- **CLAUDE.md** (versiunea de dinainte de 11 dec) si **brief-ul PDF vechi**: 8 zone (`main_stage`, `essence_stage`, `arena_stage`, `fun_zone`...), camp `category` (acum `type`), `name_ro`/`name_en` in `/api/zones` (acum nume doar din traduceri), prag `high > 0.8` (acum `>= 0.8`), ruta doar cu `coords` (acum `points` [x,y] principal), mock-uri `mock_state.json` (acum `mock_state_{0,15,30,60}.json`), exemple cu data `2027-07-10`.
- Ghidurile vechi de lead (6 dec): `GET /api/state?time=`, `?frm=`, id-uri romanesti (`intrarea_gara`, `camping_nord`) nu se mai folosesc.
- `mockData.js` de pe vechiul `frontend-map`: nu se mai foloseste.
