import { createHash } from "node:crypto";
import type { Readable } from "node:stream";
import {
  brotliCompress,
  constants as zlibConstants,
  createBrotliCompress,
  createGzip,
  gzip,
} from "node:zlib";
import { promisify } from "node:util";
import fastifyStatic from "@fastify/static";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type {
  CatalogElementRecord,
  CatalogRepository,
  InspectedElementOk,
} from "../catalog/contract.js";
import { inspectElements, readCodeBundle } from "../catalog/inspect.js";
import { inSelection } from "../catalog/search.js";

const brotli = promisify(brotliCompress);
const gzipAsync = promisify(gzip);

/**
 * What the grid, its filters and the search read. The full record is fetched per
 * reference when a tile opens, so the first screen does not carry design notes,
 * source links, similar ids or code metadata for the whole catalog.
 */
type SampleCard = {
  id: string;
  title: string;
  kind: string;
  viewport: InspectedElementOk["viewport"];
  width: number;
  height: number;
  alt: string;
  tags: string[];
  observation?: string;
  motionFrames?: number;
  contextAvailable?: boolean;
  selection?: InspectedElementOk["selection"];
  quality?: number;
  code?: { license: string };
  design?: Pick<NonNullable<InspectedElementOk["design"]>, "summary" | "theme" | "traits">;
  source: { id: string; title: string; owner?: string };
};

/** The full record for one reference, still rights-filtered by the repository. */
type SampleDetail = Omit<InspectedElementOk, "similar"> & {
  tags: string[];
  similar?: { id: string; title: string; kind: string }[];
};

/**
 * One serialized payload per repository and process. The sample catalog is fixed
 * for the life of the process, so repeated library loads and filtered selections
 * reuse it instead of rebuilding every record.
 */
type Payload = {
  items: SampleDetail[];
  cards: SampleCard[];
  byId: Map<string, SampleDetail>;
  json: Buffer;
  etag: string;
  compressed: Map<string, Buffer>;
};

const payloads = new WeakMap<CatalogRepository, Promise<Payload>>();

const ASSET_PATH = /[\\/]assets[\\/]/;
const DAY_SECONDS = 86_400;
const TEXT_TYPE = /^(?:text\/|application\/(?:javascript|json|xml)|image\/svg)/;
// Compressed build files, keyed by URL. Hashed names make each entry unique.
const compressedFiles = new Map<string, Buffer>();
const MAX_COMPRESSED_BYTES = 48 * 1024 * 1024;
let compressedFileBytes = 0;

function rememberCompressed(key: string, body: Buffer): Buffer {
  if (body.length <= MAX_COMPRESSED_BYTES) {
    compressedFiles.set(key, body);
    compressedFileBytes += body.length;
    while (compressedFileBytes > MAX_COMPRESSED_BYTES && compressedFiles.size > 1) {
      const oldest = compressedFiles.keys().next();
      if (oldest.done) break;
      const evicted = compressedFiles.get(oldest.value);
      compressedFiles.delete(oldest.value);
      if (evicted) compressedFileBytes -= evicted.length;
    }
  }
  return body;
}

function chosenEncoding(request: FastifyRequest): "br" | "gzip" | null {
  for (const encoding of ["br", "gzip"] as const) {
    if (acceptEncoding(request, encoding)) return encoding;
  }
  return null;
}

const BROTLI_OPTIONS = {
  params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 5 },
};

async function compressText(url: string, body: Buffer, encoding: "br" | "gzip"): Promise<Buffer> {
  const key = `${encoding}:${url}`;
  const cached = compressedFiles.get(key);
  if (cached) return cached;
  const out =
    encoding === "br"
      ? await brotli(body, BROTLI_OPTIONS)
      : await gzipAsync(body, { level: 6 });
  return rememberCompressed(key, out);
}

function toCard(item: SampleDetail): SampleCard {
  const card: SampleCard = {
    id: item.id,
    title: item.title,
    kind: item.kind,
    viewport: item.viewport,
    width: item.width,
    height: item.height,
    alt: item.alt,
    tags: item.tags,
    source: {
      id: item.source.id,
      title: item.source.title,
      ...(item.source.owner ? { owner: item.source.owner } : {}),
    },
  };
  if (item.observation !== undefined) card.observation = item.observation;
  if (item.motionFrames !== undefined) card.motionFrames = item.motionFrames;
  if (item.contextAvailable) card.contextAvailable = true;
  if (item.selection) card.selection = item.selection;
  if (item.quality !== undefined) card.quality = item.quality;
  if (item.code) card.code = { license: item.code.license };
  if (item.design) {
    card.design = {
      summary: item.design.summary,
      theme: item.design.theme,
      traits: item.design.traits,
    };
  }
  return card;
}

function publicCode(code: NonNullable<CatalogElementRecord["code"]>): Omit<NonNullable<InspectedElementOk["code"]>, "path"> {
  return Object.fromEntries(
    Object.entries(code).filter(([key]) => key !== "path"),
  ) as Omit<NonNullable<InspectedElementOk["code"]>, "path">;
}

/**
 * The detail object `inspectElements(repository, { ids: [id], view: "crop",
 * images: false })` returns for one allowed record, built straight from the
 * record. The sample list used to call `inspectElements` once per record, which
 * re-validated the input and re-scanned the catalog for every website's
 * `details` list (O(n²) over 3,805 records). Keep the exact key order: the
 * serialized cards and their etag must stay byte-for-byte identical.
 */
function sampleDetail(
  repository: CatalogRepository,
  record: CatalogElementRecord,
  childrenByPage: Map<string, CatalogElementRecord[]>,
): SampleDetail {
  const website = record.kind === "website" || record.kind === "interface";
  const page = record.pageId ? repository.getAllowedElementById(record.pageId) : undefined;
  const contextAvailable = Boolean(record.contextPath && record.contextRect);
  const similar = record.similar?.length
    ? record.similar
        .map((similarId) => repository.getAllowedElementById(similarId))
        .filter((item): item is CatalogElementRecord => item !== undefined && inSelection(item))
        .map(({ id, title, kind }) => ({ id, title, kind }))
    : undefined;
  const details = website
    ? (childrenByPage.get(record.id) ?? [])
        .filter((item) => inSelection(item) || item.selection === record.selection)
        .map(({ id, title, kind }) => ({ id, title, kind }))
    : undefined;

  const item: InspectedElementOk = {
    status: "ok",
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
    ...(record.usage === "reusable" && record.componentRef
      ? { componentRef: record.componentRef }
      : {}),
    ...(record.observation ? { observation: record.observation } : {}),
    ...(record.observedAt ? { observedAt: record.observedAt } : {}),
    source: {
      id: record.source.id,
      title: record.source.title,
      origin: record.source.origin,
      owner: record.source.owner,
      rights: record.source.rights,
      reviewedAt: record.source.reviewedAt,
    },
    view: "crop",
    contextAvailable,
    ...(record.motionFrames ? { motionFrames: record.motionFrames } : {}),
    ...(record.code ? { code: publicCode(record.code) } : {}),
    ...(record.quality !== undefined ? { quality: record.quality } : {}),
    ...(record.design ? { design: record.design } : {}),
    ...(similar ? { similar } : {}),
    ...(page ? { page: { id: page.id, title: page.title } } : {}),
    ...(website
      ? { sliceCount: Math.ceil(record.height / 1000), details: details ?? [] }
      : {}),
  };
  return { ...item, tags: record.tags };
}

/** Every allowed reference, in repository order, without the per-record inspect walk. */
export function buildSampleDetails(repository: CatalogRepository): SampleDetail[] {
  const records = repository.listAllowedElements();
  const childrenByPage = new Map<string, CatalogElementRecord[]>();
  for (const record of records) {
    if (!record.pageId) continue;
    const children = childrenByPage.get(record.pageId);
    if (children) children.push(record);
    else childrenByPage.set(record.pageId, [record]);
  }
  return records.map((record) => sampleDetail(repository, record, childrenByPage));
}

function payloadFor(repository: CatalogRepository): Promise<Payload> {
  const existing = payloads.get(repository);
  if (existing) return existing;
  const built = Promise.resolve().then(() => {
    const items = buildSampleDetails(repository);
    const cards = items.map(toCard);
    const json = Buffer.from(JSON.stringify(cards), "utf8");
    const etag = `"od-${createHash("sha256").update(json).digest("base64url").slice(0, 20)}"`;
    return {
      items,
      cards,
      byId: new Map(items.map((item) => [item.id, item])),
      json,
      etag,
      compressed: new Map<string, Buffer>(),
    };
  });
  payloads.set(repository, built);
  // A failed build must not stick to the repository.
  built.catch(() => payloads.delete(repository));
  return built;
}

function encode(payload: Payload, encoding: "br" | "gzip"): Promise<Buffer> {
  const cached = payload.compressed.get(encoding);
  if (cached) return Promise.resolve(cached);
  const done = compressJson(payload.json, encoding);
  return done.then((buffer) => {
    payload.compressed.set(encoding, buffer);
    return buffer;
  });
}

function compressJson(body: Buffer, encoding: "br" | "gzip") {
  return encoding === "br" ? brotli(body, BROTLI_OPTIONS) : gzipAsync(body);
}

function acceptEncoding(request: FastifyRequest, encoding: "br" | "gzip"): boolean {
  const header = request.headers["accept-encoding"];
  if (typeof header !== "string") return false;
  return header.split(",").some((part) => part.trim().split(";")[0]?.trim() === encoding);
}

function notModified(request: FastifyRequest, etag: string): boolean {
  const header = request.headers["if-none-match"];
  if (typeof header !== "string") return false;
  return header.split(",").some((value) => value.trim() === etag);
}

function jsonEtag(body: Buffer): string {
  return `"od-${createHash("sha256").update(body).digest("base64url").slice(0, 20)}"`;
}

async function sendSamples(
  request: FastifyRequest,
  reply: FastifyReply,
  payload: Payload,
  selected: Set<string> | undefined,
) {
  let body = payload.json;
  let etag = payload.etag;
  if (selected) {
    const cards = payload.cards.filter((item) => selected.has(item.id));
    body = Buffer.from(JSON.stringify(cards), "utf8");
    etag = jsonEtag(body);
  }
  if (notModified(request, etag)) return reply.code(304).send();
  reply.header("etag", etag).header("cache-control", "private, max-age=300");
  reply.type("application/json; charset=utf-8");
  if (body.length < 4096) return reply.send(body);
  for (const encoding of ["br", "gzip"] as const) {
    if (!acceptEncoding(request, encoding)) continue;
    const compressed = selected ? await compressJson(body, encoding) : await encode(payload, encoding);
    reply.header("content-encoding", encoding).header("vary", "accept-encoding");
    return reply.send(compressed);
  }
  return reply.send(body);
}

/**
 * Build and pre-compress the sample payload after listen, so the first visitor
 * after a restart does not pay the one-time build or compression cost. A
 * failure leaves the lazy path in place for the first request to retry.
 */
export async function warmDemoWeb(repository: CatalogRepository): Promise<void> {
  const payload = await payloadFor(repository);
  await Promise.all([encode(payload, "br"), encode(payload, "gzip")]);
}

// Never mount this on a private production catalog.
export function registerDemoWeb(
  app: FastifyInstance,
  repository: CatalogRepository,
  root: string,
) {
  if (
    !["fixtures-v1-a", "fixtures-v1-b", "curated-v2", "curated-v3", "curated-v4", "curated-v5", "curated-v6", "curated-v7", "curated-v8", "curated-v9", "curated-v10"].includes(
      repository.catalogVersion,
    )
  ) {
    throw new Error("The web demo only accepts sample catalogs.");
  }
  void app.register(async (scope) => {
    await scope.register(fastifyStatic, {
      root,
      // Hashed build assets never change; everything else revalidates.
      cacheControl: false,
      setHeaders: (res, filePath) => {
        if (ASSET_PATH.test(filePath)) {
          res.header("cache-control", "public, max-age=31536000, immutable");
          return;
        }
        if (res.getHeader("cache-control")) return;
        res.header("cache-control", "public, max-age=0, must-revalidate");
      },
    });

    // Compress the built JavaScript and CSS once; browsers get about a third
    // of the bytes. Images and other media are already compressed.
    scope.addHook("onSend", async (request, reply, payload) => {
      if (request.method === "HEAD" || reply.statusCode !== 200) return payload;
      if (reply.getHeader("content-encoding")) return payload;
      if (!TEXT_TYPE.test(String(reply.getHeader("content-type") ?? ""))) return payload;

      const body = Buffer.isBuffer(payload)
        ? payload
        : typeof payload === "string"
          ? Buffer.from(payload, "utf8")
          : undefined;
      if (body) {
        if (body.length < 1024) return payload;
        const encoding = chosenEncoding(request);
        if (!encoding) return payload;
        reply.header("content-encoding", encoding).header("vary", "accept-encoding");
        return compressText(request.url, body, encoding);
      }

      // Static text files arrive as a stream. Buffer them once so the cached
      // compressed copy is reused; streaming would re-encode every request.
      if (typeof (payload as { pipe?: unknown } | null)?.pipe !== "function") return payload;
      const encoding = chosenEncoding(request);
      if (!encoding) return payload;
      reply.header("content-encoding", encoding).header("vary", "accept-encoding");
      const contentLength = Number(reply.getHeader("content-length"));
      const file = payload as Readable;
      if (Number.isFinite(contentLength) && contentLength > 16 * 1024 * 1024) {
        reply.removeHeader("content-length");
        return encoding === "br" ? file.pipe(createBrotliCompress(BROTLI_OPTIONS)) : file.pipe(createGzip());
      }
      const chunks: Buffer[] = [];
      for await (const chunk of file as AsyncIterable<Buffer | string>) {
        chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
      }
      reply.removeHeader("content-length");
      return compressText(request.url, Buffer.concat(chunks), encoding);
    });

    scope.get<{ Querystring: { ids?: string } }>(
      "/api/samples",
      async (request, reply) => {
        const { ids } = request.query;
        if (
          ids !== undefined &&
          (typeof ids !== "string" ||
            ids.length > 1500 ||
            ids.split(",").length > 12)
        ) {
          return reply.code(400).send({ error: "invalid_selection" });
        }
        const payload = await payloadFor(repository);
        const selected = ids === undefined ? undefined : new Set(ids.split(","));
        return sendSamples(request, reply, payload, selected);
      },
    );
    // The full record for one reference: design notes, palette, source, code
    // metadata and similar references. Only ids that passed rights filtering
    // exist in the payload, and the repository is asked again as a guard.
    scope.get<{ Params: { id: string } }>(
      "/api/samples/:id",
      async (request, reply) => {
        const { id } = request.params;
        const payload = await payloadFor(repository);
        const item = payload.byId.get(id);
        if (!item || !repository.getAllowedElementById(id)) {
          return reply.code(404).send({ error: "unavailable" });
        }
        const body = Buffer.from(JSON.stringify(item), "utf8");
        const etag = jsonEtag(body);
        if (notModified(request, etag)) return reply.code(304).send();
        return reply
          .header("etag", etag)
          .header("cache-control", "private, max-age=300")
          .type("application/json; charset=utf-8")
          .send(body);
      },
    );
    scope.get<{ Params: { id: string; view: string } }>(
      "/api/samples/:id/:view",
      async (request, reply) => {
        const { id, view } = request.params;
        const page = repository.getAllowedElementById(id);
        if (view === "original" && page) {
          return reply
            .header("Cache-Control", `private, max-age=${DAY_SECONDS}`)
            .sendFile(page.cropPath, repository.resolveAssetPath("."));
        }
        if (view === "code") {
          if (!page?.code)
            return reply.code(404).send({ error: "code_unavailable" });
          return reply
            .header("Cache-Control", `private, max-age=${DAY_SECONDS}`)
            .send({ files: await readCodeBundle(repository, page) });
        }
        if (view === "frames" && page?.motionPath) {
          return reply
            .header("Cache-Control", `private, max-age=${DAY_SECONDS}`)
            .sendFile(page.motionPath, repository.resolveAssetPath("."));
        }
        const result = await inspectElements(repository, { ids: [id], view });
        const image = result.images[0];
        if (!image) return reply.code(404).send({ error: result.status });
        return reply
          .header("Cache-Control", "private, no-store")
          .type(image.mimeType)
          .send(image.data);
      },
    );
  });
}
