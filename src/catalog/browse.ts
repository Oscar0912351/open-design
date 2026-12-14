import { z } from "zod";
import {
  exploreInputSchema,
  type CatalogElementRecord,
  type CatalogRepository,
  type ExploreCatalogResult,
  type ExploreItemSummary,
  type ExploreMode,
  type FieldError,
  type Theme,
  type Viewport,
  THEMES,
} from "./contract.js";

const DEFAULT_LIMIT = 6;

const cursorPayloadSchema = z.object({
  v: z.literal(1),
  catalogVersion: z.string().min(1),
  mode: z.enum(["index", "elements"]),
  kind: z.string().nullable(),
  viewport: z.enum(["desktop", "mobile", "unknown"]).nullable(),
  query: z.string().nullable(),
  code: z.boolean().default(false),
  theme: z.enum(THEMES).nullable().default(null),
  like: z.string().nullable().default(null),
  afterKey: z.tuple([z.number().int(), z.string(), z.string()]),
});

type CursorPayload = z.infer<typeof cursorPayloadSchema>;
type SortKey = [number, string, string];

function normalizeText(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function compareSortKeys(a: SortKey, b: SortKey): number {
  if (a[0] !== b[0]) return a[0] - b[0];
  const titleCmp = a[1].localeCompare(b[1], "en");
  if (titleCmp !== 0) return titleCmp;
  return a[2].localeCompare(b[2], "en");
}

function encodeCursor(payload: CursorPayload): string {
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
}

function decodeCursor(raw: string): CursorPayload | null {
  try {
    const json = Buffer.from(raw, "base64url").toString("utf8");
    const parsed: unknown = JSON.parse(json);
    const result = cursorPayloadSchema.safeParse(parsed);
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

const STOPWORDS = new Set([
  "a", "an", "the", "and", "or", "with", "for", "of", "in", "on", "to", "that", "like",
  "style", "styled", "design", "designs", "ui", "some", "very",
]);

// Agents describe what they want in their own words; map common phrasings onto catalog traits.
const SYNONYMS: Record<string, string[]> = {
  elegant: ["luxury"], premium: ["luxury"], luxurious: ["luxury"], exclusive: ["luxury"], upscale: ["luxury"],
  clean: ["minimal"], minimalist: ["minimal"], minimalistic: ["minimal"], simple: ["minimal"],
  magazine: ["editorial"], frosted: ["glassmorphism"], glass: ["glassmorphism"], glow: ["neon-glow"],
  "3d": ["3d-render"], render: ["3d-render"], noise: ["grain-texture"], grain: ["grain-texture"], grainy: ["grain-texture"],
  saas: ["productivity", "developer-tool", "ai-product"], portfolio: ["agency"], studio: ["agency"],
  shop: ["ecommerce"], store: ["ecommerce"], commerce: ["ecommerce"], fashion: ["ecommerce"],
  finance: ["fintech"], bank: ["fintech"], banking: ["fintech"], payment: ["fintech"], payments: ["fintech"],
  web3: ["crypto"], blockchain: ["crypto"], ai: ["ai-product"], dev: ["developer-tool"], developer: ["developer-tool"],
  devtools: ["developer-tool"], chart: ["data-viz"], graph: ["data-viz"], analytics: ["data-viz"],
  dashboard: ["data-viz", "interface"], landing: ["website", "landing-page"], typography: ["type"], font: ["type"],
  serif: ["serif-type"], mono: ["mono-type"], monospace: ["mono-type"], animation: ["motion"], animated: ["motion"],
  moving: ["motion"], interior: ["architecture"], bento: ["bento-grid"], scifi: ["futuristic"], "sci-fi": ["futuristic"],
  techy: ["futuristic"], vintage: ["retro"], y2k: ["retro"], fun: ["playful"], colorful: ["playful"], colourful: ["playful"],
  moody: ["cinematic"], atmospheric: ["cinematic"], photo: ["photography"], photos: ["photography"],
  illustrated: ["illustration"], doodle: ["hand-drawn"],
};

function singular(token: string): string {
  return token.length > 3 && token.endsWith("s") && !token.endsWith("ss") ? token.slice(0, -1) : token;
}

function wordsOf(text: string): string[] {
  const words = new Set<string>();
  for (const raw of text.toLowerCase().split(/[^a-z0-9-]+/)) {
    if (!raw) continue;
    words.add(raw);
    words.add(singular(raw));
    if (raw.includes("-")) for (const part of raw.split("-")) if (part) words.add(singular(part));
  }
  return [...words];
}

function matchesToken(words: string[], token: string): boolean {
  const alternates = [token, singular(token), ...(SYNONYMS[token] ?? [])];
  return alternates.some((alt) =>
    words.some((word) => word === alt || (alt.length >= 4 && word.startsWith(alt))),
  );
}

// Words that describe the request rather than the look; dropped from design briefs.
const BRIEF_STOPWORDS = new Set([
  ...STOPWORDS, "website", "site", "page", "pages", "landing", "build", "make", "create", "modern",
  "company", "firm", "business", "brand", "feel", "feels", "should", "want", "need", "needs", "it",
  "its", "be", "is", "are", "our", "my", "we", "new", "i", "this", "something", "different", "look",
  "looks", "app", "people", "use", "good", "great", "nice", "cool",
]);

const wordsCache = new WeakMap<CatalogElementRecord, string[]>();

function recordWords(record: CatalogElementRecord): string[] {
  const cached = wordsCache.get(record);
  if (cached) return cached;
  const words = wordsOf(
    [
      record.title, record.kind, ...record.tags, ...(record.design?.traits ?? []), record.observation,
      record.alt, record.design?.summary, record.source.title, record.source.owner,
    ].join(" "),
  );
  wordsCache.set(record, words);
  return words;
}

/** Meaningful, de-duplicated words of a free-text design brief (at most 12). */
export function briefTerms(brief: string): string[] {
  const terms = brief.toLowerCase().split(/[^a-z0-9-]+/).filter((t) => t.length > 1 && !BRIEF_STOPWORDS.has(t));
  return [...new Set(terms)].slice(0, 12);
}

/** Brief terms a record matches in its title, tags, traits or notes, synonyms included. */
export function matchedTerms(record: CatalogElementRecord, terms: string[]): string[] {
  const words = recordWords(record);
  return terms.filter((term) => matchesToken(words, term));
}

/** Lower is better: 0 exact, 1 phrase in title/tags/traits, 2 phrase elsewhere or every term, +1 per missing term. */
// Only the last query per record is kept, so the cache stays bounded by the catalog size.
const rankCache = new WeakMap<CatalogElementRecord, { query: string; rank: number | null }>();

function computeSearchRank(record: CatalogElementRecord, normalizedQuery: string): number | null {
  const last = rankCache.get(record);
  if (last && last.query === normalizedQuery) return last.rank;
  const rank = computeSearchRankUncached(record, normalizedQuery);
  rankCache.set(record, { query: normalizedQuery, rank });
  return rank;
}

function computeSearchRankUncached(record: CatalogElementRecord, normalizedQuery: string): number | null {
  const normTitle = normalizeText(record.title);
  const normKind = normalizeText(record.kind);
  if (normTitle === normalizedQuery || normKind === normalizedQuery) return 0;

  const labels = [...record.tags, ...(record.design?.traits ?? [])].map(normalizeText);
  if (normTitle.includes(normalizedQuery) || labels.some((tag) => tag.includes(normalizedQuery))) return 1;

  const prose = normalizeText(
    [record.observation, record.alt, record.design?.summary, record.source.title, record.source.owner].join(" "),
  );
  if (prose.includes(normalizedQuery)) return 2;

  const allTokens = normalizedQuery.split(/[\s,/]+/).filter(Boolean);
  const meaningful = allTokens.filter((token) => !STOPWORDS.has(token));
  const tokens = meaningful.length > 0 ? meaningful : allTokens;
  const words = recordWords(record);
  const missing = tokens.filter((token) => !matchesToken(words, token)).length;
  if (missing > Math.floor(tokens.length / 2)) return null;
  return 2 + missing;
}

/** Packs relevance and curation into the cursor's numeric slot: relevance first, then best quality. */
function orderValue(rank: number, record: CatalogElementRecord): number {
  return rank * 1000 + (100 - (record.quality ?? 50));
}

function toFieldErrors(error: z.ZodError): FieldError[] {
  return error.issues.map((issue) => ({
    field: issue.path.length > 0 ? issue.path.join(".") : "input",
    message: issue.message,
  }));
}

function resolveMode(input: {
  mode?: ExploreMode | undefined;
  kind?: string | undefined;
  viewport?: Viewport | undefined;
  query?: string | undefined;
  code?: boolean | undefined;
  theme?: Theme | undefined;
  like?: string | undefined;
}): ExploreMode {
  if (input.mode) return input.mode;
  if (input.kind || input.viewport || input.query || input.code || input.theme || input.like) return "elements";
  return "index";
}

export function toSummary(
  record: CatalogElementRecord,
  number: number,
  kindCount?: number,
): ExploreItemSummary {
  return {
    number,
    id: record.id,
    revision: record.revision,
    kind: record.kind,
    title: record.title,
    viewport: record.viewport,
    width: record.width,
    height: record.height,
    alt: record.alt,
    usage: record.usage,
    ...(record.motionFrames ? { motionFrames: record.motionFrames } : {}),
    ...(record.code ? { code: { license: record.code.license, files: record.code.files?.length ?? 0 } } : {}),
    ...(record.quality !== undefined ? { quality: record.quality } : {}),
    ...(record.design ? { design: record.design } : {}),
    ...(kindCount !== undefined ? { kindCount } : {}),
  };
}

export function browseCatalog(
  repository: CatalogRepository,
  rawInput: unknown,
): ExploreCatalogResult {
  const parsed = exploreInputSchema.safeParse(rawInput ?? {});
  if (!parsed.success) {
    return {
      status: "invalid_input",
      mode: "index",
      catalogVersion: repository.catalogVersion,
      total: 0,
      items: [],
      records: [],
      nextCursor: null,
      imageStatus: "none",
      errors: toFieldErrors(parsed.error),
      message: "Invalid explore_elements parameters.",
    };
  }

  const input = parsed.data;
  const mode = resolveMode(input);
  const limit = input.limit ?? DEFAULT_LIMIT;
  const includeImages = input.images ?? true;
  const normKind = input.kind ? normalizeText(input.kind) : null;
  const normViewport = input.viewport ?? null;
  const normQuery = input.query ? normalizeText(input.query) : null;
  const onlyCode = input.code ?? false;
  const theme = input.theme ?? null;
  const like = input.like ?? null;

  if (mode === "index" && (normKind || normViewport || normQuery || onlyCode || theme || like)) {
    return {
      status: "invalid_input",
      mode,
      catalogVersion: repository.catalogVersion,
      total: 0,
      items: [],
      records: [],
      nextCursor: null,
      imageStatus: "none",
      errors: [
        {
          field: "mode",
          message: "mode 'index' cannot be combined with kind, viewport, query, code, theme or like filters; use mode 'elements' or omit mode.",
        },
      ],
      message: "Invalid filter combination for index mode.",
    };
  }

  let afterKey: SortKey | null = null;
  if (input.cursor) {
    const decoded = decodeCursor(input.cursor);
    if (!decoded) {
      return {
        status: "invalid_input",
        mode,
        catalogVersion: repository.catalogVersion,
        total: 0,
        items: [],
        records: [],
        nextCursor: null,
        imageStatus: "none",
        errors: [{ field: "cursor", message: "cursor is malformed" }],
        message: "Malformed cursor.",
      };
    }
    if (decoded.catalogVersion !== repository.catalogVersion) {
      return {
        status: "catalog_changed",
        mode,
        catalogVersion: repository.catalogVersion,
        total: 0,
        items: [],
        records: [],
        nextCursor: null,
        imageStatus: "none",
        message: "Catalog changed since this cursor was created; restart browsing from page 1.",
      };
    }
    if (
      decoded.mode !== mode ||
      decoded.kind !== normKind ||
      decoded.viewport !== normViewport ||
      decoded.query !== normQuery ||
      decoded.code !== onlyCode ||
      decoded.theme !== theme ||
      decoded.like !== like
    ) {
      return {
        status: "invalid_input",
        mode,
        catalogVersion: repository.catalogVersion,
        total: 0,
        items: [],
        records: [],
        nextCursor: null,
        imageStatus: "none",
        errors: [
          {
            field: "cursor",
            message: "cursor does not match the current mode or filters",
          },
        ],
        message: "Cursor filter mismatch.",
      };
    }
    afterKey = decoded.afterKey;
  }

  const allAllowed = repository.listAllowedElements();
  const target = like ? repository.getAllowedElementById(like) : undefined;
  if (like && !target) {
    return {
      status: "invalid_input",
      mode,
      catalogVersion: repository.catalogVersion,
      total: 0,
      items: [],
      records: [],
      nextCursor: null,
      imageStatus: "none",
      errors: [{ field: "like", message: `unknown or unavailable id '${like}'` }],
      message: "Unknown like id.",
    };
  }
  const likeOrder = new Map((target?.similar ?? []).map((id, i) => [id, i]));

  interface RankedEntry {
    record: CatalogElementRecord;
    sortKey: SortKey;
    kindCount?: number;
  }

  let ordered: RankedEntry[];

  if (mode === "index") {
    const grouped = new Map<string, CatalogElementRecord[]>();
    for (const rec of allAllowed) {
      const bucket = grouped.get(rec.kind);
      if (bucket) bucket.push(rec);
      else grouped.set(rec.kind, [rec]);
    }

    ordered = Array.from(grouped.entries())
      .map(([kind, bucket]) => {
        bucket.sort((a, b) =>
          compareSortKeys(
            [orderValue(0, a), normalizeText(a.title), a.id],
            [orderValue(0, b), normalizeText(b.title), b.id],
          ),
        );
        const rep = bucket[0];
        if (!rep) {
          throw new Error(`Empty kind bucket for ${kind}`);
        }
        return {
          record: rep,
          sortKey: [kind === "website" ? -2 : kind === "interface" ? -1 : 0, kind, rep.id] as SortKey,
          kindCount: bucket.length,
        };
      })
      .sort((a, b) => compareSortKeys(a.sortKey, b.sortKey));
  } else {
    const candidates: RankedEntry[] = [];
    for (const rec of allAllowed) {
      if (normKind && rec.kind !== normKind) continue;
      if (normViewport && rec.viewport !== normViewport) continue;
      if (onlyCode && !rec.code) continue;
      if (theme && rec.design?.theme !== theme) continue;
      const similarity = like ? likeOrder.get(rec.id) : 0;
      if (similarity === undefined) continue;

      const rank = normQuery ? computeSearchRank(rec, normQuery) : 0;
      if (rank === null) continue;
      candidates.push({
        record: rec,
        sortKey: [
          like ? similarity * 100_000 + orderValue(rank, rec) : orderValue(rank, rec),
          normalizeText(rec.title),
          rec.id,
        ],
      });
    }
    candidates.sort((a, b) => compareSortKeys(a.sortKey, b.sortKey));
    ordered = candidates;
  }

  const total = ordered.length;
  const remaining = afterKey
    ? ordered.filter((entry) => compareSortKeys(entry.sortKey, afterKey) > 0)
    : ordered;

  const pageEntries = remaining.slice(0, limit);
  const hasMore = remaining.length > limit;
  const lastEntry = pageEntries[pageEntries.length - 1];

  const nextCursor =
    hasMore && lastEntry
      ? encodeCursor({
          v: 1,
          catalogVersion: repository.catalogVersion,
          mode,
          kind: normKind,
          viewport: normViewport,
          query: normQuery,
          code: onlyCode,
          theme,
          like,
          afterKey: lastEntry.sortKey,
        })
      : null;

  if (pageEntries.length === 0) {
    return {
      status: "empty",
      mode,
      catalogVersion: repository.catalogVersion,
      total,
      items: [],
      records: [],
      nextCursor: null,
      imageStatus: "none",
      message:
        total === 0
          ? "No allowed elements matched the requested filters."
          : "Reached end of collection.",
    };
  }

  return {
    status: "ok",
    mode,
    catalogVersion: repository.catalogVersion,
    total,
    items: pageEntries.map((entry, idx) => toSummary(entry.record, idx + 1, entry.kindCount)),
    records: pageEntries.map((entry) => entry.record),
    nextCursor,
    imageStatus: includeImages ? "included" : "omitted_by_request",
  };
}
