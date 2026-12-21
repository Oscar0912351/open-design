/**
 * Cross-language search benchmark port (TypeScript / Node / Bun).
 * Reads the generated workload (records.tsv + queries.tsv) and runs the same
 * ranking hot path as src/catalog/search.ts over fixtures/pages.json.
 *
 *   node --import tsx scripts/langs/search-bench.ts --workload=<dir> --iters=2
 *   bun scripts/langs/search-bench.ts --workload=<dir> --iters=2
 */
import fs from "node:fs";
import path from "node:path";
import { performance } from "node:perf_hooks";

const FUNCTION_WORDS = new Set([
  "loader", "line-item", "payout", "sankey", "forecast", "conversation",
  "contact", "receipt", "order-confirmation", "testimonial", "timeline", "comparison",
  "toast", "command", "accordion", "breadcrumb", "dropdown", "picker", "carousel", "player",
  "map", "progress", "spinner", "gallery", "itinerary", "suggestion", "credit", "stacked",
  "cta", "theme-switch", "toggle", "password-reset", "invite", "upload", "permission-denied",
  "change-plan", "subscription", "order-tracking", "booking",
  "dashboard", "login", "invoice", "table", "pricing", "faq", "sidebar", "checkout",
  "onboarding", "setting", "calendar", "form", "navigation", "footer", "hero", "chart",
  "payment", "transfer", "order-summary", "workspace", "inbox", "issue-detail", "project-management", "pipeline", "otp", "audit-log",
  "workflow", "kanban", "signup", "invoice-list", "empty-state", "file-manager", "date-picker", "date-range-picker", "search-result",
]);

const SYNONYMS: Record<string, string[]> = {
  elegant: ["luxury"], premium: ["luxury"], luxurious: ["luxury"], exclusive: ["luxury"], upscale: ["luxury"],
  clean: ["minimal"], minimalist: ["minimal"], minimalistic: ["minimal"], simple: ["minimal"],
  frosted: ["glassmorphism"], glass: ["glassmorphism"], glow: ["neon-glow"],
  "3d": ["3d-render"], render: ["3d-render"], noise: ["grain-texture"], grain: ["grain-texture"], grainy: ["grain-texture"],
  saas: ["productivity", "developer-tool", "ai-product"], portfolio: ["agency"], studio: ["agency"],
  shop: ["ecommerce"], store: ["ecommerce"], commerce: ["ecommerce"], fashion: ["ecommerce"],
  finance: ["fintech"], bank: ["banking"], banking: ["bank"], web3: ["crypto"], blockchain: ["crypto"],
  ai: ["ai-product"], dev: ["developer-tool"], developer: ["developer-tool"], devtool: ["developer-tool", "developer"],
  graph: ["data-viz", "chart"], landing: ["website", "landing-page"], typography: ["type"], font: ["type"],
  serif: ["serif-type"], mono: ["mono-type"], monospace: ["mono-type"], animation: ["motion"], animated: ["motion"],
  moving: ["motion"], interior: ["architecture"], bento: ["bento-grid"], scifi: ["futuristic"], "sci-fi": ["futuristic"],
  techy: ["futuristic"], vintage: ["retro"], y2k: ["retro"], fun: ["playful"], colorful: ["playful"], colourful: ["playful"],
  moody: ["cinematic"], atmospheric: ["cinematic"], photo: ["photography"], photos: ["photography"],
  illustrated: ["illustration"], doodle: ["hand-drawn"],
};

const LABEL_ONLY_EXTRA = new Set(["restaurant", "magazine", "analytics", "data", "bank", "banking", "transaction", "transactions", "support", "billing"]);

const enum Special {
  None = 0,
  Viewport = 1,
  Theme = 2,
  Login = 3,
  Chat = 4,
  Kind = 5,
  FileManager = 6,
  InvoiceList = 7,
  White = 8,
  Animated = 9,
  Motion = 10,
  Dashboard = 11,
}

type Desc = { term: string; singular: string; synonyms: string[]; labelOnly: boolean; special: Special };
type Rec = {
  id: string;
  normTitle: string;
  lowerTitle: string;
  kind: string;
  viewport: string;
  theme: string;
  motion: boolean;
  selection: string;
  quality: number;
  sourceId: string;
  loginTag: boolean;
  tagsLower: Set<string>;
  labels: Set<string>;
  words: Set<string>;
  primary: Set<string>;
};
type Query = {
  raw: string;
  normalized: string;
  terms: string[];
  termDescs: Desc[];
  excludedDescs: Desc[];
  phrase: string;
  subjectIdx: number[];
  requiredIdx: number[];
};

function singular(token: string): string {
  return token.length > 3 && token.endsWith("s") && !token.endsWith("ss") && !token.endsWith("as") ? token.slice(0, -1) : token;
}

function describe(term: string): Desc {
  const key = singular(term);
  let special = Special.None;
  if (term === "mobile" || term === "desktop") special = Special.Viewport;
  else if (term === "dark" || term === "light") special = Special.Theme;
  else if (term === "login") special = Special.Login;
  else if (term === "chat" || term === "message") special = Special.Chat;
  else if (term === "map" || term === "website") special = Special.Kind;
  else if (term === "file-manager") special = Special.FileManager;
  else if (term === "invoice-list") special = Special.InvoiceList;
  else if (term === "white") special = Special.White;
  else if (term === "animated" || term === "animation") special = Special.Animated;
  else if (term === "motion") special = Special.Motion;
  else if (term === "dashboard" || term === "dashboards") special = Special.Dashboard;
  else if (term === "hero" || term === "footer" || term === "pricing") special = Special.Kind;
  const labelOnly = special === Special.None && (FUNCTION_WORDS.has(key) || LABEL_ONLY_EXTRA.has(term));
  return {
    term,
    singular: key,
    synonyms: Object.hasOwn(SYNONYMS, key) ? (SYNONYMS[key] ?? []) : [],
    labelOnly,
    special,
  };
}

function hasVocab(set: Set<string>, desc: Desc): boolean {
  if (set.has(desc.term) || set.has(desc.singular)) return true;
  for (const alt of desc.synonyms) if (set.has(alt)) return true;
  return false;
}

function matches(rec: Rec, desc: Desc): boolean {
  switch (desc.special) {
    case Special.Viewport: return rec.viewport === desc.term;
    case Special.Theme: return rec.theme === desc.term;
    case Special.Login: return rec.loginTag || rec.kind === "login";
    case Special.Chat: return rec.labels.has("chat") || rec.labels.has("message");
    case Special.Kind: return rec.kind === desc.term;
    case Special.FileManager: return rec.labels.has("file-manager") || rec.labels.has("file-management");
    case Special.InvoiceList: return rec.labels.has("invoice") && rec.labels.has("list");
    case Special.White: return rec.theme === "light" && rec.words.has("white");
    case Special.Animated: return rec.motion;
    case Special.Motion: return rec.motion || rec.words.has("motion");
    case Special.Dashboard: return rec.kind === "dashboard" || (rec.kind === "interface" && rec.labels.has("dashboard"));
    default: return hasVocab(desc.labelOnly ? rec.labels : rec.words, desc);
  }
}

function toSet(value: string): Set<string> {
  return value === "" ? new Set() : new Set(value.split("\u001f"));
}

function load(workload: string) {
  const recordLines = fs.readFileSync(path.join(workload, "records.tsv"), "utf8").split("\n").filter((line) => line.length > 0);
  const records: Rec[] = recordLines.map((line) => {
    const cols = line.split("\t");
    if (cols.length !== 15) throw new Error(`records.tsv: expected 15 columns, got ${cols.length}`);
    return {
      id: cols[0] ?? "",
      normTitle: cols[1] ?? "",
      lowerTitle: cols[2] ?? "",
      kind: cols[3] ?? "",
      viewport: cols[4] ?? "",
      theme: cols[5] ?? "",
      motion: cols[6] === "1",
      selection: cols[7] ?? "",
      quality: cols[8] === "" ? 50 : Number(cols[8]),
      sourceId: cols[9] ?? "",
      loginTag: cols[10] === "1",
      tagsLower: toSet(cols[11] ?? ""),
      labels: toSet(cols[12] ?? ""),
      words: toSet(cols[13] ?? ""),
      primary: toSet(cols[14] ?? ""),
    };
  });
  const splitWords = (value: string) => (value === "" ? [] : value.split(" ").filter(Boolean));
  const queryLines = fs.readFileSync(path.join(workload, "queries.tsv"), "utf8").split("\n").filter((line) => line.length > 0);
  const queries: Query[] = queryLines.map((line) => {
    const cols = line.split("\t");
    if (cols.length !== 8) throw new Error(`queries.tsv: expected 8 columns, got ${cols.length}`);
    const terms = splitWords(cols[3] ?? "");
    const termDescs = terms.map(describe);
    const indexOf = new Map(terms.map((term, i) => [term, i]));
    const required = splitWords(cols[7] ?? "");
    return {
      raw: cols[1] ?? "",
      normalized: cols[2] ?? "",
      terms,
      termDescs,
      excludedDescs: splitWords(cols[4] ?? "").map(describe),
      phrase: cols[5] ?? "",
      subjectIdx: splitWords(cols[6] ?? "").flatMap((term) => {
        const idx = indexOf.get(term);
        return idx === undefined ? [] : [idx];
      }),
      requiredIdx: required.flatMap((term) => {
        const idx = indexOf.get(term);
        return idx === undefined ? [-1] : [idx];
      }),
    };
  });
  return { records, queries };
}

function cmpStr(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

type Entry = { rec: Rec; score: number };

function evaluate(queries: Query[], records: Rec[]): string[] {
  const results: string[] = [];
  for (const q of queries) {
    const out: Entry[] = [];
    for (const rec of records) {
      if (q.excludedDescs.length > 0) {
        let excludedHit = false;
        for (const desc of q.excludedDescs) {
          if (matches(rec, desc)) { excludedHit = true; break; }
        }
        if (excludedHit) continue;
      }
      let rank: number | null;
      if (rec.id === q.normalized || (q.terms.length === 1 && rec.kind === q.terms[0]) || rec.lowerTitle === q.normalized) {
        rank = 0;
      } else if (q.terms.length === 0) {
        rank = q.excludedDescs.length > 0 || q.normalized === "" ? 0 : rec.lowerTitle.includes(q.normalized) ? 1 : null;
      } else {
        const hits: number[] = [];
        const hitFlags = new Set<number>();
        for (let i = 0; i < q.termDescs.length; i += 1) {
          const desc = q.termDescs[i];
          if (desc && matches(rec, desc)) {
            hits.push(i);
            hitFlags.add(i);
          }
        }
        let ok = true;
        for (const idx of q.requiredIdx) {
          if (idx < 0 || !hitFlags.has(idx)) { ok = false; break; }
        }
        if (!ok) continue;
        if (q.subjectIdx.length > 0 && !q.subjectIdx.some((idx) => hitFlags.has(idx))) continue;
        const missing = q.terms.length - hits.length;
        if (missing > Math.floor(q.terms.length / 2)) continue;
        let primaryHits = 0;
        for (const idx of hits) {
          const term = q.terms[idx];
          const desc = q.termDescs[idx];
          if (!term || !desc) continue;
          if (term === "dark" || term === "light" || term === "mobile" || term === "desktop") continue;
          if (hasVocab(rec.primary, desc)) primaryHits += 1;
        }
        if (missing > 0) {
          rank = 3 + missing + (hits.length - primaryHits) / q.terms.length;
        } else if (rec.lowerTitle === q.phrase) {
          rank = 0;
        } else if (rec.lowerTitle.includes(q.phrase) || rec.tagsLower.has(q.phrase)) {
          rank = 1;
        } else {
          rank = 2 + (hits.length - primaryHits) / hits.length;
        }
      }
      if (rank === null) continue;
      const tier = rec.selection === "featured" ? 0 : rec.selection === "" ? 1 : 2;
      const score = Math.round(rank * 1000) + tier * 100 + (100 - rec.quality);
      out.push({ rec, score });
    }
    out.sort((a, b) => a.score - b.score || cmpStr(a.rec.normTitle, b.rec.normTitle) || cmpStr(a.rec.id, b.rec.id));
    if (q.normalized !== "") {
      const seen = new Set<string>();
      for (const entry of out) {
        const source = entry.rec.sourceId || entry.rec.id;
        if (seen.has(source)) entry.score += 100_000;
        seen.add(source);
      }
      out.sort((a, b) => a.score - b.score || cmpStr(a.rec.normTitle, b.rec.normTitle) || cmpStr(a.rec.id, b.rec.id));
    }
    const ids = out.slice(0, 6).map((entry) => entry.rec.id);
    results.push(`${out.length}:${ids.join(",")}`);
  }
  return results;
}

function fnv1a(lines: string[]): string {
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  for (const line of lines) {
    const bytes = Buffer.from(`${line}\n`, "utf8");
    for (const byte of bytes) {
      hash ^= BigInt(byte);
      hash = (hash * prime) & mask;
    }
  }
  return hash.toString(16).padStart(16, "0");
}

function percentile(sorted: number[], fraction: number): number {
  if (sorted.length === 0) return 0;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(fraction * sorted.length) - 1));
  return sorted[index] ?? 0;
}

function main() {
  const workloadArg = process.argv.find((arg) => arg.startsWith("--workload="));
  const itersArg = process.argv.find((arg) => arg.startsWith("--iters="));
  const repeatArg = process.argv.find((arg) => arg.startsWith("--repeat="));
  const workload = workloadArg?.slice("--workload=".length);
  if (!workload) throw new Error("Pass --workload=<dir>");
  const iters = Math.max(1, Number(itersArg?.slice("--iters=".length) ?? 2));
  const repeat = Math.max(1, Number(repeatArg?.slice("--repeat=".length) ?? 3));

  const loadStart = performance.now();
  const { records, queries } = load(workload);
  const loadMs = performance.now() - loadStart;

  // Cold pass (first touch), also the reference result set for determinism checks.
  const coldStart = performance.now();
  const expected = evaluate(queries, records);
  const coldMs = performance.now() - coldStart;

  const samples: number[] = [];
  let deterministic = true;
  for (let iter = 0; iter < iters; iter += 1) {
    for (let i = 0; i < queries.length; i += 1) {
      const q = queries[i];
      if (!q) continue;
      const start = performance.now();
      let result = "";
      for (let r = 0; r < repeat; r += 1) result = evaluate([q], records)[0] ?? "";
      samples.push((performance.now() - start) / repeat);
      if (result !== expected[i]) deterministic = false;
    }
  }
  const warmTotal = samples.reduce((total, value) => total + value, 0);
  const sorted = [...samples].sort((a, b) => a - b);
  const round = (value: number) => Math.round(value * 1000) / 1000;
  const mean = samples.length > 0 ? warmTotal / samples.length : 0;
  const output = {
    language: "TypeScript",
    loadMs: round(loadMs),
    records: records.length,
    queries: queries.length,
    iters,
    coldMeanMs: round(coldMs / Math.max(1, queries.length)),
    meanMs: round(mean),
    p50Ms: round(percentile(sorted, 0.5)),
    p95Ms: round(percentile(sorted, 0.95)),
    minMs: round(sorted[0] ?? 0),
    maxMs: round(sorted[sorted.length - 1] ?? 0),
    warmTotalMs: round(warmTotal),
    qps: warmTotal > 0 ? round((samples.length / warmTotal) * 1000) : 0,
    deterministic,
    digest: fnv1a(expected),
    results: expected,
  };
  process.stdout.write(`${JSON.stringify(output)}\n`);
}

main();
