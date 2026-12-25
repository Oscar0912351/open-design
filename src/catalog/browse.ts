import { inSelection, orderValue, rankRecords, compareSortKeys, type SortKey } from "./search.js";
export { briefTerms, matchedTerms } from "./search.js";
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
  SELECTIONS,
  THEMES,
} from "./contract.js";

const DEFAULT_LIMIT = 6;
const MAX_ORDERINGS_PER_REPOSITORY = 8;

type RankedEntry = { record: CatalogElementRecord; sortKey: SortKey; kindCount?: number };
const orderings = new WeakMap<CatalogRepository, {
  version: string;
  results: Map<string, RankedEntry[]>;
}>();

function cachedOrdering(repository: CatalogRepository, key: string, build: () => RankedEntry[]): RankedEntry[] {
  let cache = orderings.get(repository);
  if (!cache || cache.version !== repository.catalogVersion) {
    cache = { version: repository.catalogVersion, results: new Map() };
    orderings.set(repository, cache);
  }
  const hit = cache.results.get(key);
  if (hit) {
    cache.results.delete(key);
    cache.results.set(key, hit);
    return hit;
  }
  const result = build();
  cache.results.set(key, result);
  if (cache.results.size > MAX_ORDERINGS_PER_REPOSITORY) {
    const oldest = cache.results.keys().next().value;
    if (oldest !== undefined) cache.results.delete(oldest);
  }
  return result;
}

function firstAfter(ordered: RankedEntry[], afterKey: SortKey | null): number {
  if (!afterKey) return 0;
  let low = 0;
  let high = ordered.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    const entry = ordered[mid];
    if (entry && compareSortKeys(entry.sortKey, afterKey) <= 0) low = mid + 1;
    else high = mid;
  }
  return low;
}

const cursorPayloadSchema = z.object({
  v: z.literal(1),
  catalogVersion: z.string().min(1),
  mode: z.enum(["index", "elements"]),
  kind: z.string().nullable(),
  viewport: z.enum(["desktop", "mobile", "unknown"]).nullable(),
  query: z.string().nullable(),
  code: z.boolean().default(false),
  theme: z.enum(THEMES).nullable().default(null),
  selection: z.enum(SELECTIONS).default("library"),
  like: z.string().nullable().default(null),
  afterKey: z.tuple([z.number().int(), z.string(), z.string()]),
});

type CursorPayload = z.infer<typeof cursorPayloadSchema>;

function normalizeText(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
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
    ...(record.selection ? { selection: record.selection } : {}),
    ...(record.observation ? { observation: record.observation } : {}),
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
  const selection = input.selection ?? "library";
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
      decoded.selection !== selection ||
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

  const orderingKey = JSON.stringify([mode, selection, normKind, normViewport, normQuery, onlyCode, theme, like]);
  // The catalog stays fixed for its version; only the cursor and response size vary by page.
  const ordered = cachedOrdering(repository, orderingKey, () => {
    const allAllowed = repository.listAllowedElements().filter((item) => inSelection(item, selection));
    const target = like ? repository.getAllowedElementById(like) : undefined;
    if (like && !target) return [];
    const likeOrder = new Map((target?.similar ?? []).map((id, i) => [id, i]));

    if (mode === "index") {
      const grouped = new Map<string, CatalogElementRecord[]>();
      for (const rec of allAllowed) {
        const bucket = grouped.get(rec.kind);
        if (bucket) bucket.push(rec);
        else grouped.set(rec.kind, [rec]);
      }
      return Array.from(grouped.entries())
        .map(([kind, bucket]) => {
          bucket.sort((a, b) =>
            compareSortKeys(
              [orderValue(0, a), normalizeText(a.title), a.id],
              [orderValue(0, b), normalizeText(b.title), b.id],
            ),
          );
          const rep = bucket[0];
          if (!rep) throw new Error(`Empty kind bucket for ${kind}`);
          return {
            record: rep,
            sortKey: [kind === "website" ? -2 : kind === "interface" ? -1 : 0, kind, rep.id] as SortKey,
            kindCount: bucket.length,
          };
        })
        .sort((a, b) => compareSortKeys(a.sortKey, b.sortKey));
    }
    const candidates = allAllowed.filter((rec) =>
      (!normKind || rec.kind === normKind) && (!normViewport || rec.viewport === normViewport) &&
      (!onlyCode || rec.code) && (!theme || rec.design?.theme === theme),
    );
    return rankRecords(candidates, normQuery, like ? likeOrder : undefined);
  });

  if (like && !repository.getAllowedElementById(like)) {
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

  const total = ordered.length;
  const start = firstAfter(ordered, afterKey);
  const remaining = ordered.slice(start, start + limit + 1);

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
          selection,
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
