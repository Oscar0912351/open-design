import { expect, it } from "vitest";
import { browseCatalog } from "../../src/catalog/browse.js";
import { evaluate, summarize } from "../../scripts/relevance.js";
import { ManifestCatalogRepository } from "../../src/catalog/manifestAdapter.js";

it("keeps the bilingual relevance baseline in both retrieval paths", async () => {
  const repo = await ManifestCatalogRepository.fromFile("fixtures/pages.json");
  const query = "dark minimal website";
  const page = browseCatalog(repo, { query, limit: 1 });
  expect(page.nextCursor).toBeTruthy();
  const next = browseCatalog(repo, { query, limit: 1, cursor: page.nextCursor });
  expect(next.status).toBe("ok");
  expect(next.items[0]?.id).not.toBe(page.items[0]?.id);

  const rows = evaluate(repo);
  const summary = summarize(rows);
  expect(new Set(rows.map(row => row.query)).size).toBe(100);
  expect(rows.filter(row => row.invalid)).toEqual([]);
  for (const key of ["search", "directions"] as const) {
    const stats = summary[key];
    const missed = rows.filter(row => !row[key].first).map(row => row.query);
    expect(stats.first, missed.join(", ")).toBeGreaterThanOrEqual(93);
    expect(stats.repeated).toBe(0);
    expect(stats.relevant / stats.returned).toBeGreaterThanOrEqual(0.8);
    for (const [query, id] of [
      ["mobile travel itinerary", "in-travel-app"],
      ["desktop search suggestions", "bf-sucodeee-highlight-search"],
      ["ordrebekræftelse med kvittering", "in-1-35"],
    ]) {
      expect(rows.find(row => row.query === query)?.[key].results[0]?.id, query).toBe(id);
    }
  }
}, 30_000);
