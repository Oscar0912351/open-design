import path from "node:path";
import sharp from "sharp";
import { expect, it } from "vitest";
import { briefs, queries } from "../../scripts/curation-cases.js";
import { browseCatalog } from "../../src/catalog/browse.js";
import { suggestDirections } from "../../src/catalog/directions.js";
import { inspectElements } from "../../src/catalog/inspect.js";
import { ManifestCatalogRepository } from "../../src/catalog/manifestAdapter.js";

const repo = await ManifestCatalogRepository.fromFile(path.resolve("fixtures/pages.json"));

it("keeps explicit constraints across all seeds and neighbours in the review briefs", () => {
  for (const input of briefs) {
    const result = suggestDirections(repo, input);
    expect(result.status, input.brief).not.toBe("invalid_input");
    const records = result.records.flat();
    expect(new Set(records.map((row) => row.source.id)).size).toBe(records.length);
    for (const record of records) {
      expect(record.kind).toBe(input.kind ?? result.kind);
      if (input.theme) expect(record.design?.theme).toBe(input.theme);
      if (/mobil/.test(input.brief)) expect(record.viewport).toBe("mobile");
      expect([undefined, "featured"]).toContain(record.selection);
    }
  }
  const sparse = suggestDirections(repo, briefs[0]);
  expect(sparse.status).toBe("ok");
  expect(sparse.briefMatched).toBe(false);
  expect(sparse.directions[0]?.missing).toContain("transactions");
  expect(suggestDirections(repo, { brief: "dark dashboard", kind: "dashboard" }).briefMatched).toBe(false);
  const faq = suggestDirections(repo, { brief: "simple FAQ", kind: "faq", selection: "featured" });
  expect(faq.records[0]).toHaveLength(1);
});

it("respects language, negative terms and explicit device constraints", () => {
  const dark = browseCatalog(repo, { query: "mørkt dashboard uden animationer" });
  expect(dark.status).toBe("ok");
  expect(dark.records.every((item) => item.design?.theme === "dark" && !item.motionPath)).toBe(true);
  const result = suggestDirections(repo, { brief: "lys hjemmeside uden gradienter", viewport: "desktop" });
  expect(result.status).toBe("ok");
  for (const item of result.records.flat()) {
    expect(item.viewport).toBe("desktop");
    expect(item.design?.theme).toBe("light");
    expect(item.design?.traits).not.toContain("gradient");
  }
  expect(suggestDirections(repo, { brief: "mobile banking", kind: "dashboard", viewport: "mobile" }).status).toBe("empty");
});

it("diversifies searches, requires the requested function and exposes real gaps", () => {
  for (const query of queries) {
    const result = browseCatalog(repo, { query });
    expect(result.status).not.toBe("invalid_input");
    expect(new Set(result.records.map((item) => item.source.id)).size, query).toBe(result.items.length);
  }
  const dashboards = browseCatalog(repo, { query: "clean dashboard" });
  expect(dashboards.items[0]?.selection).toBe("featured");
  expect(dashboards.items.every((item) => ["dashboard", "interface"].includes(item.kind))).toBe(true);
  expect(browseCatalog(repo, { query: "login form" }).items[0]?.title).toMatch(/login|sign.in/i);
  expect(browseCatalog(repo, { query: "mobile travel calendar" }).status).toBe("empty");
  expect(browseCatalog(repo, { query: "clean fintech dashboard with transactions and filters" }).status).toBe("empty");
  expect(browseCatalog(repo, { kind: "footer" }).items.some((item) => item.id === "site-figma-footer")).toBe(true);
});

it("finds the reviewed patterns in both languages and keeps them distinct", () => {
  for (const [english, danish, tag] of [
    ["mobile banking", "mobilbank", "banking"],
    ["search results", "søgeresultater", "search-results"],
    ["invoice table", "fakturatabel", "invoice"],
  ] as const) {
    const result = browseCatalog(repo, { query: english });
    expect(result.total).toBeGreaterThanOrEqual(2);
    expect(browseCatalog(repo, { query: danish }).items).toEqual(result.items);
    for (const record of result.records) {
      expect(record.tags).toContain(tag);
      if (tag === "invoice") expect(record.kind).toBe("table");
      if (tag === "banking") expect(record.viewport).toBe("mobile");
    }
  }
  const ranges = browseCatalog(repo, { query: "date range picker" });
  expect(ranges.items[0]?.id).toBe("in-1-30");
  expect(ranges.records.every((record) => record.tags.includes("date-range-picker"))).toBe(true);
  expect(repo.getAllowedElementById("af-date-range-picker")).toBeUndefined();
  expect(browseCatalog(repo, { query: "invoice list" }).items[0]?.id).toBe("dd-overdue-invoices-sheet-that-sends-reminders");
  expect(browseCatalog(repo, { query: "login" }).items.map((item) => item.id))
    .not.toContain("dd-glass-agreement-card-you-sign-in-place");
  expect(browseCatalog(repo, { query: "login form" }).items.map((item) => item.id))
    .not.toContain("dd-sign-in-that-deals-out-your-projects");
});

it("infers patterns from the brief, preserves explicit kinds and skips unrelated neighbours", () => {
  for (const [brief, kind] of [
    ["lys mobilbank med kontooversigt", "interface"],
    ["dark mobile banking", "interface"],
    ["invoice table", "table"],
    ["søgeresultater", "input"],
    ["date range picker", "calendar"],
    ["clean dashboard", "dashboard"],
    ["clean saas landing page", "website"],
  ] as const) {
    const result = suggestDirections(repo, { brief });
    expect(result, brief).toMatchObject({ status: "ok", kind, briefMatched: true });
    expect(result.records.flat().every((item) => item.kind === kind)).toBe(true);
  }
  const empty = suggestDirections(repo, { brief: "ecommerce checkout", kind: "website", theme: "light" });
  expect(empty).toMatchObject({ status: "empty", kind: "website", records: [] });
  const result = suggestDirections(repo, { brief: "analytics dashboard" });
  expect(result.records.some((row) => row.length > 1)).toBe(true);
  for (const item of result.records.flat()) {
    expect([item.title, ...item.tags].join(" ")).toMatch(/analytics/i);
  }
  expect(browseCatalog(repo, { like: "lp-steep-app-overview", kind: "dashboard" }).items.map((item) => item.id))
    .toContain("lp-mollie-com-revenue");
});

it("keeps curated and alternate browsing separate across pagination and direct inspection", async () => {
  const page = browseCatalog(repo, { selection: "featured", mode: "elements" });
  expect(page.items.every((item) => item.selection === "featured" && item.observation)).toBe(true);
  expect(page.nextCursor).toBeTruthy();
  expect(browseCatalog(repo, { mode: "elements", cursor: page.nextCursor }).status).toBe("invalid_input");
  expect(browseCatalog(repo, { kind: "faq" }).items.map((item) => item.id)).not.toContain("bf-gustavo-infinite-faq");
  expect(browseCatalog(repo, { kind: "faq", selection: "alternate" }).items[0]?.id).toBe("bf-gustavo-infinite-faq");
  expect(browseCatalog(repo, { kind: "pricing", selection: "experimental" }).items[0]?.selection).toBe("experimental");
  expect(repo.getAllowedElementById("lp-workingfrom-com")).toBeUndefined();
  const hero = await inspectElements(repo, { ids: ["lp-workingfrom-com-hero"], view: "context" });
  expect(hero.items[0]?.status).toBe("context_unavailable");
});

it("keeps payment flows, workspaces and generic financial references distinct", () => {
  for (const [english, danish, id] of [
    ["payment form", "betalingsformular", "site-stripe-checkout"],
    ["payment link", "betalingslink", "in-payment-links"],
    ["payment methods", "betalingsmetoder", "site-stripe-checkout"],
    ["order summary", "ordreoversigt", "dd-checkout-with-a-spinning-gold-coin"],
    ["money transfer", "pengeoverførsel", "bf-gabriell-lab-money-transfer"],
    ["support inbox", "supportindbakke", "lp-ferndesk-com-inbox"],
    ["workspace", "arbejdsområde", "site-linear-issue"],
    ["verification code", "engangskode", "in-9-7"],
  ] as const) {
    const hits = browseCatalog(repo, { query: english });
    expect(hits.items[0]?.id, english).toBe(id);
    expect(browseCatalog(repo, { query: danish }).items, danish).toEqual(hits.items);
  }
  expect(browseCatalog(repo, { query: "payment form" }).items.map((item) => item.id))
    .toEqual(["site-stripe-checkout", "lp-wise-com-transfer"]);
  for (const [brief, kind] of [
    ["support inbox", "inbox"], ["issue detail", "workspace"], ["project management", "workspace"],
    ["sales pipeline", "kanban"], ["betalingsformular", "form"], ["betalingslink", "dialog"],
  ]) {
    expect(suggestDirections(repo, { brief }), brief).toMatchObject({ kind, status: "ok", briefMatched: true });
  }
  expect(browseCatalog(repo, { query: "transactions table" }).status).toBe("empty");
  expect(repo.getAllowedElementById("lp-useorigin-com-hero")).toBeUndefined();
  expect(repo.getAllowedElementById("lp-spade-com-hero")?.contextPath).toBeUndefined();
  expect(repo.getAllowedElementById("lp-spade-com")).toBeUndefined();
});

it("suggests a separate, runnable query without relaxing exclusions or returning wrong-kind images", () => {
  const request = { brief: "ecommerce checkout without motion", kind: "website", theme: "light", selection: "featured" };
  const result = suggestDirections(repo, request);
  expect(result).toMatchObject({
    status: "empty", kind: "website", records: [], directions: [], briefMatched: false,
    relatedSearch: {
      input: { query: "ecommerce checkout -motion", kind: "form", theme: "light", selection: "featured" },
      total: 1,
    },
  });
  const related = browseCatalog(repo, result.relatedSearch?.input);
  expect(related.total).toBe(result.relatedSearch?.total);
  expect(related.items[0]?.id).toBe("site-stripe-checkout");
  for (const change of [{ viewport: "mobile" }, { theme: "dark" }, { selection: "alternate" },
    { brief: "checkout without payment" }]) {
    expect(suggestDirections(repo, { ...request, ...change }).relatedSearch).toBeUndefined();
  }
});

it("matches specific tasks in both search paths and declines unrelated substitutes", () => {
  for (const brief of ["nulstil adgangskode", "permission denied", "restaurant booking", "mobile order tracking"]) {
    expect(browseCatalog(repo, { query: brief }).status, brief).toBe("empty");
    expect(suggestDirections(repo, { brief }).records, brief).toEqual([]);
  }
  for (const [brief, id] of [
    ["file upload progress", "be-file-upload"],
    ["invite team members", "dd-team-invite-sheet-that-slides-out-like-an-island"],
    ["skift abonnement", "af-screen-settings-subscription"],
    ["billing settings", "af-screen-settings-subscription"],
    ["flight booking", "in-flight-booking"],
  ] as const) {
    expect(browseCatalog(repo, { query: brief }).items[0]?.id, brief).toBe(id);
    expect(suggestDirections(repo, { brief }).records[0]?.[0]?.id, brief).toBe(id);
  }
  expect(suggestDirections(repo, { brief: "dark mode toggle" })).toMatchObject({
    kind: "toggle", briefMatched: true,
  });
  expect(suggestDirections(repo, { brief: "responsive saas pricing comparison" })).toMatchObject({
    kind: "pricing", briefMatched: false,
  });
});

it("keeps both closing layouts visible and experimental examples opt-in", () => {
  const page = browseCatalog(repo, { kind: "cta" });
  expect(page.records.map(item => item.id).sort()).toEqual(["site-linear-cta", "site-stripe-cta"]);
  expect(browseCatalog(repo, { kind: "cta", selection: "experimental" }).total).toBeGreaterThan(0);
});

it("keeps every new crop within its approved page and preserves credit", async () => {
  const crops = repo.listAllowedElements().filter((item) => item.cropPath.startsWith("library/details/"));
  expect(crops.length).toBeGreaterThan(0);
  for (const crop of crops) {
    const page = repo.getAllowedElementById(crop.pageId ?? "");
    const rect = crop.contextRect;
    if (!page || !rect) throw new Error(crop.id);
    expect(crop.source).toEqual(page.source);
    expect(crop.usage).toBe("inspiration");
    expect(rect.x + rect.width).toBeLessThanOrEqual(page.width);
    expect(rect.y + rect.height).toBeLessThanOrEqual(page.height);
    expect(await sharp(repo.resolveAssetPath(crop.cropPath)).metadata()).toMatchObject({
      width: rect.width, height: rect.height,
    });
  }
});
