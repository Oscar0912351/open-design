/**
 * Local MCP benchmark. Starts an in-process server on the fixture catalog and
 * times each tool with realistic arguments, plus a direct phase breakdown.
 *
 *   BENCH_ITERS=20 node dist/scripts/bench-mcp.js
 */
import fs from "node:fs";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { browseCatalog } from "../src/catalog/browse.js";
import { suggestDirections } from "../src/catalog/directions.js";
import { inspectElements } from "../src/catalog/inspect.js";
import { ManifestCatalogRepository } from "../src/catalog/manifestAdapter.js";
// Older builds under comparison may lack the disk helpers, so load them at run
// time and treat a missing helper as a no-op.
const cache = (await import("../src/media/cache.js")) as {
  clearRenderCache: (options?: { disk?: boolean }) => void;
  flushRenderCache?: () => Promise<void>;
};
import { MAX_CALL_BASE64_BYTES } from "../src/media/crop.js";
import { renderContactSheet } from "../src/media/sheet.js";
import { buildApp } from "../src/server/app.js";
import { Usage } from "../src/server/usage.js";

const ITERATIONS = Number(process.env.BENCH_ITERS ?? 20);
const COLD_RUNS = Number(process.env.BENCH_COLD ?? 3);
// Cold means "no render in memory". With BENCH_DISK_COLD=1 the disk cache is
// dropped too, which is the price of the very first call after a deploy.
const DISK_COLD = process.env.BENCH_DISK_COLD === "1";

type Stats = { p50: number; p95: number; min: number; mean: number; bytes: number; runs: number };

function percentile(sorted: number[], fraction: number): number {
  if (sorted.length === 0) return 0;
  const index = Math.min(sorted.length - 1, Math.ceil(fraction * sorted.length) - 1);
  return sorted[index] ?? 0;
}

function stats(samples: number[], bytes = 0): Stats {
  const sorted = [...samples].sort((a, b) => a - b);
  const sum = sorted.reduce((total, value) => total + value, 0);
  return {
    p50: percentile(sorted, 0.5),
    p95: percentile(sorted, 0.95),
    min: sorted[0] ?? 0,
    mean: sorted.length > 0 ? sum / sorted.length : 0,
    bytes,
    runs: sorted.length,
  };
}

const round = (value: number) => Math.round(value * 10) / 10;

const repository = await ManifestCatalogRepository.fromFile(path.resolve("fixtures/pages.json"));
const records = repository.listAllowedElements();
const findOne = (predicate: (record: (typeof records)[number]) => boolean, what: string) => {
  const found = records.find(predicate);
  if (!found) throw new Error(`Catalog has no ${what}`);
  return found;
};

const page = findOne((r) => (r.kind === "website" || r.kind === "interface") && r.height > 2500, "long page");
const moving = findOne((r) => !!r.motionPath, "motion reference");
const contextual = findOne((r) => !!r.contextPath, "context reference");
const coded = findOne((r) => !!r.code?.path, "bundled source reference");
const sheetIds = browseCatalog(repository, { kind: "hero" }).records.map((r) => r.id).slice(0, 6);

const cases: { name: string; args: Record<string, unknown> }[] = [
  { name: "explore_elements index", args: {} },
  { name: "explore_elements kind=hero", args: { kind: "hero" } },
  { name: "explore_elements query+theme", args: { query: "dark futuristic ai", theme: "dark" } },
  { name: "explore_elements like", args: { like: page.id } },
  { name: "inspect_elements crop page", args: { ids: [page.id], view: "crop" } },
  { name: "inspect_elements crop slice", args: { ids: [page.id], view: "crop", slice: 2 } },
  { name: "inspect_elements crop x3", args: { ids: sheetIds.slice(0, 3), view: "crop" } },
  { name: "inspect_elements motion", args: { ids: [moving.id], view: "motion" } },
  { name: "inspect_elements context", args: { ids: [contextual.id], view: "context" } },
  { name: "inspect_elements code", args: { ids: [coded.id], view: "code" } },
  { name: "suggest_directions", args: { brief: "exclusive minimal architecture studio" } },
  { name: "suggest_directions kind=hero", args: { brief: "playful fintech dashboard", kind: "hero" } },
];

/**
 * Cold means "nothing rendered in this process". With BENCH_DISK_COLD=1 the disk
 * cache is dropped too, which is the price of the very first call after a deploy;
 * otherwise the disk keeps the render and the sample is a restart.
 */
async function coldReset() {
  await cache.flushRenderCache?.();
  cache.clearRenderCache({ disk: DISK_COLD });
}

/** Waits for the render that a cold sample produced to reach the disk. */
async function settleDisk() {
  if (!DISK_COLD) await cache.flushRenderCache?.();
}

const rows: Record<string, unknown>[] = [];
const directRows: Record<string, unknown>[] = [];

async function timed<T>(run: () => Promise<T> | T): Promise<{ value: T; ms: number }> {
  const start = performance.now();
  const value = await run();
  return { value, ms: performance.now() - start };
}

async function main() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "od-bench-"));
  const usage = new Usage(path.join(tmp, "bench.sqlite"), Buffer.alloc(32, 7));
  const { secret } = usage.create("bench", "bench");
  const app = buildApp({ repository, usage });
  await app.listen({ host: "127.0.0.1", port: 0 });
  const { port } = app.server.address() as AddressInfo;
  const url = `http://127.0.0.1:${port}/mcp`;

  const connect = async () => {
    const transport = new StreamableHTTPClientTransport(new URL(url), {
      requestInit: { headers: { Authorization: `Bearer ${secret}` } },
    });
    const client = new Client({ name: "open-design-bench", version: "1.0.0" });
    const init = await timed(() => client.connect(transport));
    return { client, initMs: init.ms };
  };

  const coldStart = await connect();
  const coldInitMs = coldStart.initMs;
  await coldStart.client.close();
  const warm = await connect();

  const toolName = (name: string) => name.split(" ")[0] ?? "";

  for (const entry of cases) {
    const callOnce = () =>
      timed(() => warm.client.callTool({ name: toolName(entry.name), arguments: entry.args }));

    // Cold: nothing rendered before, so this is the price of the first call.
    const coldSamples: number[] = [];
    for (let i = 0; i < COLD_RUNS; i += 1) {
      await coldReset();
      coldSamples.push((await callOnce()).ms);
      await settleDisk();
    }

    const samples: number[] = [];
    let bytes = 0;
    for (let i = 0; i < ITERATIONS; i += 1) {
      const call = await callOnce();
      samples.push(call.ms);
      bytes = Buffer.byteLength(JSON.stringify(call.value.content));
    }
    const s = stats(samples, bytes);
    const coldStats = stats(coldSamples);
    rows.push({
      case: entry.name,
      "cold p50": round(coldStats.p50),
      "cold p95": round(coldStats.p95),
      "warm p50": round(s.p50),
      "warm p95": round(s.p95),
      "resp KB": Math.round(s.bytes / 1024),
    });
  }

  await warm.client.close();

  const phases: { name: string; run: () => unknown }[] = [
    { name: "browse index", run: () => browseCatalog(repository, {}) },
    { name: "browse query", run: () => browseCatalog(repository, { query: "dark futuristic ai", theme: "dark" }) },
    { name: "browse like", run: () => browseCatalog(repository, { like: page.id }) },
    { name: "directions", run: () => suggestDirections(repository, { brief: "exclusive minimal architecture studio" }) },
    { name: "inspect crop", run: () => inspectElements(repository, { ids: [page.id], view: "crop" }) },
    { name: "inspect motion", run: () => inspectElements(repository, { ids: [moving.id], view: "motion" }) },
    { name: "inspect context", run: () => inspectElements(repository, { ids: [contextual.id], view: "context" }) },
    { name: "inspect code", run: () => inspectElements(repository, { ids: [coded.id], view: "code" }) },
    {
      name: "sheet 6 (sharp)",
      run: () => {
        const entries = sheetIds.map((id, index) => {
          const record = repository.getAllowedElementById(id);
          if (!record) throw new Error(`missing ${id}`);
          return {
            number: index + 1,
            id,
            label: id,
            sublabel: `${record.width}x${record.height}`,
            filePath: repository.resolveAssetPath(record.cropPath),
          };
        });
        return renderContactSheet({ sheetId: `bench-${sheetIds.join("-")}`, entries, maxBase64Bytes: MAX_CALL_BASE64_BYTES });
      },
    },
    {
      name: "listAllowedElements",
      run: () => repository.listAllowedElements().length,
    },
  ];

  for (const phase of phases) {
    const coldSamples: number[] = [];
    let bytes = 0;
    for (let i = 0; i < COLD_RUNS; i += 1) {
      await coldReset();
      coldSamples.push((await timed(phase.run)).ms);
      await settleDisk();
    }
    const samples: number[] = [];
    for (let i = 0; i < ITERATIONS; i += 1) {
      const result = await timed(phase.run);
      samples.push(result.ms);
      const value = result.value as {
        images?: { base64Bytes: number }[];
        totalBase64Bytes?: number;
        base64Bytes?: number;
      } | undefined;
      bytes = value?.totalBase64Bytes ?? value?.images?.[0]?.base64Bytes ?? value?.base64Bytes ?? 0;
    }
    const s = stats(samples, bytes);
    const coldStats = stats(coldSamples);
    directRows.push({
      phase: phase.name,
      "cold p50": round(coldStats.p50),
      "cold p95": round(coldStats.p95),
      "warm p50": round(s.p50),
      "image KB": Math.round(s.bytes / 1024),
    });
  }

  const recordSamples: number[] = [];
  const keyId = usage.authorize(`Bearer ${secret}`);
  const initBody = { jsonrpc: "2.0", id: 1, method: "initialize" };
  for (let i = 0; i < ITERATIONS; i += 1) {
    const result = await timed(() => {
      usage.record(keyId ?? "missing", initBody, 200, 12, []);
    });
    recordSamples.push(result.ms);
  }
  const recordStats = stats(recordSamples);
  directRows.push({
    phase: "usage.record (sqlite)",
    "cold p50": round(recordStats.p50),
    "cold p95": round(recordStats.p95),
    "warm p50": round(recordStats.p50),
    "image KB": 0,
  });

  console.log(
    `\ninitialize cold ${round(coldInitMs)} ms / warm ${round(warm.initMs)} ms; iterations ${ITERATIONS}, cold runs ${COLD_RUNS}, disk cache ${DISK_COLD ? "cleared per cold run" : "reused by cold runs"}`,
  );
  console.log("\nEnd-to-end MCP (ms, response = content blocks)");
  console.table(rows);
  console.log("Direct phases (ms, no HTTP)");
  console.table(directRows);

  await app.close();
  usage.close();
  fs.rmSync(tmp, { recursive: true, force: true });
}

await main();
