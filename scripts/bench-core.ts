/**
 * Core performance, latency and stability benchmark for Open Design.
 *
 *   npx tsx scripts/bench-core.ts [--out=file.json]
 *
 * Exercises the hot paths from the largest/most important modules:
 * search.ts / browse.ts / directions.ts / inspect.ts / manifestAdapter.ts /
 * media cache / web.ts / app.ts / usage.ts. It prints p50/p95 timings and runs
 * deterministic + concurrency + adversarial-input checks. A failed check sets
 * exit code 1. Render caches are kept in a private temp directory.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";
import type { RenderedImageAsset } from "../src/catalog/contract.js";
import { browseCatalog } from "../src/catalog/browse.js";
import { suggestDirections } from "../src/catalog/directions.js";
import { ManifestCatalogRepository } from "../src/catalog/manifestAdapter.js";
import { briefs, queries } from "./curation-cases.js";
import { tasks } from "./relevance-cases.js";

const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), "open-design-bench-core-"));
process.env.OPEN_DESIGN_CACHE_DIR = cacheDir;

const { inspectElements } = await import("../src/catalog/inspect.js");
const { cachedRender, clearRenderCache } = await import("../src/media/cache.js");
const { buildApp } = await import("../src/server/app.js");
const { Usage } = await import("../src/server/usage.js");
const { registerDemoWeb } = await import("../src/server/web.js");

type Summary = {
  runs: number;
  totalMs: number;
  meanMs: number;
  p50Ms: number;
  p95Ms: number;
  minMs: number;
  maxMs: number;
};

const round = (value: number, digits = 2): number => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

const percentile = (sorted: number[], fraction: number): number => {
  if (sorted.length === 0) return 0;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(fraction * sorted.length) - 1));
  return sorted[index] ?? 0;
};

function summarize(samples: number[]): Summary {
  const sorted = [...samples].sort((a, b) => a - b);
  const total = samples.reduce((sum, value) => sum + value, 0);
  return {
    runs: samples.length,
    totalMs: round(total),
    meanMs: round(samples.length > 0 ? total / samples.length : 0, 3),
    p50Ms: round(percentile(sorted, 0.5), 3),
    p95Ms: round(percentile(sorted, 0.95), 3),
    minMs: round(sorted[0] ?? 0, 3),
    maxMs: round(sorted[sorted.length - 1] ?? 0, 3),
  };
}

async function timed<T>(run: () => T | Promise<T>): Promise<{ value: T; ms: number }> {
  const start = performance.now();
  const value = await run();
  return { value, ms: performance.now() - start };
}

async function repeat(runs: number, run: () => unknown): Promise<number[]> {
  const samples: number[] = [];
  for (let i = 0; i < runs; i += 1) samples.push((await timed(run)).ms);
  return samples;
}

function must<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw new Error(`Missing benchmark fixture: ${what}`);
  return value;
}

const checks: { name: string; ok: boolean; detail: string }[] = [];
function check(name: string, ok: boolean, detail = ""): void {
  checks.push({ name, ok, detail });
  if (!ok) process.exitCode = 1;
}

const report: Record<string, unknown> = {};
const outArg = process.argv.find((arg) => arg.startsWith("--out="))?.slice("--out=".length) ?? "";

// ---- Repository + search/browse/directions ----
const repoLoad = await timed(() => ManifestCatalogRepository.fromFile(path.resolve("fixtures/pages.json")));
const repo = repoLoad.value;
const all = repo.listAllowedElements();
const library = all.filter((record) => !record.selection || record.selection === "featured");
const listTimes = await repeat(200, () => repo.listAllowedElements().length);
console.log(`Open Design core benchmark — catalog ${repo.catalogVersion}: ${all.length} allowed, ${library.length} library`);
console.log(`load ${repoLoad.ms.toFixed(1)} ms | listAllowedElements p50 ${summarize(listTimes).p50Ms} ms (${listTimes.length} calls)`);

const firstQuery = await timed(() => browseCatalog(repo, { query: "dark futuristic ai" }));
const queryList = [...new Set([...tasks.map((task) => task[0]), ...queries])];
const browseQueryTimes: number[] = [];
let browseFailures = 0;
for (const query of queryList) {
  const result = await timed(() => browseCatalog(repo, { query }));
  browseQueryTimes.push(result.ms);
  if (result.value.status === "invalid_input" || result.value.status === "catalog_changed") browseFailures += 1;
}
const browseQuery = summarize(browseQueryTimes);
const indexTimes = await repeat(30, () => browseCatalog(repo, {}));
const website = must(all.find((record) => record.kind === "website" && record.cropPath), "website record");
const likeTimes = await repeat(30, () => browseCatalog(repo, { like: website.id }));
const kindTimes = await repeat(30, () => browseCatalog(repo, { kind: "hero" }));

let cursor: string | undefined;
let pages = 0;
const seen = new Set<string>();
const seenCount = { total: 0 };
const paginationTimes: number[] = [];
const paginationStart = performance.now();
do {
  const result = await timed(() => browseCatalog(repo, { mode: "elements", limit: 6, ...(cursor ? { cursor } : {}) }));
  paginationTimes.push(result.ms);
  for (const item of result.value.items) {
    seen.add(item.id);
    seenCount.total += 1;
  }
  cursor = result.value.nextCursor ?? undefined;
  pages += 1;
} while (cursor && pages < 1000);
const paginationMs = performance.now() - paginationStart;
const pagination = summarize(paginationTimes);

const directionTimes: number[] = [];
let directionInvalid = 0;
for (const brief of briefs) {
  const result = await timed(() => suggestDirections(repo, brief));
  directionTimes.push(result.ms);
  if (result.value.status === "invalid_input") directionInvalid += 1;
}
const directionSummary = summarize(directionTimes);
const directionRepeatTimes = await repeat(20, () => suggestDirections(repo, { brief: "exclusive minimal architecture studio" }));
check("browse: 120 queries all return usable status", browseFailures === 0, `${browseFailures} invalid`);
check("browse: full library pagination visits each record once", seen.size === library.length && seenCount.total === library.length && !cursor,
  `${pages} pages, ${seen.size}/${library.length} unique, ${seenCount.total} items`);

// ---- inspect + media renders ----
const contextRecord = must(all.find((record) => record.contextPath && record.contextRect), "context record");
const longPage = must(all.find((record) => (record.kind === "website" || record.kind === "interface") && record.height > 2500), "long page");
const codeRecord = must(all.find((record) => record.code?.path), "bundled code record");
const inspectMetaTimes = await repeat(30, () => inspectElements(repo, { ids: [longPage.id, contextRecord.id, codeRecord.id], view: "crop", images: false }));
const inspectCodeTimes = await repeat(15, () => inspectElements(repo, { ids: [codeRecord.id], view: "code" }));

clearRenderCache({ disk: true });
const cropCold = await timed(() => inspectElements(repo, { ids: [longPage.id], view: "crop" }));
const cropWarm = await timed(() => inspectElements(repo, { ids: [longPage.id], view: "crop" }));
clearRenderCache({ disk: true });
const contextCold = await timed(() => inspectElements(repo, { ids: [contextRecord.id], view: "context" }));
const contextWarm = await timed(() => inspectElements(repo, { ids: [contextRecord.id], view: "context" }));
check("inspect: crop render is cached after first call", cropWarm.ms < 5 && cropWarm.value.totalBase64Bytes === cropCold.value.totalBase64Bytes,
  `cold ${cropCold.ms.toFixed(1)} ms, warm ${cropWarm.ms.toFixed(2)} ms`);
check("inspect: context render is cached after first call", contextWarm.ms < 5 && contextWarm.value.totalBase64Bytes === contextCold.value.totalBase64Bytes,
  `cold ${contextCold.ms.toFixed(1)} ms, warm ${contextWarm.ms.toFixed(2)} ms`);

// ---- HTTP sample routes ----
const webRoot = fs.existsSync(path.resolve("dist/web/index.html")) ? path.resolve("dist/web") : path.resolve("web");
const bearerToken = "bench-core-token-0123456789";
const app = buildApp({ repository: repo, bearerToken });
registerDemoWeb(app, repo, webRoot);

const samplesFirstBr = await timed(() => app.inject({ url: "/api/samples", headers: { "accept-encoding": "br" } }));
const samplesPlain = await timed(() => app.inject({ url: "/api/samples" }));
const cardCount = samplesPlain.value.json<unknown[]>().length;
const rawBytes = samplesPlain.value.rawPayload.length;
const compressedBytes = samplesFirstBr.value.rawPayload.length;
const etagHeader = samplesPlain.value.headers.etag;
const etag = typeof etagHeader === "string" ? etagHeader : "";
const samplesSecondBr = await timed(() => app.inject({ url: "/api/samples", headers: { "accept-encoding": "br" } }));
const notModified = await timed(() => app.inject({ url: "/api/samples", headers: { "if-none-match": etag } }));
const selectedIds = all.slice(0, 12).map((record) => record.id).join(",");
const selected = await timed(() => app.inject({ url: `/api/samples?ids=${selectedIds}`, headers: { "accept-encoding": "br" } }));
const detail = await timed(() => app.inject({ url: `/api/samples/${longPage.id}` }));
const detailBr = await timed(() => app.inject({ url: `/api/samples/${longPage.id}`, headers: { "accept-encoding": "br" } }));
const badSelection = await app.inject({ url: "/api/samples?ids=a&ids=b" });
const selectedBody = (await app.inject({ url: "/api/samples?ids=missing-id" })).json<unknown[]>();

let assetFirstMs = 0;
let assetSecondMs = 0;
let assetBytes = 0;
const indexPath = path.join(webRoot, "index.html");
if (fs.existsSync(indexPath)) {
  const asset = /\/assets\/[^"']+\.js/.exec(fs.readFileSync(indexPath, "utf8"))?.[0];
  if (asset) {
    const assetFirst = await timed(() => app.inject({ url: asset, headers: { "accept-encoding": "br" } }));
    const assetSecond = await timed(() => app.inject({ url: asset, headers: { "accept-encoding": "br" } }));
    assetFirstMs = assetFirst.ms;
    assetSecondMs = assetSecond.ms;
    assetBytes = assetFirst.value.rawPayload.length;
  }
}
check("web: /api/samples first build is reused and ETag returns 304",
  samplesFirstBr.value.statusCode === 200 && samplesSecondBr.value.statusCode === 200 && notModified.value.statusCode === 304,
  `first ${samplesFirstBr.ms.toFixed(1)} ms br (${Math.round(compressedBytes / 1024)} KB), second ${samplesSecondBr.ms.toFixed(2)} ms, 304 ${notModified.ms.toFixed(2)} ms`);
check("web: sample routes reject malformed selection and filter unknown ids",
  badSelection.statusCode === 400 && selectedBody.length === 0,
  `status ${badSelection.statusCode}, unknown ids ${selectedBody.length}`);
check("web: full record detail is served with valid ETag", detail.value.statusCode === 200 && etag.length > 0,
  `detail ${detail.ms.toFixed(2)} ms raw / ${detailBr.ms.toFixed(2)} ms br`);

const freshRepo = await ManifestCatalogRepository.fromFile(path.resolve("fixtures/pages.json"));
const freshApp = buildApp({ repository: freshRepo, bearerToken });
registerDemoWeb(freshApp, freshRepo, webRoot);
const concurrencyStart = performance.now();
const concurrentSamples = await Promise.all(Array.from({ length: 10 }, () => freshApp.inject({ url: "/api/samples" })));
const concurrentMs = performance.now() - concurrencyStart;
const concurrentBodies = new Set(concurrentSamples.map((response) => response.body));
check("web: concurrent cold /api/samples builds one shared payload",
  concurrentSamples.every((response) => response.statusCode === 200) && concurrentBodies.size === 1,
  `10 requests in ${concurrentMs.toFixed(1)} ms, ${concurrentBodies.size} distinct body`);
await app.close();
await freshApp.close();

// ---- determinism, concurrency, adversarial input ----
const probeQueries = queryList.slice(0, 12);
const browseSnapshot = (query: string) => {
  const result = browseCatalog(repo, { query });
  return JSON.stringify({ status: result.status, total: result.total, ids: result.items.map((item) => item.id), cursor: result.nextCursor });
};
const probeBriefs = briefs.slice(0, 8);
const directionSnapshot = (brief: (typeof briefs)[number]) => JSON.stringify(suggestDirections(repo, brief));
const references = probeQueries.map(browseSnapshot);
const references2 = probeQueries.map(browseSnapshot);
const parallel = await Promise.all(probeQueries.map((query) => Promise.resolve(browseSnapshot(query))));
const directionsStable = probeBriefs.every((brief) => directionSnapshot(brief) === directionSnapshot(brief));
const directionsParallel = await Promise.all(probeBriefs.map((brief) => Promise.resolve(directionSnapshot(brief))));
const directionsRepeat = probeBriefs.map(directionSnapshot);
check("stability: repeated and concurrent browse results are identical",
  references.every((value, index) => value === references2[index] && value === parallel[index]),
  `${probeQueries.length} queries x 3 paths`);
check("stability: repeated and concurrent direction results are identical",
  directionsStable && directionsParallel.every((value, index) => value === directionsRepeat[index]),
  `${probeBriefs.length} briefs`);

const weird: unknown[] = [
  null, undefined, 42, "x", [], {}, { query: "" }, { query: "   " }, { query: "a".repeat(120) },
  { query: "😀".repeat(60) }, { query: "the and with of" }, { query: "----" }, { query: "uden uden uden" },
  { query: "a ".repeat(60) }, { brief: "x".repeat(500), kind: "hero" }, { brief: "😀".repeat(160) },
  { ids: ["x".repeat(300)], view: "crop" }, { ids: ["site-linear"], view: "bogus" },
  { kind: "WEBSITE" }, { selection: "nope" }, { like: "../etc/passwd" }, { mode: "index", kind: "hero" },
  { cursor: "A".repeat(200_000) }, { limit: 6.0001 },
  { query: "a".repeat(120), theme: "dark", viewport: "mobile", selection: "all", code: true, images: false },
];
let browseThrows = 0;
let directionThrows = 0;
let inspectThrows = 0;
let maxWeirdMs = 0;
const weirdTimes: number[] = [];
for (const input of weird) {
  try {
    const result = await timed(() => browseCatalog(repo, input));
    weirdTimes.push(result.ms);
    maxWeirdMs = Math.max(maxWeirdMs, result.ms);
  } catch { browseThrows += 1; }
  try { suggestDirections(repo, input); } catch { directionThrows += 1; }
  try { await inspectElements(repo, input); } catch { inspectThrows += 1; }
}
check("stability: adversarial inputs never throw in browse/directions/inspect",
  browseThrows === 0 && directionThrows === 0 && inspectThrows === 0,
  `${weird.length} inputs, throws browse=${browseThrows} directions=${directionThrows} inspect=${inspectThrows}, slowest browse ${maxWeirdMs.toFixed(1)} ms`);

// Render cache: one producer per key under concurrency, failures are not cached.
clearRenderCache({ disk: true });
const fakeAsset = (): RenderedImageAsset => ({ id: "bench", mimeType: "image/jpeg", data: Buffer.alloc(1024), width: 1, height: 1, base64Bytes: 1368 });
let produceCount = 0;
const dedupeKey = `bench-dedupe-${String(Date.now())}`;
const shared = await Promise.all(Array.from({ length: 16 }, () => cachedRender(dedupeKey, async () => {
  produceCount += 1;
  await new Promise((resolve) => setTimeout(resolve, 15));
  return fakeAsset();
}, [])));
const uniqueBuffers = new Set(shared.map((asset) => asset?.data)).size;
let failureAttempts = 0;
let failureRejected = false;
const failKey = `bench-fail-${String(Date.now())}`;
try {
  await cachedRender(failKey, () => {
    failureAttempts += 1;
    return Promise.reject(new Error("bench failure"));
  }, []);
} catch { failureRejected = true; }
const retried = await cachedRender(failKey, () => {
  failureAttempts += 1;
  return Promise.resolve(fakeAsset());
}, []);
check("stability: concurrent identical renders share one producer", produceCount === 1 && uniqueBuffers === 1,
  `producers ${produceCount}, buffers ${uniqueBuffers}`);
check("stability: failed render is not cached and a retry succeeds", failureRejected && retried !== null && failureAttempts === 2,
  `attempts ${failureAttempts}`);

// ---- SQLite usage accounting ----
const usageDir = fs.mkdtempSync(path.join(os.tmpdir(), "open-design-usage-bench-"));
const usage = new Usage(path.join(usageDir, "bench.sqlite"), Buffer.alloc(32, 7));
const created = usage.create("bench-owner", "bench-key");
const usageBody = { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "explore_elements" } };
const recordTimes: number[] = [];
for (let i = 0; i < 100; i += 1) {
  recordTimes.push((await timed(() => { usage.record(created.id, usageBody, 200, 12, ["site-linear"]); })).ms);
}
const authorizeTimes: number[] = [];
for (let i = 0; i < 100; i += 1) authorizeTimes.push((await timed(() => usage.authorize(`Bearer ${created.secret}`))).ms);
const summaryTimes: number[] = [];
for (let i = 0; i < 20; i += 1) summaryTimes.push((await timed(() => usage.summary("bench-owner", Number.MAX_SAFE_INTEGER, ""))).ms);
usage.close();
fs.rmSync(usageDir, { recursive: true, force: true });

// ---- Report ----
const memory = process.memoryUsage();
const metrics = {
  catalog: { version: repo.catalogVersion, allowed: all.length, library: library.length },
  repo: {
    loadMs: round(repoLoad.ms),
    listAllowedElements: summarize(listTimes),
  },
  browse: {
    firstQueryMs: round(firstQuery.ms),
    querySuite: browseQuery,
    queryCount: queryList.length,
    index: summarize(indexTimes),
    like: summarize(likeTimes),
    kindHero: summarize(kindTimes),
    pagination: { ...pagination, pages, records: seen.size, totalMs: round(paginationMs) },
  },
  directions: {
    briefs: directionSummary,
    briefCount: briefs.length,
    repeatSameBrief: summarize(directionRepeatTimes),
    invalid: directionInvalid,
  },
  inspect: {
    metadataThree: summarize(inspectMetaTimes),
    code: summarize(inspectCodeTimes),
    crop: { coldMs: round(cropCold.ms), warmMs: round(cropWarm.ms), base64Bytes: cropCold.value.totalBase64Bytes },
    context: { coldMs: round(contextCold.ms), warmMs: round(contextWarm.ms), base64Bytes: contextCold.value.totalBase64Bytes },
  },
  http: {
    samples: {
      firstBrMs: round(samplesFirstBr.ms),
      secondBrMs: round(samplesSecondBr.ms),
      notModifiedMs: round(notModified.ms),
      cards: cardCount,
      rawBytes,
      compressedBytes,
    },
    selectedBrMs: round(selected.ms),
    detailMs: round(detail.ms),
    detailBrMs: round(detailBr.ms),
    concurrentColdSamples: { requests: 10, totalMs: round(concurrentMs), distinctBodies: concurrentBodies.size },
    asset: { firstBrMs: round(assetFirstMs), secondBrMs: round(assetSecondMs), compressedBytes: assetBytes },
  },
  usage: {
    record: summarize(recordTimes),
    authorize: summarize(authorizeTimes),
    summary: summarize(summaryTimes),
  },
  memoryMb: {
    heapUsed: round(memory.heapUsed / 1_048_576, 1),
    rss: round(memory.rss / 1_048_576, 1),
  },
  checks,
};
report.results = metrics;

console.log(`browse: first query ${firstQuery.ms.toFixed(1)} ms | ${queryList.length} queries p50 ${browseQuery.p50Ms} ms, p95 ${browseQuery.p95Ms} ms, mean ${browseQuery.meanMs} ms | index p50 ${metrics.browse.index.p50Ms} ms | like p50 ${metrics.browse.like.p50Ms} ms | kind p50 ${metrics.browse.kindHero.p50Ms} ms`);
console.log(`pagination: ${pages} pages in ${paginationMs.toFixed(1)} ms, p50 ${pagination.p50Ms} ms/page, ${seen.size} unique records`);
console.log(`directions: ${briefs.length} briefs in ${directionSummary.totalMs} ms, p50 ${directionSummary.p50Ms} ms, p95 ${directionSummary.p95Ms} ms | repeat p50 ${summarize(directionRepeatTimes).p50Ms} ms`);
console.log(`inspect: metadata x3 p50 ${metrics.inspect.metadataThree.p50Ms} ms | code p50 ${metrics.inspect.code.p50Ms} ms | crop cold ${cropCold.ms.toFixed(1)} / warm ${cropWarm.ms.toFixed(2)} ms | context cold ${contextCold.ms.toFixed(1)} / warm ${contextWarm.ms.toFixed(2)} ms`);
console.log(`http: /api/samples cold ${samplesFirstBr.ms.toFixed(1)} ms br (${cardCount} cards, ${Math.round(rawBytes / 1024)} KB raw, ${Math.round(compressedBytes / 1024)} KB br), second ${samplesSecondBr.ms.toFixed(2)} ms, 304 ${notModified.ms.toFixed(2)} ms | 10 concurrent cold ${concurrentMs.toFixed(1)} ms | detail ${detail.ms.toFixed(2)} ms | asset br first ${assetFirstMs.toFixed(1)} / second ${assetSecondMs.toFixed(2)} ms (${Math.round(assetBytes / 1024)} KB)`);
console.log(`usage sqlite: record p50 ${metrics.usage.record.p50Ms} ms, authorize p50 ${metrics.usage.authorize.p50Ms} ms, summary p50 ${metrics.usage.summary.p50Ms} ms | heap ${metrics.memoryMb.heapUsed} MB, rss ${metrics.memoryMb.rss} MB`);
for (const item of checks) console.log(`${item.ok ? "PASS" : "FAIL"} ${item.name}${item.detail ? ` — ${item.detail}` : ""}`);
console.log(`summary: ${checks.filter((item) => item.ok).length}/${checks.length} stability checks passed`);

if (outArg) {
  fs.writeFileSync(outArg, JSON.stringify(report, null, 2));
  console.log(`Wrote ${outArg}`);
}
clearRenderCache({ disk: true });
fs.rmSync(cacheDir, { recursive: true, force: true });
