# Open Design — Product & Technical Specification v0.1

## Vision

Open Design is a private, curated design-intelligence system that gives AI coding and design agents access to high-quality visual references, design principles, component patterns, palettes, motion references, and critical evaluation tools.

The goal is not to generate more AI output. The goal is to reduce generic, low-taste “AI slop” by grounding agents in carefully selected examples of excellent design and translating those examples into actionable constraints.

## Product Principles

1. **Curation over volume** — 100 excellent references beat 10,000 mediocre ones.
2. **References are not enough** — every reference must include analysis, reusable patterns, and rationale.
3. **Concrete output beats vague taste** — agents receive tokens, layout rules, do/don’ts, and implementation guidance.
4. **No plagiarism pipeline** — the system teaches patterns and quality signals; it does not copy proprietary work wholesale.
5. **Private first, open later** — architecture should separate code, curated data, and licensed assets so parts can become public later.
6. **Human taste is the moat** — AI can assist ingestion and tagging, but final quality approval is human-controlled.

## Primary Users

- AI coding agents building UI or visual experiences
- Human designers/developers curating references
- Oscar’s internal agent workflows running on the trader server

## Core Use Cases

### 1. Find relevant design inspiration

An agent asks for high-quality examples for a SaaS dashboard, pricing page, mobile onboarding flow, dark-mode fintech product, or motion-heavy landing page.

The MCP returns a compact set of curated references with:
- source URL and attribution
- screenshot or thumbnail reference where permitted
- tags and design attributes
- quality scores
- why the reference works
- reusable patterns and constraints

### 2. Create a design brief

Before implementation, an agent requests a design brief for a product surface.

Output includes:
- visual direction
- palette and typography recommendations
- layout and spacing rules
- motion guidance
- component patterns
- anti-patterns to avoid
- 3–7 highly relevant references

### 3. Critique an existing UI

An agent or human submits screenshots, HTML/CSS, or a description.

The system evaluates:
- hierarchy
- spacing and rhythm
- typography
- color use
- affordances
- motion appropriateness
- originality and taste
- implementation quality

It then returns specific improvement instructions rather than generic feedback.

### 4. Build or refine a design system

The MCP can propose cohesive design tokens and usage rules based on a chosen direction:
- colors
- type scale
- spacing scale
- radii
- shadows
- borders
- motion timings
- component states
- accessibility constraints

## Non-Goals for MVP

- A public community submission platform
- Automated mass scraping of copyrighted assets
- Generating final production-ready UI images
- Replacing human curation
- A full vector-search platform before the data model is proven

## Inspirations and Source Types

Initial inspiration sources include:
- bestsaaswebdesigns.com
- impeccable.style
- inspora.design
- 60fps.design
- posts.design
- bencho.dev
- transitions.dev
- backgrounds.supply
- manually selected product screenshots and design systems

These sources should be treated as discovery and attribution channels. The system must avoid becoming an unauthorized redistribution layer for copyrighted material.

## Legal and Licensing Approach

Because the first version is private and internal, local screenshots can be used for analysis when necessary, but the system should still be designed responsibly.

Recommended model:
- Store canonical source URL, title, author/owner, and attribution.
- Store extracted metadata and analysis as first-class data.
- Store screenshots or assets only when needed for internal analysis or when rights are clear.
- Keep asset storage separate from metadata so public/open-source migration is possible.
- Prefer linking to original sources over redistributing full media.
- Track license/permission status per asset.

## Architecture

### High-Level Components

1. **MCP Server**
   - Exposes design intelligence tools to agents.
   - Runs as a Docker service on the trader server.

2. **Design Intelligence API**
   - Internal service layer used by the MCP server and admin UI.
   - Owns business logic, scoring, retrieval, and curation workflows.

3. **Postgres Database**
   - Stores structured metadata, tags, quality scores, notes, and relationships.
   - Uses `pgvector` later for semantic retrieval.

4. **Object/File Storage**
   - Stores screenshots, thumbnails, palettes, motion clips, and derived assets.
   - Can start as server-local storage.

5. **Admin Curation UI**
   - Lightweight internal web interface for importing, tagging, reviewing, and approving references.

6. **Ingestion Workers**
   - Extract metadata from URLs/screenshots.
   - Generate draft tags, palette candidates, typography guesses, and analysis.
   - Human approval required before references become “trusted”.

## Recommended Technology

- Language: **TypeScript**
- Runtime: Node.js
- MCP framework: FastMCP or the official Model Context Protocol TypeScript SDK
- API: Fastify or Hono
- Database: Postgres 16+
- ORM/query layer: Drizzle or Prisma
- Validation: Zod
- Storage: filesystem initially, S3-compatible object storage later
- Admin UI: React + Vite, or defer until after MCP/API MVP
- Deployment: Docker Compose service on trader server

## Data Model v0.1

### `references`

A curated design reference.

Fields:
- `id`
- `title`
- `source_url`
- `source_name`
- `author_or_owner`
- `license_status` (`unknown`, `internal-only`, `licensed`, `public-domain`, `permission-granted`, `link-only`)
- `reference_type` (`website`, `app`, `component`, `motion`, `palette`, `poster`, `typography`, `background`, `transition`)
- `product_type` (`saas`, `fintech`, `portfolio`, `ecommerce`, `devtools`, `mobile`, `landing-page`, etc.)
- `description`
- `why_it_works`
- `quality_status` (`candidate`, `approved`, `rejected`, `archived`)
- `quality_score` (0–100)
- `added_by`
- `created_at`, `updated_at`

### `assets`

Files connected to references.

Fields:
- `id`
- `reference_id`
- `asset_type` (`screenshot`, `thumbnail`, `video`, `gif`, `palette-image`, `font-specimen`)
- `storage_path`
- `width`, `height`, `duration_ms`
- `license_status`
- `created_at`

### `design_attributes`

Normalized extracted attributes.

Fields:
- `id`
- `reference_id`
- `layout_pattern`
- `visual_style`
- `density`
- `contrast_level`
- `personality`
- `industry`
- `motion_profile`
- `notes`

### `color_palettes`

Fields:
- `id`
- `reference_id` nullable
- `name`
- `colors` JSON array with hex, role, contrast notes
- `mood`
- `usage_notes`
- `quality_score`

### `typography_sets`

Fields:
- `id`
- `reference_id` nullable
- `display_font`
- `body_font`
- `mono_font` nullable
- `type_scale` JSON
- `usage_notes`
- `quality_score`

### `patterns`

Reusable design patterns abstracted from one or more references.

Fields:
- `id`
- `name`
- `category` (`hero`, `navigation`, `pricing`, `dashboard`, `cards`, `forms`, `motion`, `empty-state`, etc.)
- `description`
- `when_to_use`
- `implementation_notes`
- `do_rules`
- `dont_rules`
- `quality_score`

### `reference_patterns`

Many-to-many connection between references and patterns.

### `tags`

Controlled taxonomy plus flexible tags:
- `id`
- `name`
- `kind` (`style`, `industry`, `surface`, `component`, `motion`, `mood`, `technique`)

### `reference_tags`

Many-to-many connection between references and tags.

### `critiques`

Stored critique outputs for screenshots or implementations.

Fields:
- `id`
- `input_type`
- `input_reference`
- `scores` JSON
- `feedback` JSON
- `created_at`

## Quality Rubric

Each approved reference should be scored from 0–10 on:

1. **Hierarchy** — clear prioritization and scanning behavior
2. **Typography** — font choice, pairing, scale, line-height, texture
3. **Spacing** — rhythm, density, alignment, whitespace confidence
4. **Color** — restraint, contrast, palette cohesion, accessibility
5. **Composition** — layout originality, balance, grid discipline
6. **Motion** — appropriateness, timing, polish, restraint
7. **Craft** — details, states, responsiveness, consistency
8. **Originality** — distinctiveness without gimmickry
9. **Usefulness** — whether the pattern can teach reusable lessons
10. **Execution** — implementation quality and finish

Suggested aggregate:
- `90–100` exceptional / canonical
- `80–89` excellent / approved
- `70–79` useful but limited
- `<70` not trusted for agent recommendations unless specifically requested

## MCP Tools v0.1

### `search_references`

Input:
- `query`
- `reference_type`
- `product_type`
- `style`
- `industry`
- `surface`
- `motion_required`
- `min_quality_score`
- `limit`

Output:
- ranked references with metadata, scores, tags, assets, why-it-works notes, and reusable patterns

### `get_design_brief`

Input:
- `product_type`
- `surface`
- `industry`
- `audience`
- `desired_personality`
- `constraints`
- `references_wanted`

Output:
- structured brief with visual direction, tokens, layout rules, motion guidance, references, do/don’ts

### `critique_design`

Input:
- `description`, `screenshot_asset`, `html`, or `url` depending on supported phase
- `target_quality_bar`
- `context`

Output:
- category scores
- prioritized fixes
- missing craft details
- anti-slop warnings
- references that demonstrate the fix

### `recommend_palette`

Input:
- `mood`
- `industry`
- `contrast_requirements`
- `dark_or_light`
- `brand_constraints`

Output:
- palette tokens with roles, usage rules, accessibility notes, references

### `recommend_motion`

Input:
- `surface`
- `interaction_type`
- `personality`
- `performance_constraints`

Output:
- motion patterns, durations, easing, distance/scale guidance, reduced-motion fallback, references

### `get_patterns`

Input:
- `category`
- `product_type`
- `quality_threshold`

Output:
- reusable implementation patterns and do/don’t rules

### `ingest_reference`

Input:
- `url` or uploaded asset
- `source_name`
- `notes`
- `auto_analyze`

Output:
- created candidate reference with extraction status

### `approve_reference`

Human/admin-only operation:
- validates quality status and curated metadata

## Anti-Slop Output Contract

Agent-facing outputs should avoid vague claims such as:
- “make it modern”
- “use beautiful gradients”
- “add polish”
- “make it premium”
- “clean and minimal”

Instead, every recommendation should include at least one concrete artifact:
- exact token values or ranges
- layout measurements or proportional rules
- font sizes/weights/line-height guidance
- color roles and contrast targets
- motion duration/easing constraints
- component state definitions
- a reference example with rationale
- explicit anti-patterns

Example output fragment:

```json
{
  "direction": "precision editorial SaaS",
  "spacing": {
    "section_gap": "96-128px desktop",
    "card_padding": "24-32px",
    "grid": "12-column, 72-80px max content column for prose"
  },
  "typography": {
    "display": "48-64px, -0.03em tracking, line-height 0.95-1.05",
    "body": "16-18px, line-height 1.55-1.7"
  },
  "donts": [
    "Do not use generic purple-blue AI gradients",
    "Do not center every section",
    "Do not use more than one display typeface"
  ]
}
```

## Ingestion Workflow

1. Add URL or asset.
2. Fetch metadata and capture screenshot if allowed.
3. Generate draft tags and extracted attributes.
4. Extract dominant/representative colors.
5. Identify likely layout and component patterns.
6. Draft `why_it_works` analysis.
7. Human reviews quality score, edits metadata, approves or rejects.
8. Approved references become available to trusted MCP search.

## Deployment on Trader Server

Initial Docker Compose services:
- `open-design-api`
- `open-design-mcp`
- `postgres`
- optional `admin-ui`

Operational requirements:
- isolated network namespace where practical
- no access to trading secrets or order execution services
- separate volumes for database and assets
- backup job for Postgres and asset metadata
- basic auth or private-network-only exposure
- structured logs without secrets or asset dumps

## MVP Milestones

### Milestone 1 — Foundation

- Repository scaffold
- TypeScript API/MCP architecture
- Postgres schema
- Docker Compose local/dev deployment
- Initial taxonomy and quality rubric

### Milestone 2 — Curated Dataset

- Manual import flow
- 50 approved high-quality references
- initial palettes, typography sets, and patterns
- quality scoring workflow

### Milestone 3 — MCP Value

- `search_references`
- `get_design_brief`
- `recommend_palette`
- `recommend_motion`
- structured anti-slop output contract

### Milestone 4 — Critique

- text/screenshot-based critique workflow
- category scoring
- improvement instructions linked to references

### Milestone 5 — Internal Admin UI

- review queue
- tagging/editing
- screenshot/browser preview
- approval workflow

## Initial Seed Strategy

Start with 50 references across:
- 10 SaaS landing pages
- 8 dashboards/product interfaces
- 7 pricing pages
- 5 portfolios/editorial sites
- 5 mobile flows
- 5 motion/transition examples
- 5 typography/color systems
- 5 experimental high-taste references

No category should be dominated by generic templates.

## Open Questions

1. Should the first version support screenshot upload immediately, or URL-only ingestion?
2. Should semantic/vector search be included in MVP or deferred until enough curated data exists?
3. Should admin UI be part of the first implementation or should curation begin through SQL/API/scripts?
4. Should critique be text-only initially, or image-aware from day one?
5. Should the service expose a public-facing read-only gallery later?

## Recommended First Implementation Decision

Build a narrow but high-quality vertical slice:

- TypeScript MCP server
- Postgres schema
- manual ingestion endpoint
- 20 seed references
- `search_references` + `get_design_brief`
- Docker Compose deployment

This proves the core value before investing in automation, vector search, or a full admin interface.
