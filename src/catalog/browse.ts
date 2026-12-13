import { z } from "zod";
import {
  exploreInputSchema,
  type CatalogElementRecord,
  type CatalogRepository,
  type ExploreCatalogResult,
  type ExploreItemSummary,
  type ExploreMode,
  type FieldError,
  type Viewport,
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

function computeSearchRank(record: CatalogElementRecord, normalizedQuery: string): number | null {
  const normTitle = normalizeText(record.title);
  const normKind = normalizeText(record.kind);
  if (normTitle === normalizedQuery || normKind === normalizedQuery) {
    return 0;
  }

  const normalizedTags = record.tags.map(normalizeText);
  if (normalizedTags.some((tag) => tag === normalizedQuery || tag.includes(normalizedQuery))) {
    return 1;
  }

  const observation = normalizeText([record.observation, record.alt, record.source.title].join(" "));
  if (
    normTitle.includes(normalizedQuery) ||
    normKind.includes(normalizedQuery) ||
    observation.includes(normalizedQuery)
  ) {
    return 2;
  }

  // Multi-token AND match across title, kind, tags, observation
  const tokens = normalizedQuery.split(" ").filter(Boolean);
  if (tokens.length > 1) {
    const haystack = [normTitle, normKind, ...normalizedTags, observation].join(" ");
    if (tokens.every((token) => haystack.includes(token))) {
      return 2;
    }
  }

  return null;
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
}): ExploreMode {
  if (input.mode) return input.mode;
  if (input.kind || input.viewport || input.query || input.code) return "elements";
  return "index";
}

function toSummary(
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

  if (mode === "index" && (normKind || normViewport || normQuery || onlyCode)) {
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
          message: "mode 'index' cannot be combined with kind, viewport, query, or code filters; use mode 'elements' or omit mode.",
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
      decoded.code !== onlyCode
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
          compareSortKeys([0, normalizeText(a.title), a.id], [0, normalizeText(b.title), b.id]),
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

      if (normQuery) {
        const rank = computeSearchRank(rec, normQuery);
        if (rank === null) continue;
        candidates.push({
          record: rec,
          sortKey: [rank, normalizeText(rec.title), rec.id],
        });
      } else {
        candidates.push({
          record: rec,
          sortKey: [0, normalizeText(rec.title), rec.id],
        });
      }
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
