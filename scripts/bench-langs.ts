/**
 * Cross-language benchmark of the search ranking hot path from
 * src/catalog/search.ts over fixtures/pages.json.
 *
 * Generates one shared workload (TSV) from the real catalog and the 120
 * regression queries, then runs the same algorithm in TypeScript (Node + Bun),
 * Rust, Go, Python and Perl. Every port must return the exact same top-6 IDs and
 * match totals as browseCatalog(); a mismatch fails the run.
 *
 *   npx tsx scripts/bench-langs.ts [--iters=2] [--out=file.json] [--keep]
 *
 * Python is looked up via OPEN_DESIGN_PYTHON, python, python3 or py -3.
 * Missing interpreters are skipped with a note; present ones must pass.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { browseCatalog } from "../src/catalog/browse.js";
import type { CatalogElementRecord } from "../src/catalog/contract.js";
import { ManifestCatalogRepository } from "../src/catalog/manifestAdapter.js";
import { parseSearch, requiredTerms } from "../src/catalog/search.js";
import { queries as curationQueries } from "./curation-cases.js";
import { tasks } from "./relevance-cases.js";

const args = new Map(
  process.argv.slice(2).map((raw) => {
    const [key, ...rest] = raw.replace(/^--/, "").split("=");
    return [key ?? "", rest.join("=")];
  }),
);
const ITERS = Math.max(1, Number(args.get("iters") ?? 2));
const OUT = args.get("out") ?? "";
const KEEP = args.has("keep");
const ROOT = process.cwd();
const scriptPath = (rel: string) => path.join(ROOT, rel);
const exe = process.platform === "win32" ? ".exe" : "";

// ---- Reference tokenizer/vocabulary, copied 1:1 from src/catalog/search.ts ----
function singular(token: string): string {
  return token.length > 3 && token.endsWith("s") && !token.endsWith("ss") && !token.endsWith("as") ? token.slice(0, -1) : token;
}

function tokensOf(input: string): string[] {
  return input.toLowerCase()
    .replace(/\b(?:log ind|log på)(?=\s|$)/g, "login")
    .replace(/\bbook(?= (?:en |a )?(?:flyrejse|flight|hotel|restaurant)\b)/g, "booking")
    .replace(/\b(?:loading icon|loading indicator)\b/g, "loader")
    .replace(/\btilmeldingsformular\b/g, "signup form")
    .replace(/\bbank accounts?\b/g, "fintech accounts")
    .replace(/\bkontosaldi\b/g, "accounts balance")
    .replace(/\bofte stillede spørgsmål\b/g, "faq")
    .replace(/\bafsluttende handlingsknap\b/g, "cta")
    .replace(/\bcustomer relationship management\b/g, "crm")
    .replace(/\blookup results?\b/g, "search-results")
    .replace(/\bdata grid\b/g, "data table")
    .replace(/\bfile browser\b/g, "file-manager")
    .replace(/\bticket details?\b/g, "issue-detail")
    .replace(/\bwelcome screen\b/g, "onboarding")
    .replace(/\banalytics overview\b/g, "analytics dashboard")
    .replace(/\b(?:web site|landing page)\b/g, "website")
    .replace(/\b(?:dark[ -]mode|light[ -]mode|theme)[ -](?:toggle|switch)\b/g, "theme-switch")
    .replace(/\b(?:nulstil adgangskode|reset password|forgot password|password reset)\b/g, "password-reset")
    .replace(/\b(?:skift abonnement|change (?:plan|subscription))\b/g, "change-plan")
    .replace(/\b(?:permission denied|access denied|adgang nægtet)\b/g, "permission-denied")
    .replace(/\b(?:order tracking|track order|ordresporing)\b/g, "order-tracking")
    .replace(/\bcall[ -]to[ -]action\b/g, "cta")
    .replace(/\bsign[ -]?in\b/g, "login")
    .replace(/\bsign[ -]?up\b/g, "signup")
    .replace(/\b(?:betalingsformular|payment-form)\b/g, "payment form")
    .replace(/\b(?:betalingslink|payment-link)\b/g, "payment link")
    .replace(/\b(?:betalingsmetoder|payment-methods?)\b/g, "payment method")
    .replace(/\b(?:pengeoverførsel|money-transfer)\b/g, "money transfer")
    .replace(/\b(?:supportindbakke|support-inbox)\b/g, "support inbox")
    .replace(/\b(?:one[ -]time[ -](?:code|password)|verification code)\b/g, "otp")
    .replace(/\border[ -]summary\b/g, "order-summary")
    .replace(/\bissue[ -]details?\b/g, "issue-detail")
    .replace(/\bproject[ -]management\b/g, "project-management")
    .replace(/\baudit[ -]log\b/g, "audit-log")
    .replace(/\bfakturatabel(?:ler)?\b/g, "invoice table")
    .replace(/\b(?:fakturaliste|invoice[ -]list)\b/g, "invoice-list")
    .replace(/\blog[ -]in\b/g, "login")
    .replace(/\b(empty|search|file)[ -](state|results?|manager)\b/g, "$1-$2")
    .replace(/\bdate[ -]range[ -]picker\b/g, "date-range-picker")
    .replace(/\bdate[ -]picker\b/g, "date-picker")
    .replace(/\bmobilbank\b/g, "mobile banking")
    .split(/[^\p{L}\p{N}-]+/u).filter(Boolean);
}

function vocabulary(text: string): Set<string> {
  const words = new Set<string>();
  for (const token of tokensOf(text)) {
    for (const word of [token, ...token.split("-")]) {
      words.add(word);
      words.add(singular(word));
    }
  }
  return words;
}

function fieldsOf(record: CatalogElementRecord): { labels: Set<string>; words: Set<string>; primary: Set<string> } {
  const labels = vocabulary([record.title, record.kind, ...record.tags].join(" "));
  const words = vocabulary([
    record.alt,
    record.observation,
    record.source.title,
    record.source.owner,
    record.design?.summary,
    ...(record.design?.traits ?? []),
    record.viewport,
    record.design?.theme,
    record.motionFrames ? "motion" : "",
  ].join(" "));
  for (const word of labels) words.add(word);
  const primary = new Set([...labels, ...vocabulary((record.design?.traits ?? []).join(" "))]);
  return { labels, words, primary };
}

const clean = (value: string | undefined) => (value ?? "").replace(/[\t\r\n]+/g, " ");
const joinSet = (set: Set<string>) => [...set].map(clean).join("\u001f");

const repo = await ManifestCatalogRepository.fromFile(path.resolve("fixtures/pages.json"));
const library = repo.listAllowedElements().filter((record) => !record.selection || record.selection === "featured");
const rawQueries = [...new Set([...tasks.map((task) => task[0]), ...curationQueries])];

const expectedResults: string[] = [];
for (const query of rawQueries) {
  const result = browseCatalog(repo, { query });
  expectedResults.push(`${result.total}:${result.records.map((record) => record.id).join(",")}`);
}

const workloadDir = fs.mkdtempSync(path.join(os.tmpdir(), "open-design-langs-"));
const recordLines: string[] = [];
for (const record of library) {
  const fields = fieldsOf(record);
  recordLines.push([
    record.id,
    clean(record.title.trim().toLowerCase().replace(/\s+/g, " ")),
    clean(record.title.toLowerCase()),
    record.kind,
    record.viewport,
    record.design?.theme ?? "",
    record.motionFrames ? "1" : "0",
    record.selection ?? "",
    record.quality === undefined ? "" : String(record.quality),
    record.source.id,
    record.tags.includes("login") ? "1" : "0",
    record.tags.map((tag) => clean(tag.toLowerCase())).join("\u001f"),
    joinSet(fields.labels),
    joinSet(fields.words),
    joinSet(fields.primary),
  ].map((cell) => cell.replace(/[\t\r\n]+/g, " ")).join("\t"));
}
fs.writeFileSync(path.join(workloadDir, "records.tsv"), `${recordLines.join("\n")}\n`, "utf8");

const queryLines: string[] = [];
rawQueries.forEach((raw, index) => {
  const normalized = raw.trim().toLowerCase().replace(/\s+/g, " ");
  const { terms, excluded } = parseSearch(normalized);
  const phrase = terms.join(" ").replaceAll("-", " ");
  const subject = terms.filter((word) => !["homepage", "website", "page", "site", "landing"].includes(word));
  const required = requiredTerms(terms);
  if (terms.includes("website")) required.push("website");
  queryLines.push([
    String(index),
    clean(raw),
    clean(normalized),
    terms.join(" "),
    excluded.join(" "),
    clean(phrase),
    subject.join(" "),
    required.join(" "),
  ].join("\t"));
});
fs.writeFileSync(path.join(workloadDir, "queries.tsv"), `${queryLines.join("\n")}\n`, "utf8");

type PortResult = {
  language: string;
  runtime: string;
  loadMs: number;
  coldMeanMs: number;
  meanMs: number;
  p50Ms: number;
  p95Ms: number;
  minMs: number;
  maxMs: number;
  warmTotalMs: number;
  qps: number;
  deterministic: boolean;
  digest?: string;
  results?: string[];
  buildMs?: number;
};

type RunOutcome = { result?: PortResult; skipped?: string; failed?: string };

const run = (command: string, commandArgs: string[], timeout = 300_000) =>
  spawnSync(command, commandArgs, { cwd: ROOT, encoding: "utf8", timeout, maxBuffer: 64 * 1024 * 1024 });

const version = (command: string, commandArgs: string[]): string => {
  const out = run(command, commandArgs, 10_000);
  if (out.error || out.status !== 0) return "";
  return `${out.stdout}${out.stderr}`.trim().split(/\r?\n/)[0] ?? "";
};

function parsePortOutput(language: string, runtime: string, stdout: string, stderr: string): RunOutcome {
  const line = stdout.split(/\r?\n/).map((value) => value.trim()).filter((value) => value.startsWith("{")).at(-1);
  if (!line) return { failed: `${language}: no JSON output. ${stderr.trim().slice(0, 400)}` };
  try {
    const parsed = JSON.parse(line) as Partial<PortResult>;
    const result: PortResult = {
      language,
      runtime,
      loadMs: parsed.loadMs ?? 0,
      coldMeanMs: parsed.coldMeanMs ?? 0,
      meanMs: parsed.meanMs ?? 0,
      p50Ms: parsed.p50Ms ?? 0,
      p95Ms: parsed.p95Ms ?? 0,
      minMs: parsed.minMs ?? 0,
      maxMs: parsed.maxMs ?? 0,
      warmTotalMs: parsed.warmTotalMs ?? 0,
      qps: parsed.qps ?? 0,
      deterministic: Boolean(parsed.deterministic),
      ...(parsed.digest !== undefined ? { digest: parsed.digest } : {}),
      ...(Array.isArray(parsed.results) ? { results: [...parsed.results] } : {}),
    };
    return { result };
  } catch (error) {
    return { failed: `${language}: invalid JSON (${String(error)})` };
  }
}

const REPEAT = 3;

function runPort(name: string, command: string, commandArgs: string[], runtime: string): RunOutcome {
  const out = run(command, [...commandArgs, `--workload=${workloadDir}`, `--iters=${ITERS}`, `--repeat=${REPEAT}`]);
  if (out.error) {
    const code = (out.error as NodeJS.ErrnoException).code;
    if (code === "ENOENT") return { skipped: `${name} (not installed: ${command})` };
    return { failed: `${name}: ${out.error.message}` };
  }
  if (out.status !== 0) {
    return { failed: `${name}: exit ${String(out.status)} ${(out.stderr || out.stdout).trim().slice(0, 400)}` };
  }
  return parsePortOutput(name, runtime, out.stdout, out.stderr);
}

const entries: RunOutcome[] = [];

// TypeScript on Node (via tsx loader) and Bun, same source file.
{
  const tsFile = scriptPath("scripts/langs/search-bench.ts");
  entries.push(runPort("TypeScript (Node)", process.execPath, ["--import", "tsx", tsFile], `node ${process.version}`));
  const bunVersion = version("bun", ["--version"]);
  if (!bunVersion) entries.push({ skipped: "TypeScript (Bun) (not installed: bun)" });
  else entries.push(runPort("TypeScript (Bun)", "bun", [tsFile], `bun ${bunVersion}`));
}

// Rust
{
  const rustVersion = version("rustc", ["--version"]);
  if (!rustVersion) entries.push({ skipped: "Rust (not installed: rustc)" });
  else {
    const binary = path.join(workloadDir, `search_bench_rust${exe}`);
    const buildStart = performance.now();
    const built = run("rustc", ["-O", scriptPath("scripts/langs/search_bench.rs"), "-o", binary]);
    if (built.error || built.status !== 0) {
      const reason = built.error ? built.error.message : built.stderr;
      entries.push({ failed: `Rust build: ${reason.trim().slice(0, 600)}` });
    } else {
      const buildMs = performance.now() - buildStart;
      const outcome = runPort("Rust", binary, [], rustVersion);
      if (outcome.result) outcome.result.buildMs = Math.round(buildMs);
      entries.push(outcome);
    }
  }
}

// Go
{
  const goVersion = version("go", ["version"]);
  if (!goVersion) entries.push({ skipped: "Go (not installed: go)" });
  else {
    const binary = path.join(workloadDir, `search_bench_go${exe}`);
    const buildStart = performance.now();
    const built = run("go", ["build", "-o", binary, scriptPath("scripts/langs/search_bench.go")]);
    if (built.error || built.status !== 0) {
      const reason = built.error ? built.error.message : built.stderr;
      entries.push({ failed: `Go build: ${reason.trim().slice(0, 600)}` });
    } else {
      const buildMs = performance.now() - buildStart;
      const outcome = runPort("Go", binary, [], goVersion);
      if (outcome.result) outcome.result.buildMs = Math.round(buildMs);
      entries.push(outcome);
    }
  }
}

// Python
{
  const candidates: { command: string; prefix: string[] }[] = [];
  if (process.env.OPEN_DESIGN_PYTHON) candidates.push({ command: process.env.OPEN_DESIGN_PYTHON, prefix: [] });
  candidates.push({ command: "python", prefix: [] }, { command: "python3", prefix: [] }, { command: "py", prefix: ["-3"] });
  let chosen: { command: string; prefix: string[]; version: string } | undefined;
  for (const candidate of candidates) {
    const probe = run(candidate.command, [...candidate.prefix, "-c", "import sys; print(sys.version.split()[0])"], 15_000);
    if (!probe.error && probe.status === 0 && /^3\./.test(probe.stdout.trim())) {
      chosen = { ...candidate, version: probe.stdout.trim() };
      break;
    }
  }
  if (!chosen) entries.push({ skipped: "Python (not installed; set OPEN_DESIGN_PYTHON to a Python 3 executable)" });
  else {
    entries.push(runPort(
      "Python",
      chosen.command,
      [...chosen.prefix, scriptPath("scripts/langs/search_bench.py")],
      `python ${chosen.version}`,
    ));
  }
}

// Perl
{
  const perlVersion = version("perl", ["-e", "print $^V"]);
  if (!perlVersion) entries.push({ skipped: "Perl (not installed: perl)" });
  else entries.push(runPort("Perl", "perl", [scriptPath("scripts/langs/search_bench.pl")], `perl ${perlVersion}`));
}

// Validate every completed run against the app's real browseCatalog() output.
const expectedDigest = createHash("sha256").update(expectedResults.join("\n")).digest("hex").slice(0, 16);
const rows: Record<string, string | number>[] = [];
let failed = 0;
for (const entry of entries) {
  if (entry.skipped) {
    console.log(`SKIP  ${entry.skipped}`);
    continue;
  }
  if (entry.failed || !entry.result) {
    failed += 1;
    console.error(`FAIL  ${entry.failed ?? "unknown failure"}`);
    continue;
  }
  const result = entry.result;
  const results = result.results ?? [];
  const sameCount = results.length === expectedResults.length;
  let firstMismatch = -1;
  if (sameCount) {
    for (let i = 0; i < expectedResults.length; i += 1) {
      if (results[i] !== expectedResults[i]) { firstMismatch = i; break; }
    }
  }
  const ok = result.deterministic && sameCount && firstMismatch === -1;
  if (!ok) {
    failed += 1;
    const detail = firstMismatch >= 0
      ? `query ${firstMismatch} "${rawQueries[firstMismatch] ?? ""}": got ${results[firstMismatch] ?? "?"} expected ${expectedResults[firstMismatch]}`
      : `result count ${results.length}/${expectedResults.length} deterministic=${String(result.deterministic)}`;
    console.error(`FAIL  ${result.language}: ${detail}`);
  }
  rows.push({
    language: result.language,
    runtime: result.runtime.length > 38 ? result.runtime.slice(0, 38) : result.runtime,
    "match": ok ? "ok" : "MISMATCH",
    "load ms": result.loadMs.toFixed(1),
    "cold ms/q": result.coldMeanMs.toFixed(3),
    "warm ms/q": result.meanMs.toFixed(3),
    "p50 ms": result.p50Ms.toFixed(3),
    "p95 ms": result.p95Ms.toFixed(3),
    "q/s": result.qps.toFixed(1),
    "warm total ms": result.warmTotalMs.toFixed(1),
    ...(result.buildMs !== undefined ? { "build ms": result.buildMs } : {}),
  });
}

// App-path reference: real browseCatalog() with its zod parse, filter copy and cache.
const appStart = performance.now();
const appRepo = await ManifestCatalogRepository.fromFile(path.resolve("fixtures/pages.json"));
const appLoadMs = performance.now() - appStart;
const firstQueryStart = performance.now();
browseCatalog(appRepo, { query: rawQueries[0] ?? "dashboard" });
const appFirstQueryMs = performance.now() - firstQueryStart;
const appQueryTimes: number[] = [];
for (const query of rawQueries) {
  const start = performance.now();
  browseCatalog(appRepo, { query });
  appQueryTimes.push(performance.now() - start);
}
const appSorted = [...appQueryTimes].sort((a, b) => a - b);
const appWarmTotal = appQueryTimes.reduce((total, value) => total + value, 0);
const appReference = {
  language: "browseCatalog (app path)",
  runtime: `node ${process.version}`,
  loadMs: Math.round(appLoadMs * 10) / 10,
  firstQueryMs: Math.round(appFirstQueryMs * 10) / 10,
  meanMs: Math.round((appWarmTotal / appQueryTimes.length) * 1000) / 1000,
  p50Ms: Math.round((appSorted[Math.ceil(appSorted.length * 0.5) - 1] ?? 0) * 1000) / 1000,
  p95Ms: Math.round((appSorted[Math.ceil(appSorted.length * 0.95) - 1] ?? 0) * 1000) / 1000,
  qps: Math.round((appQueryTimes.length / appWarmTotal) * 1000 * 10) / 10,
};

console.log(`\nWorkload: ${library.length} library records, ${rawQueries.length} queries, ${ITERS} warm iterations x ${REPEAT} repeats per sample (cold pass first), expected digest ${expectedDigest}`);
console.log("Cross-language ranking hot path (identical generated workload):");
console.table(rows);
console.log("App path reference (includes zod validation, repository list copy and raw-query normalization):");
console.log(`  browseCatalog: load ${appReference.loadMs} ms, first query ${appReference.firstQueryMs} ms, warm mean ${appReference.meanMs} ms/q (p50 ${appReference.p50Ms}, p95 ${appReference.p95Ms}), ${appReference.qps} q/s`);

if (OUT) {
  const results = entries.flatMap((entry) => (entry.result ? [entry.result] : []));
  fs.writeFileSync(OUT, JSON.stringify({ expectedDigest, records: library.length, queries: rawQueries.length, iters: ITERS, expectedResults, results, appReference }, null, 2));
  console.log(`Wrote ${OUT}`);
}

if (!KEEP) fs.rmSync(workloadDir, { recursive: true, force: true });
else console.log(`Workload kept at ${workloadDir}`);
if (failed > 0) process.exitCode = 1;
