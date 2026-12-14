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

Every reference in `fixtures/pages.json` carries `quality` (1-100, a
percentile within pages or within components), `design` and `similar`.
Browsing returns the best-ranked first and the index shows each kind's best
reference. `design.theme` and `design.palette` are measured from the pixels;
`design.traits` (style, visuals, type, layout, industry) come from zero-shot
CLIP ViT-L/14 classification and are hints, not curation. `quality` blends
the curation level of the source, a CLIP aesthetic score within the family,
sharpness, and whether motion, code or a full page is available, with a
penalty for near-duplicates. `similar` lists the six closest references by
image embedding from other pages or sources.

Agents search by look with `query` (synonyms such as "elegant" → luxury,
partial matches ranked lower), filter with `theme: "dark" | "light" | "mixed"`
and open visually similar work with `like: "<id>"`.

The enrichment runs locally after a catalog build and is not part of the
server: `node embed.mjs` (image embeddings and pixel metrics, cached in
`.local/enrich/cache/`, uses DirectML) and then `node score.mjs`, both in
`.local/enrich/`. `overrides.json` there pins a reference's quality by hand.

For the private, local review set only, run `npm run archive` and open
`http://127.0.0.1:18975/#archive`. Requires `.local/archive-review/candidates.json`
and its images on this machine. Never proxy this preview. No archive images
are bundled, mounted in Central mode, or passed to the MCP repository.

## Directions and agent workflow

`suggest_directions({ brief, kind?, theme?, images? })` returns up to three
directions. Each one is a seed reference that matches the brief's words and
synonyms, plus its closest visual neighbours from `similar`. Seeds are kept
apart by excluding each other's neighbours and repeating the same theme and
style. The contact sheet shows one direction per row with its seed and nearest
neighbour.

The server sends `instructions` at `initialize` with the workflow: brief →
direction → explore → inspect → build. The prompt `design_with_references`
takes a `brief` and gives the same steps in one message.

Directions are suggestions from automatic traits and embeddings. The agent
picks one itself, and the images are what it should trust.

## Verification

`npm run typecheck`, `npm run lint`, `npm test`, `npm run build`.
The Central contract tests use a local provider double; no production calls.
