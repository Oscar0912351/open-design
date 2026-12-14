/**
 * Library benchmark in a real headless Chrome over the DevTools protocol.
 *
 *   node dist/scripts/bench-web.js --base=http://127.0.0.1:18991 --runs=3 --label=after
 *
 * Per run: open the gallery at 1280x900, wait for the first tile to paint, scroll
 * to the bottom, type one search, then open the first tile and wait for its dialog
 * to show fields. Reports first-paint time, bytes and requests per phase, the
 * per-reference detail request, decoded vs displayed pixels of the visible tiles,
 * main-thread task time from Performance.getMetrics, frame gaps and CLS.
 *
 * Chromium in headless mode does not emit `longtask` entries, so blocking work is
 * reported as (a) the main-thread TaskDuration delta and (b) frame gaps over 50 ms.
 * No dependencies: Node's global WebSocket talks to Chrome directly.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

type Args = Map<string, string>;
const args: Args = new Map(
  process.argv.slice(2).map((raw) => {
    const [key, value] = raw.replace(/^--/, "").split("=");
    return [key ?? "", value ?? "true"];
  }),
);
const BASE = args.get("base") ?? "http://127.0.0.1:18991";
const RUNS = Number(args.get("runs") ?? 3);
const LABEL = args.get("label") ?? "build";
const PORT = Number(args.get("port") ?? 9333);
const OUT = args.get("out") ?? "";
const QUERY = args.get("query") ?? "minimal ";
const WIDTH = 1280;
const HEIGHT = 900;

const CHROME_CANDIDATES = [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
];

function chromePath(): string {
  const explicit = args.get("chrome") ?? process.env.CHROME_PATH;
  if (explicit) return explicit;
  const found = CHROME_CANDIDATES.find((candidate) => fs.existsSync(candidate));
  if (!found) throw new Error("No Chrome or Edge binary found; pass --chrome=<path>.");
  return found;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const PROBE = `
(() => {
  const probe = { frames: [], shifts: 0, firstTile: null, lcp: null, done: false };
  window.__probe = probe;
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) if (!entry.hadRecentInput) probe.shifts += entry.value;
    }).observe({ entryTypes: ["layout-shift"] });
    new PerformanceObserver((list) => {
      const entries = list.getEntries();
      const last = entries[entries.length - 1];
      if (last) probe.lcp = last.startTime;
    }).observe({ entryTypes: ["largest-contentful-paint"] });
  } catch (error) { /* older engines */ }
  const tick = () => {
    probe.frames.push(performance.now());
    if (!probe.done) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  const waitForTile = () => {
    if (probe.firstTile !== null) return;
    const img = document.querySelector(".grid img");
    if (img && img.complete && img.naturalWidth > 0) {
      const done = () => requestAnimationFrame(() => { if (probe.firstTile === null) probe.firstTile = performance.now(); });
      if (typeof img.decode === "function") img.decode().then(done, done);
      else done();
      return;
    }
    requestAnimationFrame(waitForTile);
  };
  requestAnimationFrame(waitForTile);
})();
`;

type CdpResult = Record<string, unknown>;
type CdpIncoming = {
  id?: number;
  method?: string;
  params?: unknown;
  result?: CdpResult;
  error?: { message?: string };
  sessionId?: string;
};

class Cdp {
  private readonly ws: WebSocket;
  private nextId = 1;
  private readonly pending = new Map<
    number,
    { resolve: (value: CdpResult) => void; reject: (error: Error) => void }
  >();

  readonly ready: Promise<void>;

  constructor(url: string) {
    this.ws = new WebSocket(url);
    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener("open", () => {
        resolve();
      });
      this.ws.addEventListener("error", () => {
        reject(new Error("DevTools socket failed"));
      });
    });
    this.ws.addEventListener("message", (event) => {
      const data = JSON.parse(String(event.data)) as CdpIncoming;
      if (data.id === undefined) return;
      const slot = this.pending.get(data.id);
      if (!slot) return;
      this.pending.delete(data.id);
      if (data.error) slot.reject(new Error(data.error.message ?? "CDP error"));
      else slot.resolve(data.result ?? {});
    });
  }

  send(method: string, params: Record<string, unknown> = {}, sessionId?: string): Promise<CdpResult> {
    const id = this.nextId++;
    const payload: Record<string, unknown> = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify(payload));
    });
  }

  close() {
    this.ws.close();
  }
}

type Browser = {
  cdp: Cdp;
  process: ReturnType<typeof spawn>;
  dir: string;
};

async function launch(): Promise<Browser> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "od-chrome-"));
  const child = spawn(
    chromePath(),
    [
      "--headless=new",
      `--remote-debugging-port=${PORT}`,
      `--user-data-dir=${dir}`,
      `--window-size=${WIDTH},${HEIGHT}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-extensions",
      "--disable-background-networking",
      "--disable-sync",
      "--mute-audio",
      "--hide-scrollbars",
      "--force-device-scale-factor=1",
      "about:blank",
    ],
    { stdio: "ignore" },
  );

  let wsUrl = "";
  for (let attempt = 0; attempt < 100 && !wsUrl; attempt += 1) {
    await sleep(100);
    try {
      const response = await fetch(`http://127.0.0.1:${PORT}/json/version`);
      const info = (await response.json()) as { webSocketDebuggerUrl?: string };
      wsUrl = info.webSocketDebuggerUrl ?? "";
    } catch {
      /* browser still starting */
    }
  }
  if (!wsUrl) throw new Error("Chrome did not expose a DevTools endpoint.");

  const cdp = new Cdp(wsUrl);
  await cdp.ready;
  return { cdp, process: child, dir };
}

async function stop(browser: Browser) {
  browser.cdp.close();
  browser.process.kill();
  await sleep(300);
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      fs.rmSync(browser.dir, { recursive: true, force: true });
      return;
    } catch {
      await sleep(200);
    }
  }
}

type ResourceTiming = {
  name: string;
  initiatorType: string;
  transferSize: number;
  decodedBodySize: number;
  responseEnd: number;
};

type Metrics = Record<string, number>;

type PageState = {
  firstTile: number | null;
  lcp: number | null;
  shifts: number;
  frames: number[];
  marks: Record<string, number>;
  resources: ResourceTiming[];
  nav: { responseEnd: number; domContentLoadedEventEnd: number; loadEventEnd: number };
  tiles: number;
  visible: { tiles: number; decodedPx: number; displayedPx: number };
  results: string;
};

type DetailInfo = {
  ms: number;
  fields: number;
  labels: string[];
  title: string;
  status: string;
  timeout?: boolean;
  designNotes?: boolean;
  related?: number;
  actions?: number;
};

// Opens the first tile and waits until the dialog renders its field list.
const DETAIL_CLICK = `
(async () => {
  const start = performance.now();
  performance.mark("detail-start");
  const button = document.querySelector(".grid article .tile button");
  if (!button) return JSON.stringify({ ms: -1, fields: 0, labels: [], title: "", status: "no tile" });
  button.click();
  const deadline = start + 8000;
  while (performance.now() < deadline) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
    if (document.querySelector("dialog dl")) {
      performance.mark("detail-end");
      const section = document.querySelector("dialog section");
      return JSON.stringify({
        ms: Math.round(performance.now() - start),
        fields: document.querySelectorAll("dialog dl > div").length,
        labels: [...document.querySelectorAll("dialog dt")].map((el) => el.textContent ?? ""),
        title: document.querySelector("dialog h2")?.textContent ?? "",
        status: [...document.querySelectorAll("dialog [role=status]")].map((el) => el.textContent).join(" | "),
        designNotes: !!document.querySelector("dialog .design-notes"),
        related: document.querySelectorAll("dialog .related-list button").length,
        actions: document.querySelectorAll("dialog .tabs a").length,
        text: (section?.textContent ?? "").slice(0, 200),
      });
    }
  }
  return JSON.stringify({
    ms: -1,
    fields: 0,
    labels: [],
    title: document.querySelector("dialog h2")?.textContent ?? "",
    status: (document.querySelector("dialog section")?.textContent ?? "").slice(0, 200),
    timeout: true,
  });
})()
`;

async function evaluate<T>(cdp: Cdp, sessionId: string, expression: string): Promise<T> {
  const result = await cdp.send(
    "Runtime.evaluate",
    { expression, returnByValue: true, awaitPromise: true },
    sessionId,
  );
  const details = result as { result?: { value?: unknown }; exceptionDetails?: { text?: string } };
  if (details.exceptionDetails) throw new Error(details.exceptionDetails.text ?? "evaluate failed");
  return details.result?.value as T;
}

async function metrics(cdp: Cdp, sessionId: string): Promise<Metrics> {
  const result = await cdp.send("Performance.getMetrics", {}, sessionId);
  const list = (result as { metrics?: { name: string; value: number }[] }).metrics ?? [];
  const out: Metrics = {};
  for (const entry of list) out[entry.name] = entry.value;
  return out;
}

const READ_STATE = `
(() => {
  const probe = window.__probe ?? { frames: [], shifts: 0, firstTile: null, lcp: null };
  const marks = {};
  for (const mark of performance.getEntriesByType("mark")) marks[mark.name] = mark.startTime;
  const nav = performance.getEntriesByType("navigation")[0];
  const visible = [...document.querySelectorAll(".grid article")]
    .filter((article) => {
      const rect = article.getBoundingClientRect();
      return rect.bottom > 0 && rect.top < innerHeight;
    })
    .map((article) => article.querySelector("img"))
    .filter((img) => img && img.naturalWidth > 0);
  let decodedPx = 0;
  let displayedPx = 0;
  for (const img of visible) {
    const rect = img.getBoundingClientRect();
    decodedPx += img.naturalWidth * img.naturalHeight;
    displayedPx += Math.max(1, Math.round(rect.width)) * Math.max(1, Math.round(rect.height));
  }
  return JSON.stringify({
    firstTile: probe.firstTile,
    lcp: probe.lcp,
    shifts: probe.shifts,
    frames: probe.frames,
    marks,
    nav: nav ? {
      responseEnd: nav.responseEnd,
      domContentLoadedEventEnd: nav.domContentLoadedEventEnd,
      loadEventEnd: nav.loadEventEnd,
    } : { responseEnd: 0, domContentLoadedEventEnd: 0, loadEventEnd: 0 },
    resources: performance.getEntriesByType("resource").map((entry) => ({
      name: entry.name,
      initiatorType: entry.initiatorType,
      transferSize: entry.transferSize,
      decodedBodySize: entry.decodedBodySize,
      responseEnd: entry.responseEnd,
    })),
    tiles: document.querySelectorAll(".grid article").length,
    visible: { tiles: visible.length, decodedPx, displayedPx },
    results: document.querySelector(".tabs small[aria-live]")?.textContent ?? "",
  });
})()
`;

type Taken = { state: PageState; metrics: Metrics };

async function runOnce(browser: Browser, index: number): Promise<{
  load: Taken;
  afterScroll: Taken;
  afterFilter: Taken;
  afterDetail: Taken;
  detail: DetailInfo;
}> {
  const { cdp } = browser;
  const { targetId } = (await cdp.send("Target.createTarget", { url: "about:blank" })) as {
    targetId: string;
  };
  const { sessionId } = (await cdp.send("Target.attachToTarget", {
    targetId,
    flatten: true,
  })) as { sessionId: string };

  const snapshot = async (): Promise<Taken> => ({
    state: JSON.parse(await evaluate<string>(cdp, sessionId, READ_STATE)) as PageState,
    metrics: await metrics(cdp, sessionId),
  });

  try {
    await cdp.send("Page.enable", {}, sessionId);
    await cdp.send("Runtime.enable", {}, sessionId);
    await cdp.send("Network.enable", {}, sessionId);
    await cdp.send("Network.setCacheDisabled", { cacheDisabled: true }, sessionId);
    const blocked = (args.get("block") ?? "")
      .split(",")
      .map((pattern) => pattern.trim())
      .filter(Boolean);
    if (blocked.length > 0) await cdp.send("Network.setBlockedURLs", { urls: blocked }, sessionId);
    await cdp.send("Performance.enable", {}, sessionId);
    await cdp.send(
      "Emulation.setDeviceMetricsOverride",
      { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: false },
      sessionId,
    );
    await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: PROBE }, sessionId);
    if (args.get("net") === "slow") {
      // 4 Mbit/s down and 70 ms RTT, roughly a normal home connection.
      await cdp.send(
        "Network.emulateNetworkConditions",
        {
          offline: false,
          latency: 70,
          downloadThroughput: (4 * 1024 * 1024) / 8,
          uploadThroughput: 1024 * 1024 / 8,
          connectionType: "cellular4g",
        },
        sessionId,
      );
    }

    const baseline = await metrics(cdp, sessionId);
    await cdp.send("Page.navigate", { url: `${BASE}/#library` }, sessionId);

    const waitMs = Number(args.get("wait") ?? 20_000);
    const deadline = Date.now() + waitMs;
    let painted = false;
    while (Date.now() < deadline) {
      await sleep(100);
      const first = await evaluate<number | null>(cdp, sessionId, "window.__probe?.firstTile ?? null");
      if (first !== null) {
        painted = true;
        break;
      }
    }
    if (!painted) console.log(`  run ${index + 1}: no tile painted within ${waitMs} ms`);
    await sleep(500);
    await evaluate(cdp, sessionId, "performance.mark('load-end')");
    const load = await snapshot();
    // The baseline only exists before the first snapshot; fold it in afterwards.
    load.metrics = { ...load.metrics, __baselineTask: baseline.TaskDuration ?? 0, __baselineScript: baseline.ScriptDuration ?? 0 };

    const skip = (args.get("skip") ?? "").split(",");
    const idle: DetailInfo = { ms: -1, fields: 0, labels: [], title: "", status: "" };
    if (skip.includes("scroll")) {
      await evaluate(cdp, sessionId, "window.__probe.done = true;");
      return { load, afterScroll: load, afterFilter: load, afterDetail: load, detail: idle };
    }

    // Scroll the whole gallery in viewport steps, then let lazy images settle.
    await evaluate(cdp, sessionId, "performance.mark('scroll-start')");
    const beforeScroll = await metrics(cdp, sessionId);
    await evaluate(
      cdp,
      sessionId,
      `(async () => {
        const step = innerHeight * 0.8;
        for (let y = 0; y < document.body.scrollHeight; y += step) {
          window.scrollTo(0, y);
          await new Promise((resolve) => setTimeout(resolve, 120));
        }
        window.scrollTo(0, document.body.scrollHeight);
        await new Promise((resolve) => setTimeout(resolve, 1500));
        window.scrollTo(0, 0);
        await new Promise((resolve) => setTimeout(resolve, 400));
        return document.body.scrollHeight;
      })()`,
    );
    await evaluate(cdp, sessionId, "performance.mark('scroll-end')");
    const afterScroll = await snapshot();
    afterScroll.metrics = { ...afterScroll.metrics, __baselineTask: beforeScroll.TaskDuration ?? 0, __baselineScript: beforeScroll.ScriptDuration ?? 0 };

    if (skip.includes("filter")) {
      await evaluate(cdp, sessionId, "window.__probe.done = true;");
      return { load, afterScroll, afterFilter: afterScroll, afterDetail: afterScroll, detail: idle };
    }

    // One search interaction: one key press per character, then let the grid settle.
    await evaluate(cdp, sessionId, "performance.mark('filter-start')");
    const beforeFilter = await metrics(cdp, sessionId);
    await evaluate(
      cdp,
      sessionId,
      `(() => {
        const input = document.querySelector('.filters input[type="search"]');
        if (!input) throw new Error("search input missing");
        input.focus();
        input.value = "";
        input.dispatchEvent(new Event("input", { bubbles: true }));
        return true;
      })()`,
    );
    for (const char of QUERY) {
      await cdp.send("Input.insertText", { text: char }, sessionId);
      await sleep(70);
    }
    await sleep(1200);
    await evaluate(cdp, sessionId, "performance.mark('filter-end');");
    const afterFilter = await snapshot();
    afterFilter.metrics = { ...afterFilter.metrics, __baselineTask: beforeFilter.TaskDuration ?? 0, __baselineScript: beforeFilter.ScriptDuration ?? 0 };

    // Open one tile. The dialog asks for that reference's full record now, not
    // during the first screen.
    const beforeDetail = await metrics(cdp, sessionId);
    const detail = JSON.parse(await evaluate<string>(cdp, sessionId, DETAIL_CLICK)) as DetailInfo;
    await sleep(300);
    await evaluate(cdp, sessionId, "window.__probe.done = true;");
    const afterDetail = await snapshot();
    afterDetail.metrics = { ...afterDetail.metrics, __baselineTask: beforeDetail.TaskDuration ?? 0, __baselineScript: beforeDetail.ScriptDuration ?? 0 };
    const shot = args.get("shot");
    if (shot && index === RUNS - 1) {
      const png = (await cdp.send("Page.captureScreenshot", { format: "png" }, sessionId)) as {
        data?: string;
      };
      if (png.data) fs.writeFileSync(shot, Buffer.from(png.data, "base64"));
    }

    console.log(
      `  run ${index + 1}: first tile ${Math.round(load.state.firstTile ?? -1)} ms, ${load.state.tiles} tiles, search "${afterFilter.state.results.trim()}", dialog ${detail.ms} ms with ${detail.fields} fields`,
    );
    return { load, afterScroll, afterFilter, afterDetail, detail };
  } finally {
    await cdp.send("Target.closeTarget", { targetId });
  }
}

type PhaseStats = {
  taskMs: number;
  scriptMs: number;
  requests: number;
  bytes: number;
  apiBytes: number;
  detailBytes: number;
  imageBytes: number;
  textBytes: number;
  gapCount: number;
  gapMs: number;
  worstGapMs: number;
};

function bucketOf(name: string): "api" | "detail" | "image" | "text" {
  if (/\/api\/samples(?:\?|$)/.test(name)) return "api";
  // One full record: /api/samples/<id> with no view segment after it.
  if (/\/api\/samples\/[^/?]+$/.test(name)) return "detail";
  if (/\/api\/samples\//.test(name)) return "image";
  return "text";
}

function frameGaps(frames: number[], from: number, to: number): { count: number; total: number; worst: number } {
  const inside = frames.filter((time) => time >= from && time <= to);
  let count = 0;
  let total = 0;
  let worst = 0;
  for (let index = 1; index < inside.length; index += 1) {
    const gap = (inside[index] ?? 0) - (inside[index - 1] ?? 0);
    if (gap > 50) {
      count += 1;
      total += gap;
      worst = Math.max(worst, gap);
    }
  }
  return { count, total, worst };
}

function phaseStats(taken: Taken, from: number, to: number): PhaseStats {
  const state = taken.state;
  const resources = state.resources.filter(
    (resource) => resource.responseEnd >= from && resource.responseEnd < to,
  );
  const gaps = frameGaps(state.frames, from, to);
  const sum = (bucket: "api" | "detail" | "image" | "text") =>
    resources
      .filter((resource) => bucketOf(resource.name) === bucket)
      .reduce((total, resource) => total + resource.transferSize, 0);
  return {
    taskMs: Math.round(
      ((taken.metrics.TaskDuration ?? 0) - (taken.metrics.__baselineTask ?? 0)) * 1000,
    ),
    scriptMs: Math.round(
      ((taken.metrics.ScriptDuration ?? 0) - (taken.metrics.__baselineScript ?? 0)) * 1000,
    ),
    requests: resources.length,
    bytes: resources.reduce((total, resource) => total + resource.transferSize, 0),
    apiBytes: sum("api"),
    detailBytes: sum("detail"),
    imageBytes: sum("image"),
    textBytes: sum("text"),
    gapCount: gaps.count,
    gapMs: Math.round(gaps.total),
    worstGapMs: Math.round(gaps.worst),
  };
}

const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  if (sorted.length === 0) return 0;
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? (sorted[middle] ?? 0) : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
};

type RunSummary = {
  firstTile: number;
  lcp: number;
  load: number;
  firstScreen: PhaseStats;
  scroll: PhaseStats;
  filter: PhaseStats;
  detail: PhaseStats;
  detailMs: number;
  detailFields: number;
  detailLabels: string[];
  detailStatus: string;
  cls: number;
  tiles: number;
  visibleTiles: number;
  decodedMpx: number;
  displayedMpx: number;
  results: string;
};

function summarize(run: {
  load: Taken;
  afterScroll: Taken;
  afterFilter: Taken;
  afterDetail: Taken;
  detail: DetailInfo;
}): RunSummary {
  // The last snapshot carries every mark, including the dialog phase.
  const marks = run.afterDetail.state.marks;
  const loadEnd = marks["load-end"] ?? run.load.state.firstTile ?? 0;
  const scrollStart = marks["scroll-start"] ?? loadEnd;
  const scrollEnd = marks["scroll-end"] ?? scrollStart;
  const filterStart = marks["filter-start"] ?? scrollEnd;
  const filterEnd = marks["filter-end"] ?? filterStart;
  const detailStart = marks["detail-start"] ?? filterEnd;
  const detailEnd = marks["detail-end"] ?? detailStart;
  return {
    firstTile: Math.round(run.load.state.firstTile ?? -1),
    lcp: Math.round(run.load.state.lcp ?? -1),
    load: Math.round(run.load.state.nav.loadEventEnd),
    firstScreen: phaseStats(run.load, 0, loadEnd),
    scroll: phaseStats(run.afterScroll, scrollStart, scrollEnd),
    filter: phaseStats(run.afterFilter, filterStart, filterEnd),
    detail: phaseStats(run.afterDetail, detailStart, detailEnd),
    detailMs: run.detail.ms,
    detailFields: run.detail.fields,
    detailLabels: run.detail.labels,
    detailStatus: run.detail.status.trim(),
    cls: Math.round(run.load.state.shifts * 1000) / 1000,
    tiles: run.load.state.tiles,
    visibleTiles: run.load.state.visible.tiles,
    decodedMpx: Math.round((run.load.state.visible.decodedPx / 1e6) * 10) / 10,
    displayedMpx: Math.round((run.load.state.visible.displayedPx / 1e6) * 10) / 10,
    results: run.afterFilter.state.results.trim(),
  };
}

async function main() {
  const browser = await launch();
  const runs: RunSummary[] = [];
  try {
    for (let index = 0; index < RUNS; index += 1) {
      const raw = await runOnce(browser, index);
      if (index === RUNS - 1 && args.get("dump") === "true") {
        for (const resource of raw.afterFilter.state.resources) {
          console.log(
            String(resource.transferSize).padStart(8),
            String(Math.round(resource.responseEnd)).padStart(6),
            resource.initiatorType.padEnd(10),
            resource.name.replace(BASE, ""),
          );
        }
      }
      runs.push(summarize(raw));
    }
  } finally {
    await stop(browser);
  }

  const pick = (values: number[]) => Math.round(median(values));
  const summary = {
    label: LABEL,
    base: BASE,
    runs: RUNS,
    viewport: `${WIDTH}x${HEIGHT}`,
    query: QUERY,
    median: {
      firstTileMs: pick(runs.map((run) => run.firstTile)),
      lcpMs: pick(runs.map((run) => run.lcp)),
      loadMs: pick(runs.map((run) => run.load)),
      firstScreenBytes: pick(runs.map((run) => run.firstScreen.bytes)),
      firstScreenApiBytes: pick(runs.map((run) => run.firstScreen.apiBytes)),
      firstScreenImageBytes: pick(runs.map((run) => run.firstScreen.imageBytes)),
      firstScreenTextBytes: pick(runs.map((run) => run.firstScreen.textBytes)),
      firstScreenRequests: pick(runs.map((run) => run.firstScreen.requests)),
      firstScreenTaskMs: pick(runs.map((run) => run.firstScreen.taskMs)),
      firstScreenScriptMs: pick(runs.map((run) => run.firstScreen.scriptMs)),
      firstScreenGapMs: pick(runs.map((run) => run.firstScreen.gapMs)),
      firstScreenWorstGapMs: pick(runs.map((run) => run.firstScreen.worstGapMs)),
      scrollBytes: pick(runs.map((run) => run.scroll.bytes)),
      scrollTaskMs: pick(runs.map((run) => run.scroll.taskMs)),
      scrollGapMs: pick(runs.map((run) => run.scroll.gapMs)),
      scrollWorstGapMs: pick(runs.map((run) => run.scroll.worstGapMs)),
      filterTaskMs: pick(runs.map((run) => run.filter.taskMs)),
      filterGapMs: pick(runs.map((run) => run.filter.gapMs)),
      filterWorstGapMs: pick(runs.map((run) => run.filter.worstGapMs)),
      detailMs: pick(runs.map((run) => run.detailMs)),
      detailRequests: pick(runs.map((run) => run.detail.requests)),
      detailJsonBytes: pick(runs.map((run) => run.detail.detailBytes)),
      detailImageBytes: pick(runs.map((run) => run.detail.imageBytes)),
      detailTaskMs: pick(runs.map((run) => run.detail.taskMs)),
      detailWorstGapMs: pick(runs.map((run) => run.detail.worstGapMs)),
      detailFields: pick(runs.map((run) => run.detailFields)),
      detailLabels: runs[runs.length - 1]?.detailLabels ?? [],
      detailStatus: runs[runs.length - 1]?.detailStatus ?? "",
      cls: Math.round(median(runs.map((run) => run.cls)) * 1000) / 1000,
      decodedMpx: Math.round(median(runs.map((run) => run.decodedMpx)) * 10) / 10,
      displayedMpx: Math.round(median(runs.map((run) => run.displayedMpx)) * 10) / 10,
      tiles: pick(runs.map((run) => run.tiles)),
      visibleTiles: pick(runs.map((run) => run.visibleTiles)),
    },
    perRun: runs,
  };

  console.log(`\n=== ${LABEL} (${BASE}) ${RUNS} runs at ${WIDTH}x${HEIGHT} ===`);
  console.table(
    runs.map((run) => ({
      "first tile ms": run.firstTile,
      "LCP ms": run.lcp,
      "first screen KB": Math.round(run.firstScreen.bytes / 1024),
      requests: run.firstScreen.requests,
      "load task ms": run.firstScreen.taskMs,
      "load worst gap ms": run.firstScreen.worstGapMs,
      "scroll KB": Math.round(run.scroll.bytes / 1024),
      "scroll task ms": run.scroll.taskMs,
      "scroll worst gap ms": run.scroll.worstGapMs,
      "filter task ms": run.filter.taskMs,
      "filter worst gap ms": run.filter.worstGapMs,
      "dialog ms": run.detailMs,
      "detail JSON B": run.detail.detailBytes,
      "dialog fields": run.detailFields,
      CLS: run.cls,
      "decoded Mpx": run.decodedMpx,
      "shown Mpx": run.displayedMpx,
    })),
  );
  console.log(
    `median: first tile ${summary.median.firstTileMs} ms · LCP ${summary.median.lcpMs} ms · first screen ${Math.round(summary.median.firstScreenBytes / 1024)} KB in ${summary.median.firstScreenRequests} requests (api ${Math.round(summary.median.firstScreenApiBytes / 1024)}, images ${Math.round(summary.median.firstScreenImageBytes / 1024)}, text ${Math.round(summary.median.firstScreenTextBytes / 1024)}) · load task ${summary.median.firstScreenTaskMs} ms (worst gap ${summary.median.firstScreenWorstGapMs} ms) · scroll ${summary.median.scrollTaskMs} ms (worst gap ${summary.median.scrollWorstGapMs} ms) · filter ${summary.median.filterTaskMs} ms (worst gap ${summary.median.filterWorstGapMs} ms) · dialog ${summary.median.detailMs} ms with ${summary.median.detailFields} fields (detail ${summary.median.detailJsonBytes} B, image ${Math.round(summary.median.detailImageBytes / 1024)} KB) · decoded ${summary.median.decodedMpx} Mpx vs shown ${summary.median.displayedMpx} Mpx · CLS ${summary.median.cls}`,
  );

  console.log(
    `dialog: ${summary.median.detailFields} fields [${summary.median.detailLabels.join(", ")}] status "${summary.median.detailStatus}"`,
  );

  if (OUT) {
    fs.mkdirSync(path.dirname(OUT), { recursive: true });
    fs.writeFileSync(OUT, JSON.stringify(summary, null, 2));
    console.log(`wrote ${OUT}`);
  }
}

await main();
