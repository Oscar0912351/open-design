# Open Design · performance, latency og stabilitet

Målt 21. desember 2026 på Windows (Node 24.19, Bun 1.4.2, Rust 1.98.1, Go 1.27, Python 3.12.8, Perl 5.42.3) med katalog `curated-v10`: 3 805 tilladte referencer, 2 699 i standardudvalget (`library`). Tallene er enkeltkørsler på samme maskine og varierer med CPU-belastning.

## Kør testene

```bash
npm run bench:core              # kerne-hotpaths + 13 stabilitetstjek
npm run bench:langs             # samme ranking-kerne i 6 sprog
npx vitest run tests/performance/stability.test.ts
npm test                        # hele suiten (63 tests)
```

`bench:langs` bruger Python fra `OPEN_DESIGN_PYTHON`, `python`, `python3` eller `py -3`. Mangler Python, springes sproget over med en note; de øvrige kører. Eksisterende benchmarks: `npm run bench:relevance`, `npm run bench:curation`, `node dist/scripts/bench-mcp.js` og `node dist/scripts/bench-web.js`.

## Gennemgåede filer

- Kerne og katalog: `src/catalog/search.ts`, `browse.ts`, `directions.ts`, `inspect.ts`, `manifestAdapter.ts`, `contract.ts`
- Server: `src/server/app.ts`, `web.ts`, `mcp.ts`, `usage.ts`, `archive.ts`, `console.ts`, `start.ts`
- Billeder: `src/media/cache.ts`, `crop.ts`, `sheet.ts`, `context.ts`
- Frontend: `web/main.tsx` (søgning/filtre, `useDeferredValue`, `useMemo`), `web/shared.tsx`, `web/style.css` og bundle-størrelser
- Eksisterende benchmark-scripts: `scripts/bench-mcp.ts`, `bench-web.ts`, `bench-relevance.ts`, `bench-curation.ts`

## Kerne-resultater (`npm run bench:core`)

| Måling | Resultat |
|---|---|
| Indlæsning af `fixtures/pages.json` | 71–99 ms |
| `listAllowedElements()` | 0,004 ms p50 (200 kald; laver en kopi) |
| Første søgning (kold, bygger ordforråd) | 102–113 ms |
| 120 søgninger, varm | p50 2,1–2,5 ms, p95 3,3–3,9 ms |
| Indeksvisning (`browseCatalog({})`) | p50 4,4–5,2 ms |
| `kind=hero` / `like=<id>` | p50 0,3 ms / 0,2 ms |
| Alle 450 sider (2 699 poster) | 0,6–1,1 s samlet, 1,2–2,1 ms/side |
| `suggestDirections`, 20 briefs | 13–25 ms samlet, p50 0,5–0,9 ms |
| `inspectElements`, metadata (3 id'er) | p50 0,05–0,10 ms |
| `inspectElements`, code | p50 0,5–0,6 ms |
| Crop render, kold → varm | 314–382 ms → 0,3–0,4 ms |
| Context render, kold → varm | 416–562 ms → 0,2 ms |
| `GET /api/samples`, første kald (br) | 116–209 ms (3 805 kort, 2 474 KB rå, 410 KB br) |
| `GET /api/samples`, efterfølgende (br / 304) | 3,8–5,9 ms / 0,4–1,5 ms |
| 10 samtidige kolde `/api/samples` | 87–182 ms, ét delt payload |
| `GET /api/samples/:id` | 0,3–0,5 ms |
| `usage.record` / `authorize` / `summary` (SQLite) | p50 0,45–0,50 / 0,01 / 0,18–0,28 ms |

MCP (`BENCH_ITERS=10 BENCH_COLD=2 node dist/scripts/bench-mcp.js`): initialize 31,7 ms kold / 7,6 ms varm. Varme værktøjskald ligger på p50 10,7–15 ms og p95 15,6–27,5 ms; svaret er 0–725 KB. Kolde p95 topper 30–512 ms, når billeder eller kontaktark skal dekodes og kodes første gang.

## Samme algoritme i forskellige sprog (`npm run bench:langs`)

Workloaden genereres fra `fixtures/pages.json` og de 120 regressionsqueries: 2 699 poster og samme parsede termer til alle sprog. Hver port kører `matchedTerms`, `primaryHits`, `searchRanker` og `rankRecords` (score, tier, kvalitet, kilde-dedupe, sortering). Alle seks ports gav præcis samme top-6-id'er og totaler som `browseCatalog()` (digest `dd3d54ed574e2d15`). 2 varme iterationer × 3 gentagelser pr. måling; kold = første gennemløb.

| Sprog | Runtime | Indlæs ms | Kold ms/q | Varm ms/q | p50 ms | p95 ms | q/s |
|---|---|---:|---:|---:|---:|---:|---:|
| Rust | rustc 1.98.1 | 22,3 | 0,292 | 0,257 | 0,236 | 0,393 | 3 886 |
| Go | go 1.27.0 | 17,2 | 0,269 | 0,226 | 0,183 | 0,595 | 4 427 |
| TypeScript | Node 24.19 (tsx) | 33,3 | 1,224 | 0,485 | 0,444 | 1,010 | 2 062 |
| TypeScript | Bun 1.4.2 | 37,9 | 1,150 | 0,490 | 0,457 | 0,921 | 2 040 |
| Python | 3.12.8 (embedded) | 29,7 | 1,796 | 1,604 | 1,527 | 2,326 | 623 |
| Perl | 5.42.3 | 46,5 | 5,119 | 5,063 | 4,965 | 7,569 | 198 |

Til sammenligning tager den rigtige app-vej `browseCatalog()` (zod-validering, kopi af repository-listen, query-normalisering og cachen) 2,23 ms varmt pr. query (p50 2,12 ms, 449 q/s) på samme kørsel. Portene isolerer altså selve rankingsløjfen; forskellen til app-vejen er rammeværk og validering.

## Fund og ændringer

1. **Rettet: statiske tekstassets blev Brotli-komprimeret på hver request.** `src/server/web.ts` fik streams fra `@fastify/static`, så `onSend` rørte ikke `compressText`-cachen. Målt på 256 KB `index-*.js`: første kold 31–36 ms, derefter ~7,2 ms pr. request (br) mod ~1,8 ms ukomprimeret. Efter ændringen buffers tekstassets én gang (grænse 16 MB, derover stadig streaming) og cachen genbruges: gentagne br-requests er ~1,8 ms, og CSS (22 KB) går fra ~1,9 ms til ~1,0 ms. Ny test dækker br-output og gentagne requests.
2. **Kold første søgning tager 102–113 ms** fordi `fields()` bygger ordforråd for alle poster i et `WeakMap` ved første brug. Herefter er queries 2,1–2,5 ms. Én gangs omkostning pr. proces; kan varmes ved opstart hvis første agentkald skal være hurtigt.
3. **`/api/samples` bygger hele payloadet ved første kald** (116–209 ms, 2,47 MB rå / 410 KB br). Samtidige kald deler én build. Hvis første sidevisning skal være hurtigere, kan payloadet forvarmes ved opstart.
4. **Paginering genberegner hele sorteringen pr. side** (450 sider, 0,6–1,1 s samlet). Fint ved 2 699 poster; ved større katalog bør rækkefølgen caches pr. katalogversion.
5. **Indeksvisning sorterer alle 50 kategorier ved hvert kald** (4,4–5,2 ms mod 2,1–2,5 ms for en query). Stabil og hurtig nok nu; cache pr. repository hvis den bliver hot.
6. **Kolde billedrenders tager 0,3–0,6 s** i sharp; varme kald <0,5 ms, og cache/disk-cache (eksisterende) genbruges efter genstart. Ingen ændring lavet.
7. **Lokal `dist/web/assets` vokser ved gentagne builds**, fordi Vite ikke rydder `outDir` uden for `web/`. Kun lokal diskplads; `index.html` peger på det aktuelle sæt. Ikke ændret.

## Stabilitet

`npm run bench:core` bestod 13/13 tjek: alle 120 queries giver gyldig status; fuld paginering besøger hver post præcis én gang; gentagne og samtidige browse/directions-kald giver identiske resultater; 25 fjendtlige input (store cursors, unicode, forkerte typer, tomme strenge) kaster ingen fejl i browse/directions/inspect; samtidige identiske renders deler én producent; fejlede renders caches ikke og kan forsøges igen; `/api/samples` bygger kun ét payload under samtidighed og svarer 304/400 korrekt.

`tests/performance/stability.test.ts` tilføjer 6 deterministiske tests for det samme. Hele suiten er 63/63 grøn.

## Ikke kørt / forbehold

- `bench-web.ts` (headless Chrome) er ikke genkørt i denne omgang; browser-tallene i README er fra tidligere måling.
- Racket, R (Rattle), Ruby og C var ikke installeret på maskinen og er derfor ikke målt. Portene ligger i `scripts/langs/`; nye sprog kan tilføjes samme sted og valideres mod digesten.
- Go-timeren på Windows har grov opløsning; derfor måles 3 gentagelser pr. sample og divideres, så p50/p95 er brugbare. Brug primært varm ms/q og q/s til sammenligning.
