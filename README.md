# Open Design

The project root contains the React site, sample library, account console and
read-only MCP server. Use Node 24.19 or later in the Node 24 line.

## Local preview

Run `npm ci` and `npm run preview`. Open `http://127.0.0.1:18975/`, then
**Console → Open local workspace**. This explicitly local, shared test
identity is not an OSSI account. Do not expose the preview through a proxy.
Use `PORT` to change the loopback port.

Create a key per client and store the one-time value in the client's private
settings. Use Streamable HTTP at `/mcp` with `Authorization: Bearer <key>`.
The console counts authenticated HTTP requests including initialization.
HTTP 200 does not imply tool success or model vision support. Browser activity
in the public sample gallery does not generate MCP requests.

MCP setup can create a read-only key after sign-in. Save the one-time value
before leaving setup. Browser preferences, bookmarks and named collections
are local to this browser. The console groups clients by API key. To show
recent inspection previews it keeps the approved IDs for up to 500 successful
inspection requests in process memory, scoped to the owner's request history.
Previews clear on restart. Prompts and images are not stored in usage history.

`npm run demo` is a separate MCP-only fixture server for the blind vision
protocol. It does not use account keys or serve the console.

## Collection

Open Design provides a ready-to-browse collection. Visitors and agents
do not need to upload, crop, tag or approve anything. The public library
and authenticated MCP use the same published collection. The private
archive is separate and never included in the build.

## Central mode

`npm start` requires `OPEN_DESIGN_ORIGIN=https://design.ossidev.dk`.
The process binds to loopback; HTTPS termination must preserve the original
Host header. Central owns the `/oauth-callback` registration for `open-design`
(`ossi-opendesign`). Login uses PKCE, state, Central 2FA when requested,
and an authenticated Central profile check. Exchange and verification relay
only Central's `ossi_device_id` and `ossi_device_trust` cookies. Central decides
whether to challenge a returning browser. Uncheck "Remember this browser
across OSSI apps" on shared devices. Only admins with a complete
profile and current terms can sign in. Local sessions last 15 minutes and
are lost on restart. Logging out of Open Design does not revoke agent keys.

Single-process storage: persist and privately back up `.local/console.sqlite`
using a SQLite-aware backup. Preview uses `.local/preview.sqlite` instead.
The database contains key digests, names, suffixes and request metadata.
New keys are also sealed with AES-256-GCM so their owner can rename and reveal
them. Revealing requires a Central sign-in within the last five minutes;
otherwise the console sends the owner through Central again, which lets a
trusted browser through and asks for 2FA otherwise. Set
`OPEN_DESIGN_KEY_SECRET` (32 bytes, base64) to keep the sealing key out of
the volume. Without it, `.local/console.key` is created once; anyone with
both that file and the database can read sealed keys, so back them up apart.
Losing the sealing key only disables reveal. Keys created before sealing
cannot be revealed.
History is retained until an operator implements a retention policy.
No legacy database, logs, assets or keys are imported.

The gallery is public sample data only. Never point the public sample routes
at a private catalog. Real Central sign-in and production backups still need
operator verification.

## Deploy to Contabo

Run `bash scripts/setup-deploy.sh` in Git Bash for a read-only preflight.
Add `--apply` once to install the restricted Open Design SSH command and
set `TRADER_SSH_KEY` and `TRADER_SSH_HOST_KEY` in this repository only.
It requires the local Contabo admin identity, a trusted Ed25519 known_hosts
entry, and GitHub CLI admin access. It refuses existing SSH configuration.
The server runs a fixed copy of `scripts/deploy.sh` at
`/usr/local/sbin/open-design-deploy`; changes to that file require separate
admin review and installation. The key permits `check` and `deploy <sha>`,
not an interactive shell. Treat deploy access as privileged: Docker loads
images and runs application code with access to the console database.
If setup fails after installation, review the `open-design-actions` entry
in root's authorized_keys, the handler and secret names before retrying.
Keep the existing Caddy proxy
from `design.ossidev.dk` to `127.0.0.1:8787`.

Push to `main` or run **Verify and deploy Open Design** manually on `main`.
Pull requests only verify. CI builds and starts the production image before
uploading it. The server replaces only the Open Design app, restoring the
previous container if readiness or public HTTPS checks fail. Expect a short
restart. The first successful switch leaves the legacy Compose app stopped;
do not restart the old stack on the same port. Postgres and assets stay intact.
Back up the `open_design_console` Docker volume separately: it holds the new
SQLite database, shared across releases. Rollback does not undo data changes.

## Websites and private review

`npm run preview` and Central mode use `fixtures/pages.json` and
`fixtures/library/`. These contain published third-party work: stills,
frames from the original recordings, page captures and pixel crops. Nothing
is generated or drawn in-house. References without code are `rights: reference`
(inspiration only, not licensed for reuse). See `web/public/credits.txt`
for makers and original sources.

Open-source components carry a `code` block and are `rights: licensed`,
`usage: reusable`. Under MIT the source files are bundled in
`fixtures/library/code/<id>.json` and returned by `inspect_elements` with
`view: "code"` (about 60,000 characters per call; `file` fetches one file
left out). Where the licence forbids passing the code on (React Bits,
MIT + Commons Clause) only the maker's install command and registry URL are
stored. `explore_elements` with `code: true` lists only references with
code. Never bundle paid or Pro source.

Landing pages (`lp-*`) are captured from the live site as stitched
1440 × 900 viewports, stored 1080 wide as AVIF, with the hero as a linked
detail. Fixed bars and cookie banners are hidden after the first viewport.
The Docker image excludes the synthetic blind-test manifest and its images.
Browse `kind: "website"` or any kind from the index with `explore_elements`.
Inspect `view: "crop"` for the still or a complete composition,
`view: "motion"` for six to nine time-ordered frames when `motionFrames`
is listed, and `view: "code"` when a code licence is listed. Use `slice` from 1 through `sliceCount` for readable sections. A website can have zero details.
Follow `details[].id` or `page.id` with the same inspection tool. The blind
test demo keeps its separate, unchanged 15-item manifest.

## Ranking and design notes

The library and MCP use the same search and editorial choices. See the
[curation plan](docs/CURATION.md). Open `/#library?view=featured` for the
editor's picks or `/#library?q=invoice%20table` for a specific query.
Run `npm run --silent bench:relevance` to check 100 bilingual tasks against
the titles, tags, traits and device metadata of the top three results in both
search paths. The report lists gaps under `summary.uncovered`. This measures
metadata coverage. Blind visual evaluation is a separate step.
Run `npm run --silent bench:curation` for a JSON report covering the 20 briefs
and 20 searches shared with the regression tests. Both `explore_elements` and `suggest_directions` take a
`selection` filter. The default `library` includes regular and featured work.
Use `featured`, `experimental`, `alternate` or `all` to change the selection.
Records awaiting review or recapture stay outside the repository, including
direct inspection and page context. Existing IDs and original files are retained.

Search prioritises the requested pattern, then editorial choices and automated
rank. Additional crops of the same source follow other results. Danish and
English keywords and exclusions such as `uden gradienter` and `without motion`
are supported. Directions respect kind, theme, viewport and selection for every
image. A seed can stand alone. Check `briefMatched` and each seed's `missing`
terms before picking a direction. Briefs with no matching subject terms return an empty result.
When no result fits the requested kind, the response may include a verified
`relatedSearch.input` for `explore_elements`. Use it only when a different
category helps. A payment form can illustrate one step of a checkout but
cannot establish the composition of a whole site. Try `payment form`,
`support inbox`, `sales pipeline` or `issue detail` for specific tasks.

Editorial observations describe what to study. Optional `quality` is the
automated percentile within pages or components. It combines source, CLIP
aesthetics, sharpness, availability of motion, code or a full page, and a
near-duplicate penalty. Theme and palette come from pixels. Reviewed phone
screens can use the screen theme instead of the surrounding canvas. CLIP traits are
hints. New details can have a measured palette before embeddings, ranks or
`similar` links exist. Use `like` for indexed visual neighbours.

The enrichment runs locally after a catalog build and is not part of the
server: `node embed.mjs` (image embeddings and pixel metrics, cached in
`.local/enrich/cache/`, uses DirectML) and then `node score.mjs`, both in
`.local/enrich/`. `overrides.json` there pins a reference's quality by hand.

For the private, local review set only, run `npm run archive` and open
`http://127.0.0.1:18975/#archive`. Requires `.local/archive-review/candidates.json`
and its images on this machine. Never proxy this preview. No archive images
are bundled, mounted in Central mode, or passed to the MCP repository.

## Directions and agent workflow

`suggest_directions({ brief, kind?, theme?, viewport?, selection?, images? })`
returns up to three directions. An explicit kind wins. For mobile screens and
named patterns the server infers a category from matching records. General
style briefs default to websites. A requested pattern must also appear in
neighbours. For example, an invoice table excludes unrelated tables, even if
their colours are similar. The contact sheet shows the seed and at most one
neighbour per row. Structured results include up to three neighbours.
The `similar` lists include editorial comparisons for reviewed product screens.

The server sends `instructions` at `initialize` with the workflow: brief →
direction → explore → inspect → build. The prompt `design_with_references`
takes a `brief` and gives the same steps in one message.

Directions are suggestions from automatic traits and embeddings. The agent
picks one itself, and the images are what it should trust.

## Performance

The preview serves the sample library from one process. These choices keep the
first load and agent calls cheap.

- `GET /api/samples` builds the list once per process and serves it with an
  `ETag` (304 when unchanged), `Cache-Control: private, max-age=300` and Brotli or
  gzip. It carries only what the grid, its filters and the search read: id, title,
  kind, viewport, size, alt text, tags, the design summary and traits, the theme
  and the licence name. That is 2.37 MB of the 4.38 MB a full record list had.
- `GET /api/samples/:id` returns the full record for one reference (design notes
  and palette, source and rights, code details, similar references) when its tile
  opens. Both routes read the same rights-filtered list, so a record that the
  catalog does not allow has no card and no detail.
- Built HTML, JavaScript and CSS are Brotli or gzip compressed. Hashed files under
  `/assets/` are `immutable` for a year; original and motion images are cached for
  a day.
- Rendered MCP images (crop, motion, context and contact sheet) are cached in
  process memory and in a size-capped directory under `.local/render-cache`. A key
  holds the asset path and the request parameters only, never an owner, key or
  prompt, because every image derives from the published fixtures. Memory keeps up
  to 96 MB and 160 images for 15 minutes; the disk copy keeps 256 MB, drops the
  oldest files first, writes files over 8 MB never, and adds the size and mtime of
  the source files to its key, so new fixtures never serve an old render. A
  restarted server reads finished images from there instead of running sharp again.
- Rendered PNGs use zlib level 6 instead of 9: about 5% more bytes for a third of
  the encode time, with the same pixels.
- Rendered images ship as the smaller of PNG and high-quality JPEG (see below).
- Contact sheet entries render in parallel, and a crop decodes its source once.
- Browsing memoizes the search words of every record; the library filters with a
  prepared lowercase search text and defers the query while typing.

### Browser-side numbers

`node dist/scripts/bench-web.js --base=http://127.0.0.1:18975 --runs=3` drives the
installed Chrome or Edge over the DevTools protocol; it needs no extra dependency.
It opens `/#library` at 1280x900 with the HTTP cache disabled, waits for the first
tile to paint, scrolls the whole gallery, types one search, then opens the first
tile and waits for its dialog. Options:
`--net=slow` emulates 4 Mbit/s with 70 ms RTT, `--block=<url pattern>` blocks
requests, `--skip=scroll,filter` stops after the load phase, `--query=<text>` sets
the search, `--shot=<file>` saves a screenshot of the open dialog, and `--label`
and `--out=<file>` name the run and write JSON.

Median of 4 runs per column, same machine and fixtures; the baseline is the
previous build from `git worktree add <dir> HEAD` on a second port. Each run also
opens the first tile and waits for its dialog to show fields (`--shot=<file>`
saves a screenshot of that state).

| | before, localhost | now, localhost | before, 4 Mbit/s | now, 4 Mbit/s |
|---|---|---|---|---|
| first tile painted | 286 ms | 187 ms | 12 373 ms | 1 724 ms |
| largest contentful paint | 298 ms | 192 ms | 12 654 ms | 1 996 ms |
| first screen bytes | 6 767 KB | 1 363 KB | 6 155 KB | 751 KB |
| ... `/api/samples` | 5 563 KB | 387 KB | 5 563 KB | 387 KB |
| ... tile images | 822 KB | 822 KB | 210 KB | 210 KB |
| requests, first screen | 22 | 22 | 12 | 12 |
| main-thread task, load | 169 ms | 151 ms | 402 ms | 183 ms |
| worst frame gap, load | 91 ms | 34 ms | 0 ms | 0 ms |
| scroll: task / worst gap | 112 / 0 ms | 108 / 0 ms | 173 / 0 ms | 172 / 0 ms |
| one search: task / worst gap | 153 / 0 ms | 154 / 0 ms | 182 / 0 ms | 174 / 0 ms |
| open one tile: click to fields | 18 ms | 21 ms | 18 ms | 131 ms |
| ... detail request | 0 B | 964 B | 0 B | 964 B |
| dialog fields | 8 | 8 | 8 | 8 |
| decoded vs displayed px | 5.7 / 0.5 Mpx | 5.7 / 0.7 Mpx | 5.7 / 0.5 Mpx | 5.7 / 0.7 Mpx |

Where each number comes from: bytes and requests are `transferSize` from
`PerformanceResourceTiming` per phase (the detail row counts `/api/samples/<id>`
without a view segment); first tile is a page probe that waits for the first grid
image to decode; LCP is the `largest-contentful-paint` observer; task time is the
`TaskDuration` delta from `Performance.getMetrics` over the phase; frame gaps come
from a `requestAnimationFrame` probe and only gaps over 50 ms are counted; the
dialog row is measured in the page from the click to the rendered field list.

Chromium in headless mode emits no `longtask` entries, so blocking work is reported
as the main-thread `TaskDuration` delta plus frame gaps. Script time during load is
35-40 ms of the task time; the worst gap also appears with the catalog request
blocked (131 ms task, 107 ms gap), so the rest is application boot.

The before column also lacks response compression, which the current build adds.
To separate the two, the same build from before this change answered
`/api/samples` with 627 366 B Brotli (4 383 821 B raw) and the split brought that to
395 900 B Brotli (2 367 437 B raw), 37% less; one full record is 643 B Brotli
(1 519 B raw). The dialog is `Loading reference…` until the record arrives, then
shows the same eight fields as before, plus design notes, related references and
the source links.

### MCP image payloads

Every rendered image used to go out as PNG whenever it fit the 2 MiB budget. A
contact sheet of six references is photographic, so PNG cost 1.26 MB where the
same pixels cost about 0.3 MB as JPEG.

PNG is now only encoded where it can still win. Across 86 real catalog images (80
crops from every kind, 6 sheets) PNG was never smaller than quality-86 JPEG, not
even for flat mockups: the flattest file was 9 KB as PNG and 3 KB as JPEG. Crops,
sheets and context views are therefore encoded once, as JPEG, straight from the
pixels they already have: the intermediate PNG that a sheet and a context view
used to build is gone, and so is the second encode.

The JPEG settings are the measured trade. mozjpeg's trellis search and scan
optimisation cost 85 ms on a 1536x1528 sheet for about 10% fewer bytes, so they
stay off; quality is 92 up to a megapixel and 86 above it. Resolution is unchanged:
1600 px on the long side for crops, motion frames and context views, 1536x1536 for
contact sheets. The tool names, input schemas and response fields are the same;
only `mimeType` follows the bytes. A 1:1 look at a sheet and a 1440x1000 slice
showed every label, number and body line readable in the JPEG the tools now send.

Payload per call, from `node dist/scripts/bench-mcp.js` on the same fixtures:

| call | before | after | |
|---|---|---|---|
| `explore_elements` index | 1 261 KB | 306 KB | −76% |
| `explore_elements` query + theme | 1 494 KB | 312 KB | −79% |
| `explore_elements` like | 906 KB | 226 KB | −75% |
| `explore_elements` kind=hero | 445 KB | 489 KB | +10% |
| `inspect_elements` crop | 290 KB | 76 KB | −74% |
| `inspect_elements` crop slice | 366 KB | 103 KB | −72% |
| `inspect_elements` crop, 3 ids | 1 233 KB | 458 KB | −63% |
| `inspect_elements` motion | 470 KB | 94 KB | −80% |
| `inspect_elements` context | 301 KB | 64 KB | −79% |
| `suggest_directions` | 1 555 KB | 292 KB | −81% |

The two cases that already went out as JPEG grow by 10%, because the trellis search
that made them smaller is off. Paying it back would add 85 ms to every cold sheet,
which is exactly the regression this build removes.

Cold calls (nothing in memory, cache directory removed) are at or below the old
build, because one JPEG from raw pixels is cheaper than a PNG encode, a second
encode or an intermediate PNG:

| case | cold p50/p95 before | cold p50/p95 after | restart p50/p95 | warm p50/p95 after |
|---|---|---|---|---|
| `explore_elements` index | 273 / 297 ms | 255 / 264 ms | 25 / 32 ms | 16 / 26 ms |
| `suggest_directions` | 514 / 529 ms | 522 / 527 ms | 25 / 28 ms | 14 / 18 ms |
| `inspect_elements` crop | 304 / 306 ms | 286 / 308 ms | 15 / 18 ms | 15 / 16 ms |
| `inspect_elements` context | 486 / 491 ms | 406 / 416 ms | 15 / 18 ms | 15 / 17 ms |

Median of two cold runs of 3 samples each, alternating the old and the new build in
the same session; the spread between runs is 10-20 ms. `suggest_directions` is
level: its six tall previews spend their time in the source decode, not in the
encoder. "Restart" is the same call with an empty memory and a warm cache
directory, which is what an agent sees after a redeploy: 15-32 ms instead of
286-522 ms. `BENCH_DISK_COLD=1` drops the cache directory before every cold call
and measures the one true first render; without it the cold column reuses the disk.
Warm calls stay at 14-16 ms.

### Thumbnails: measured and left out

The first screen fetches 822 KB of original tiles on a fast link and decodes
5.7 Mpx into 0.7 Mpx of display. Resized variants were judged against the runs
above and not added:

- First paint is gated by the catalog response. Tile requests start only when the
grid mounts, so a smaller tile cannot make the first tile paint earlier.
- Scrolling all 60 tiles showed no frame gap over 50 ms and 100-182 ms of
main-thread work across a ~4 s scroll, with originals in both builds.
- The 8x decode-to-display ratio costs memory (about 23 MB RGBA for the visible
tiles) but did not become measured jank here.
- Rendering on demand costs 65-264 ms of sharp decode per new image on the same
process that serves the catalog, which makes a first visit slower, not faster.

The catalog response was the largest remaining bucket, so the grid fields and the
full record are now split (see the list route above). What is left of the first
screen is tile images, 822 KB on a fast link. If the gallery grows past the 60
initial tiles or mobile traffic matters, that is the lever to revisit with the
same script on a phone profile: at device pixel ratio 3 a tile decodes nine times
the pixels shown here.

## Verification

`npm run typecheck`, `npm run lint`, `npm test`, `npm run build`.
The Central contract tests use a local provider double; no production calls.

`node dist/scripts/bench-mcp.js` prints local MCP timings per tool (cold and warm
p50 and p95, response size) plus the direct phase breakdown. Set `BENCH_ITERS` and
`BENCH_COLD` to change the sample counts; `BENCH_DISK_COLD=1` also clears the
render cache on disk before each cold call.
