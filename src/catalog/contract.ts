import { z } from "zod";

export const VIEWPORTS = ["desktop", "mobile", "unknown"] as const;
export type Viewport = (typeof VIEWPORTS)[number];

export const USAGE_KINDS = ["inspiration", "reusable"] as const;
export type UsageKind = (typeof USAGE_KINDS)[number];

export const SOURCE_RIGHTS = ["owned", "licensed", "reference", "internal-only", "unknown"] as const;
export type SourceRights = (typeof SOURCE_RIGHTS)[number];

export const INSPECT_VIEWS = ["crop", "context", "motion", "code"] as const;
export type InspectView = (typeof INSPECT_VIEWS)[number];

export const EXPLORE_MODES = ["index", "elements"] as const;
export type ExploreMode = (typeof EXPLORE_MODES)[number];

export const pixelRectSchema = z.object({
  x: z.number().int().min(0),
  y: z.number().int().min(0),
  width: z.number().int().min(1),
  height: z.number().int().min(1),
});
export type PixelRect = z.infer<typeof pixelRectSchema>;

export const sourceSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  origin: z.string().min(1),
  owner: z.string().min(1),
  rights: z.enum(SOURCE_RIGHTS),
  allowModelTransfer: z.boolean(),
  reviewedAt: z.string().min(1),
});
export type CatalogSource = z.infer<typeof sourceSchema>;

export const codeFileSchema = z.object({
  path: z.string().min(1),
  bytes: z.number().int().min(1),
});

/**
 * Published source for a reference. `path` points at a bundled JSON file and is
 * only set when the licence allows redistribution; otherwise agents follow
 * `install` or `sourceUrl` to the maker's own registry.
 */
export const codeSchema = z.object({
  license: z.string().min(1),
  licenseUrl: z.string().min(1),
  repository: z.string().min(1).optional(),
  install: z.string().min(1).optional(),
  sourceUrl: z.string().min(1).optional(),
  stack: z.string().min(1).optional(),
  dependencies: z.array(z.string().min(1)).optional(),
  path: z.string().min(1).optional(),
  files: z.array(codeFileSchema).min(1).optional(),
});
export type CatalogCode = z.infer<typeof codeSchema>;

export const THEMES = ["dark", "light", "mixed"] as const;
export type Theme = (typeof THEMES)[number];

/**
 * Automatically derived design notes: theme and palette are measured from the
 * pixels, traits come from zero-shot image classification, so treat them as hints.
 */
export const designSchema = z.object({
  summary: z.string().min(1),
  theme: z.enum(THEMES),
  palette: z.array(z.string().regex(/^#[0-9A-F]{6}$/)).max(8),
  traits: z.array(z.string().min(1).regex(/^[a-z0-9][a-z0-9-]*$/)),
});
export type CatalogDesign = z.infer<typeof designSchema>;

export const SELECTIONS = ["library", "featured", "experimental", "alternate", "all"] as const;
export type Selection = (typeof SELECTIONS)[number];
const editorialSchema = z.enum(["featured", "experimental", "alternate", "review", "recapture"]);
export type EditorialStatus = z.infer<typeof editorialSchema>;

export const catalogElementRecordSchema = z.object({
  id: z.string().min(1).regex(/^[a-z0-9][a-z0-9-]*$/),
  selection: editorialSchema.optional(),
  revision: z.number().int().min(1),
  kind: z.string().min(1).regex(/^[a-z0-9][a-z0-9-]*$/),
  title: z.string().min(1),
  viewport: z.enum(VIEWPORTS),
  width: z.number().int().min(1),
  height: z.number().int().min(1),
  alt: z.string().min(1),
  tags: z.array(z.string().min(1)),
  observation: z.string().min(1).optional(),
  observedAt: z.string().min(1).optional(),
  usage: z.enum(USAGE_KINDS),
  componentRef: z.string().min(1).optional(),
  source: sourceSchema,
  cropPath: z.string().min(1),
  pageId: z.string().min(1).optional(),
  contextPath: z.string().min(1).optional(),
  contextRect: pixelRectSchema.optional(),
  motionPath: z.string().min(1).optional(),
  motionFrames: z.number().int().min(2).optional(),
  code: codeSchema.optional(),
  /** Curation rank from 1 to 100 within pages or components; higher is browsed first. */
  quality: z.number().int().min(1).max(100).optional(),
  design: designSchema.optional(),
  /** Visually closest references from other sources, closest first. */
  similar: z.array(z.string().min(1)).max(12).optional(),
});
export type CatalogElementRecord = z.infer<typeof catalogElementRecordSchema>;

export const manifestSchema = z.object({
  catalogVersion: z.string().min(1),
  generatedAt: z.string().min(1),
  items: z.array(catalogElementRecordSchema),
});
export type CatalogManifest = z.infer<typeof manifestSchema>;

export const exploreInputSchema = z
  .object({
    mode: z.enum(EXPLORE_MODES).optional(),
    kind: z
      .string()
      .trim()
      .min(1, "kind must not be empty")
      .max(64, "kind must be at most 64 characters")
      .regex(/^[a-z0-9][a-z0-9-]*$/, "kind must be a lowercase slug")
      .optional(),
    viewport: z.enum(VIEWPORTS).optional(),
    query: z
      .string()
      .trim()
      .min(1, "query must not be empty when provided")
      .max(120, "query must be at most 120 characters")
      .optional(),
    code: z.boolean().optional(),
    theme: z.enum(THEMES).optional(),
    selection: z.enum(SELECTIONS).optional(),
    like: z.string().trim().min(1).max(200).optional(),
    cursor: z.string().min(1).optional(),
    limit: z
      .number()
      .int("limit must be an integer")
      .min(1, "limit must be between 1 and 6")
      .max(6, "limit must be between 1 and 6")
      .optional(),
    images: z.boolean().optional(),
  })
  .strict();

export type ExploreInput = z.infer<typeof exploreInputSchema>;

export const inspectInputSchema = z
  .object({
    ids: z
      .array(z.string().trim().min(1, "each id must be non-empty"))
      .min(1, "provide between 1 and 3 ids")
      .max(3, "provide between 1 and 3 ids")
      .refine((ids) => new Set(ids).size === ids.length, "ids must be unique"),
    view: z.enum(INSPECT_VIEWS),
    slice: z.number().int().positive().optional(),
    file: z.string().trim().min(1).max(300).optional(),
    images: z.boolean().optional(),
  })
  .strict();

export type InspectInput = z.infer<typeof inspectInputSchema>;

export interface FieldError {
  field: string;
  message: string;
}

export interface ExploreItemSummary {
  number: number;
  id: string;
  revision: number;
  kind: string;
  title: string;
  viewport: Viewport;
  width: number;
  height: number;
  alt: string;
  usage: UsageKind;
  motionFrames?: number;
  code?: { license: string; files: number };
  selection?: EditorialStatus;
  quality?: number;
  design?: CatalogDesign;
  observation?: string;
  kindCount?: number;
}

export type ImageDeliveryStatus =
  | "included"
  | "omitted_by_request"
  | "none"
  | "request_fewer";

export const directionsInputSchema = z
  .object({
    viewport: z.enum(VIEWPORTS).optional(),
    brief: z
      .string()
      .trim()
      .min(3, "brief must be at least 3 characters")
      .max(500, "brief must be at most 500 characters"),
    kind: z
      .string()
      .trim()
      .min(1, "kind must not be empty")
      .max(64, "kind must be at most 64 characters")
      .regex(/^[a-z0-9][a-z0-9-]*$/, "kind must be a lowercase slug")
      .optional(),
    theme: z.enum(THEMES).optional(),
    selection: z.enum(SELECTIONS).optional(),
    images: z.boolean().optional(),
  })
  .strict();

export type DirectionsInput = z.infer<typeof directionsInputSchema>;

export interface DesignDirection {
  letter: string;
  name: string;
  theme: Theme;
  /** Traits shared by at least half of the references in this direction. */
  traits: string[];
  /** Measured palette of the seed reference. */
  palette: string[];
  /** Brief terms the seed reference matched. */
  matched: string[];
  missing: string[];
  /** Seed first, then its closest visual neighbours. */
  references: ExploreItemSummary[];
}

export interface DirectionsResult {
  status: "ok" | "empty" | "invalid_input";
  catalogVersion: string;
  brief: string;
  kind: string;
  terms: string[];
  /** True when every seed covers at least half the meaningful terms beyond the requested kind. */
  briefMatched: boolean;
  directions: DesignDirection[];
  /** A verified search in a different category when the requested kind has no matching pattern. */
  relatedSearch?: { input: ExploreInput; total: number };
  /** Records parallel to directions[].references, for rendering only. */
  records: CatalogElementRecord[][];
  errors?: FieldError[];
  message?: string;
}

export interface ExploreCatalogResult {
  status: "ok" | "empty" | "catalog_changed" | "invalid_input";
  mode: ExploreMode;
  catalogVersion: string;
  total: number;
  items: ExploreItemSummary[];
  records: CatalogElementRecord[];
  nextCursor: string | null;
  imageStatus: ImageDeliveryStatus;
  errors?: FieldError[];
  message?: string;
}

export interface InspectedElementOk {
  status: "ok";
  id: string;
  revision: number;
  kind: string;
  title: string;
  viewport: Viewport;
  width: number;
  height: number;
  alt: string;
  usage: UsageKind;
  componentRef?: string;
  observation?: string;
  observedAt?: string;
  source: {
    id: string;
    title: string;
    origin: string;
    owner: string;
    rights: SourceRights;
    reviewedAt: string;
  };
  view: InspectView;
  contextAvailable: boolean;
  motionFrames?: number;
  code?: Omit<CatalogCode, "path">;
  selection?: EditorialStatus;
  quality?: number;
  design?: CatalogDesign;
  similar?: { id: string; title: string; kind: string }[];
  page?: { id: string; title: string };
  details?: { id: string; title: string; kind: string }[];
  sliceCount?: number;
  slice?: number;
  renderedWidth?: number;
  renderedHeight?: number;
}

export interface InspectedElementIssue {
  status: "unavailable" | "context_unavailable" | "motion_unavailable" | "code_unavailable";
  id: string;
  message: string;
  revision?: number;
  title?: string;
}

export type InspectedElementEntry = InspectedElementOk | InspectedElementIssue;

export interface RenderedImageAsset {
  id: string;
  mimeType: "image/png" | "image/jpeg";
  data: Buffer;
  width: number;
  height: number;
  base64Bytes: number;
}

export interface CodeFile {
  path: string;
  content: string;
}

export interface CodeDelivery {
  id: string;
  files: CodeFile[];
  /** Files left out of this response; request them one at a time with `file`. */
  omitted: { path: string; bytes: number }[];
}

export interface InspectResult {
  status: "ok" | "partial" | "unavailable" | "invalid_input" | "request_fewer";
  view: InspectView;
  catalogVersion: string;
  items: InspectedElementEntry[];
  images: RenderedImageAsset[];
  code?: CodeDelivery[];
  imageStatus: ImageDeliveryStatus;
  totalBase64Bytes: number;
  errors?: FieldError[];
  message?: string;
}

export interface CatalogRepository {
  readonly catalogVersion: string;
  listAllowedElements(): CatalogElementRecord[];
  getAllowedElementById(id: string): CatalogElementRecord | undefined;
  resolveAssetPath(relativePath: string): string;
}
