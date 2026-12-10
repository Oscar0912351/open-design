# open-design

Private curated design-intelligence library and MCP server for high-quality AI design guidance.

Open Design helps AI coding and design agents avoid generic, low-taste output by grounding them in curated references, concrete design constraints, reusable patterns, and critical feedback.

## Documentation

- [Product & Technical Specification v0.1](docs/product-technical-spec-v0.1.md)

## MVP scaffold

Included in this repository:

- TypeScript/Fastify API
- Streamable HTTP MCP endpoint at `POST /mcp`
- Postgres schema and migration runner
- Manual reference ingestion and approval flow
- Seeded source catalogs and initial design-pattern taxonomy
- Docker Compose deployment for the trader server

MCP tools currently implemented:

- `search_references`
- `get_design_brief`
- `recommend_palette`
- `recommend_motion`
- `get_patterns`
- `ingest_reference`
- `approve_reference`

## Run with Docker Compose

Set an API key first:

```bash
export OPEN_DESIGN_API_KEY='generate-a-long-random-key'
docker compose up --build -d
```

Then:

```bash
curl http://localhost:8787/health
curl -H "Authorization: Bearer $OPEN_DESIGN_API_KEY" http://localhost:8787/api/patterns
```

The Postgres container is exposed only on `127.0.0.1:5435` for local inspection. The API/MCP server is exposed only on `127.0.0.1:8787` because the first version is private/internal.

## Deploy to the trader server

From a checkout on Oscar's Windows PC in Git Bash/WSL:

```bash
cd /c/Users/oscar/Desktop/APPS/SIDEQUESTS/open-design
bash scripts/deploy/deploy-local.sh
```

The script packages the checkout, uploads it to `~/opendesign` on `207.180.234.72`, creates a server-local `.env` with a generated `OPEN_DESIGN_API_KEY` on first deploy, runs `docker compose up --build -d`, and verifies `http://127.0.0.1:8787/health`.

Useful overrides:

```bash
OPEN_DESIGN_REMOTE=root@207.180.234.72
OPEN_DESIGN_REMOTE_DIR=opendesign
OPEN_DESIGN_SSH_KEY="$HOME/.ssh/id_ed25519_contabo_passwordless"
```

## Local development

```bash
npm install
cp .env.example .env
npm run migrate
npm run seed
npm run dev
```

Useful checks:

```bash
npm run typecheck
npm run build
```

## Ingestion example

```bash
curl -X POST http://localhost:8787/api/references \
  -H "Authorization: Bearer $OPEN_DESIGN_API_KEY" \
  -H 'content-type: application/json' \
  --data '{
    "title": "Example editorial SaaS page",
    "source_url": "https://example.com/editorial",
    "reference_type": "website",
    "product_type": "saas",
    "description": "Editorial landing page with strong hierarchy",
    "tags": [{"name":"editorial","kind":"style"}]
  }'
```

New references are created as `candidate` by default and only become trusted after approval:

```bash
curl -X POST http://localhost:8787/api/references/<id>/approve \
  -H "Authorization: Bearer $OPEN_DESIGN_API_KEY" \
  -H 'content-type: application/json' \
  --data '{"quality_score":86,"why_it_works":"Strong hierarchy and restrained typography."}'
```

## Web interface

The service now includes:

- Public landing page at `https://design.ossidev.dk/`
- Private console at `https://design.ossidev.dk/app`
- Reference gallery with internal-use screenshot crops, palettes, typography and detailed analysis
- OSSI Central sign-in with PKCE; API keys are created and revoked inside the console
- MCP setup instructions and client configuration snippets
- Request observability backed by the `api_requests` table

## MCP client configuration

Use the streamable HTTP endpoint:

```text
https://design.ossidev.dk/mcp
```

Clients must send:

```text
Authorization: Bearer <key>
```

Create agent keys in the console under **Access**. Keys are stored as SHA-256 hashes, shown plaintext only once, and can be revoked without rotating other clients. `OPEN_DESIGN_API_KEY` in `~/opendesign/.env` is only the server bootstrap/service key for imports and legacy automation — it is not the console login. On the server itself the service is still bound to localhost and is exposed externally through the Caddy block documented in `deploy/caddy/design.ossidev.dk.caddy`.

## First curated batch

The first-batch curation source list lives in `data/first-batch-sources.json`. The extraction script uses the public detail pages on BestSaaSWebDesigns as an analysis source, downloads internal-use AVIF reference crops, and produces `data/first-batch.generated.json` locally. Generated analysis/assets are intentionally gitignored because Open Design is private/internal-first and should not redistribute third-party material as repository content.

```bash
npm run curate:first-batch
OPEN_DESIGN_API_KEY='<server-key>' npm run import:first-batch
```

Asset uploads are stored in the Docker volume and exposed to authorized clients through `/api/assets/:id/file`. Reference search results include asset URLs, palettes, typography records, tags, rubric scores and concrete `why_it_works` analysis.

## Status

Working MVP with the first 20-reference curation/import pipeline. The library is still small; quality and usefulness should improve through deliberate expansion rather than bulk scraping.
