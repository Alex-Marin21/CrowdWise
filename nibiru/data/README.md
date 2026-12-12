# Date istorice pentru predictie (Vlad)

**Pe scurt:** datele sunt simulate, dar ancorate in date reale NIBIRU. Nu exista nicaieri numaratori publice pe zona si pe ora pentru NIBIRU (si nici pentru alt festival din Romania), asa ca le-am generat dupa tipare realiste.

## Fisiere

- `history.csv`: istoricul (31.603 randuri). Un rand = o zona la un moment, din 5 in 5 minute, 17 zone, 11 zile (16 iul - 26 iul 2026), fereastra 14:00 -> 04:00 in fiecare zi.
- `events.csv`: programul folosit (ce show e in ce zona si cand, plus flag de headliner).
- `generate_history.py`: generatorul (pandas + numpy). `python generate_history.py` scoate mereu aceleasi date (seed 42). `--seed 7` iti da alt "sezon" plauzibil, bun ca set de test.
- `preview.png`: grafic de control pentru o zi de festival si o zi normala.

## Coloane `history.csv`

| coloana | ce e |
|---|---|
| `timestamp` | ora locala ISO, pas 5 min (`2026-07-17T23:45`) |
| `date` | ziua de festival. Dupa miezul noptii ramane ziua de dinainte (01:00 pe 18 iul tine de 17 iul) |
| `festival` | `galaxia`, `nebula_x`, `opening` sau `none` (zi normala de promenada) |
| `weekday`, `hour`, `minute` | pentru feature-uri |
| `minutes_since_open` | minute de la 14:00 in ziua respectiva (0..840) |
| `zone_id`, `zone_type`, `capacity` | din `../zones.json` |
| `people_count` | **tinta**: cati oameni sunt in zona |
| `density` | `people_count / capacity` (>0.8 = rosu, 0.5-0.8 = galben) |
| `event_on`, `event_name`, `is_headliner` | daca in zona e show chiar acum |
| `temperature_c`, `rain` | vremea (pe 21 iul e furtuna seara) |
| `total_on_site` | cati oameni sunt in tot festivalul in acel moment |

## Cum e generat

1. **Cati oameni intra pe zi:** in zilele de festival ~55-74k (real: ~70k/zi in medie la GALAXIA, zilesinopti.ro), in zilele normale ~31-45k (real: media sezonului 42k/zi).
2. **Cati sunt inauntru in acelasi timp:** curba pe ore: putin dupa-amiaza, urca de la ~18:00, varf ~23:00-00:00 (~60% din intrarile zilei), se goleste dupa 02:00 (programul real e 18:00-03:00).
3. **Cum se impart pe zone:** fiecare zona are o "atractie" care depinde de ora: food court are varfuri la cina (~19:45) si dupa miezul noptii, zonele de joaca/sport sunt pline dupa-amiaza, scenele se umplu doar cand au show. Pe Arena, la headlineri (lineup real: DJ Snake, Ozuna, Charlotte de Witte, Black Coffee...), se aduna 40-65% din cei din festival. Orele seturilor nu sunt publice, deci sunt pe tiparul clasic (deschidere ~19:30, headliner ~23:00-00:00).
4. **Porti:** coada la porti vine din fluxul de intrare/iesire (varf la sosire si la plecare), 65% pe poarta NW (tren + parcare), 35% pe SE.
5. **Medical:** proportional cu lumea, mai mult noaptea tarziu in zilele de festival si cand e cald.
6. **Ploaie:** zonele de afara se golesc, lumea se muta la food court si berarie.
7. **Capacitate:** o zona poate trece putin peste capacitate (max ~115%, alerta rosie), nu mai mult.
8. **Zgomot:** zgomot corelat in timp (AR(1), ~5%), ca sa nu fie curbe perfecte.

## Cum il folosesti in `predict()`

Semnatura din contract: `predict(zone_id, history, minutes_ahead) -> int`. Idee simpla si explicabila:

- **profil pe ora:** din `history.csv`, media `people_count` pe `(zone_id, festival sau nu, minutes_since_open)`. Asta iti da "cat e de obicei peste 30 min".
- **corectie din prezent:** raportul dintre ce vezi acum (ultimele puncte din `history`) si profilul de acum, aplicat la profilul de peste `minutes_ahead`.
- **evenimente:** daca in `events.csv` incepe un headliner in urmatoarele 30-60 min pe Arena, profilul il prinde deja; poti adauga un boost explicit.
- Testeaza: antreneaza pe zilele 16-24 iul, verifica pe 25-26 (sau pe un CSV generat cu alt seed). Masoara MAE pe 15/30/60 min.

## Pentru juriu (Alex)

> "Nu exista date publice pe zona si pe minut pentru niciun festival din Romania, asa ca am simulat istoricul pornind de la date reale: harta oficiala NIBIRU, ~70.000 de vizitatori pe zi, programul 18-03 si lineup-ul real GALAXIA si NEBULA X. In productie, aceleasi coloane vin direct de la camerele noastre cu YOLO."

## Surse

- [NIBIRU: 282.000 de vizitatori in primele 4 zile](https://zilesinopti.ro/2026/07/20/nibiru-vizitatori-primele-zile-deschide/)
- [Primul sezon NIBIRU: peste 2,6 milioane de vizite](https://zilesinopti.ro/2026/09/01/primul-sezon-nibiru-vizitatori/)
- [GALAXIA Festival 2026 (lineup)](https://zilesinopti.ro/evenimente/nibiru-galaxia-festival-2026/)
- [NEBULA X 2026 (lineup)](https://zilesinopti.ro/evenimente/nibiru-nebula-x-2026/)
- Harta si zone: `../zones.json` (nibiru.net/harta)
