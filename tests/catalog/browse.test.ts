import fs from "node:fs/promises";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { browseCatalog } from "../../src/catalog/browse.js";
import type { CatalogElementRecord, CatalogRepository } from "../../src/catalog/contract.js";
import { ManifestCatalogRepository } from "../../src/catalog/manifestAdapter.js";

const manifestPath = path.resolve(import.meta.dirname, "../../fixtures/manifest.json");

describe("Task 03 browseCatalog", () => {
  let repo: ManifestCatalogRepository;

  beforeAll(async () => {
    repo = await ManifestCatalogRepository.fromFile(manifestPath);
  });

  it("leads with websites without skipping detail categories across index pages", async () => {
    const catalog = await ManifestCatalogRepository.fromFile(path.resolve("fixtures/pages.json"));
    let page = browseCatalog(catalog, {});
    const kinds = page.items.map(item => item.kind);
    expect(kinds[0]).toBe("website");
    while (page.nextCursor) {
      page = browseCatalog(catalog, { cursor: page.nextCursor });
      kinds.push(...page.items.map(item => item.kind));
    }
    const all = catalog.listAllowedElements();
    expect(kinds.sort()).toEqual([...new Set(all.map(item => item.kind))].sort());
    expect(browseCatalog(catalog, { query: "linear homepage" }).items.map(item => item.id))
      .toContain("site-linear");
    expect(all.length).toBeGreaterThan(1000);
    expect(all.some(item => item.motionPath)).toBe(true);
    for (const item of all) {
      expect(item.source.origin).toMatch(/^https:\/\//);
      expect(item.source.owner).not.toBe("");
      expect(item.cropPath).toMatch(/^library\//);
      expect(item.source.rights).toBe(item.code ? "licensed" : "reference");
      expect(item.usage).toBe(item.code ? "reusable" : "inspiration");
      await fs.access(catalog.resolveAssetPath(item.cropPath));
      if (item.motionPath) await fs.access(catalog.resolveAssetPath(item.motionPath));
    }
  });

  it("starts in index mode on an empty call and reaches every allowed ID without knowing names", () => {
    const index = browseCatalog(repo, {});
    expect(index.status).toBe("ok");
    expect(index.mode).toBe("index");
    expect(index.items.map((i) => i.kind)).toEqual([
      "empty-state",
      "hero",
      "navigation",
      "pricing",
    ]);
    expect(index.items.find((i) => i.kind === "navigation")?.kindCount).toBe(8);

    // Traverse every kind discovered from index using only nextCursor pagination
    const discoveredIds = new Set<string>();
    for (const kindEntry of index.items) {
      let cursor: string | undefined;
      let pages = 0;
      do {
        const page = browseCatalog(repo, {
          kind: kindEntry.kind,
          limit: 6,
          ...(cursor ? { cursor } : {}),
        });
        expect(page.status).toBe("ok");
        expect(page.mode).toBe("elements");
        for (const item of page.items) {
          expect(discoveredIds.has(item.id)).toBe(false);
          discoveredIds.add(item.id);
        }
        cursor = page.nextCursor ?? undefined;
        pages += 1;
      } while (cursor);

      if (kindEntry.kind === "navigation") {
        expect(pages).toBe(2);
      }
    }

    const expectedIds = new Set(repo.listAllowedElements().map((e) => e.id));
    expect(discoveredIds).toEqual(expectedIds);
  });

  it("browses the entire collection cleanly with mode='elements' and no filters", () => {
    const seen: string[] = [];
    let cursor: string | undefined;
    do {
      const page = browseCatalog(repo, {
        mode: "elements",
        limit: 4,
        ...(cursor ? { cursor } : {}),
      });
      expect(page.status).toBe("ok");
      expect(page.items.map((i) => i.number)).toEqual(
        page.items.map((_, idx) => idx + 1),
      );
      seen.push(...page.items.map((i) => i.id));
      cursor = page.nextCursor ?? undefined;
    } while (cursor);

    expect(new Set(seen).size).toBe(seen.length);
    expect(seen.length).toBe(repo.listAllowedElements().length);
  });

  it("reuses ordering across pages and rebuilds it when the catalog version changes", () => {
    const records = repo.listAllowedElements().slice(0, 8);
    let current = records;
    let calls = 0;
    let version = "cache-v1";
    const changing: CatalogRepository = {
      get catalogVersion() { return version; },
      listAllowedElements: () => { calls += 1; return current; },
      getAllowedElementById: (id) => current.find((record) => record.id === id),
      resolveAssetPath: (p) => repo.resolveAssetPath(p),
    };
    const first = browseCatalog(changing, { mode: "elements", limit: 2, images: false });
    const second = browseCatalog(changing, { mode: "elements", limit: 3, cursor: first.nextCursor });
    expect(first.status).toBe("ok");
    expect(second.items.map((item) => item.id)).not.toContain(first.items[0]?.id);
    expect(calls).toBe(1);
    browseCatalog(changing, { mode: "elements", query: "hero" });
    expect(calls).toBe(2);

    current = records.slice(0, 3);
    version = "cache-v2";
    const updated = browseCatalog(changing, { mode: "elements" });
    expect(updated.total).toBe(3);
    expect(calls).toBe(3);
    expect(browseCatalog(changing, { mode: "elements", cursor: first.nextCursor }).status).toBe("catalog_changed");
  });

  it("applies binding filters and returns empty for unknown kinds without unrelated fallbacks", () => {
    const unknown = browseCatalog(repo, { kind: "nonexistent-widget" });
    expect(unknown.status).toBe("empty");
    expect(unknown.items).toEqual([]);
    expect(unknown.total).toBe(0);
    expect(unknown.nextCursor).toBeNull();

    const mobileNav = browseCatalog(repo, { kind: "navigation", viewport: "mobile" });
    expect(mobileNav.status).toBe("ok");
    expect(mobileNav.items.every((i) => i.kind === "navigation" && i.viewport === "mobile")).toBe(
      true,
    );
    expect(mobileNav.total).toBe(2);
  });

  it("prioritizes exact title/kind > tags > other text matches in query search", () => {
    const exactKind = browseCatalog(repo, { query: "pricing" });
    expect(exactKind.status).toBe("ok");
    expect(exactKind.items.every((i) => i.kind === "pricing")).toBe(true);

    const byTag = browseCatalog(repo, { query: "sidebar" });
    expect(byTag.status).toBe("ok");
    expect(byTag.items[0]?.id).toBe("el-nav-01");

    const noMatch = browseCatalog(repo, { query: "quantum-spreadsheet-pivot" });
    expect(noMatch.status).toBe("empty");
    expect(noMatch.items).toEqual([]);
  });

  it("rejects stale catalog cursors, mismatched filter cursors, malformed cursors, and invalid limits", () => {
    const page1 = browseCatalog(repo, { kind: "navigation", limit: 6 });
    expect(page1.nextCursor).not.toBeNull();
    const cursor = page1.nextCursor ?? "";

    // Mismatched filter
    const mismatch = browseCatalog(repo, { kind: "hero", limit: 6, cursor });
    expect(mismatch.status).toBe("invalid_input");
    expect(mismatch.errors?.[0]?.field).toBe("cursor");

    // Stale catalogVersion
    const changedRepo: CatalogRepository = {
      catalogVersion: "fixtures-v2-changed",
      listAllowedElements: () => repo.listAllowedElements(),
      getAllowedElementById: (id) => repo.getAllowedElementById(id),
      resolveAssetPath: (p) => repo.resolveAssetPath(p),
    };
    const stale = browseCatalog(changedRepo, { kind: "navigation", limit: 6, cursor });
    expect(stale.status).toBe("catalog_changed");
    expect(stale.items).toEqual([]);

    // Malformed cursor
    const badCursor = browseCatalog(repo, { kind: "navigation", cursor: "not-valid-base64!!!" });
    expect(badCursor.status).toBe("invalid_input");

    // Invalid limits
    expect(browseCatalog(repo, { limit: 0 }).status).toBe("invalid_input");
    expect(browseCatalog(repo, { limit: 7 }).status).toBe("invalid_input");
    expect(browseCatalog(repo, { limit: 2.5 }).status).toBe("invalid_input");
    expect(browseCatalog(repo, { query: "a".repeat(121) }).status).toBe("invalid_input");
  });

  it("excludes elements without explicit allowModelTransfer or with unknown rights", () => {
    const sample = repo.listAllowedElements()[0];
    if (!sample) throw new Error("Expected at least one fixture element");

    const blockedInternal: CatalogElementRecord = {
      ...sample,
      id: "el-blocked-internal",
      title: "Blocked internal screen",
      source: { ...sample.source, rights: "internal-only", allowModelTransfer: false },
    };
    const blockedUnknown: CatalogElementRecord = {
      ...sample,
      id: "el-blocked-unknown",
      title: "Blocked unknown screen",
      source: { ...sample.source, rights: "unknown", allowModelTransfer: true },
    };

    // Simulate a repo that filters via rights policy
    const customRepo: CatalogRepository = {
      catalogVersion: "rights-test",
      listAllowedElements: () =>
        [sample, blockedInternal, blockedUnknown].filter(
          (r) => r.source.allowModelTransfer && r.source.rights !== "unknown",
        ),
      getAllowedElementById: (id) => (id === sample.id ? sample : undefined),
      resolveAssetPath: (p) => repo.resolveAssetPath(p),
    };

    const res = browseCatalog(customRepo, { mode: "elements" });
    expect(res.items.map((i) => i.id)).toEqual([sample.id]);
  });
  it("ranks by curation, matches design language, filters theme and finds similar work", () => {
    const base = repo.listAllowedElements()[0];
    if (!base) throw new Error("Expected at least one fixture element");
    const make = (id: string, quality: number, theme: "dark" | "light", traits: string[], similar: string[] = []): CatalogElementRecord => ({
      ...base,
      id,
      kind: "hero",
      title: `Hero ${id}`,
      tags: ["hero"],
      quality,
      similar,
      design: { summary: `${theme} hero`, theme, palette: ["#000000"], traits },
    });
    const records = [
      make("a", 40, "light", ["minimal"]),
      make("b", 95, "dark", ["luxury", "serif-type"], ["c", "a"]),
      make("c", 70, "dark", ["luxury"]),
    ];
    const ranked: CatalogRepository = {
      catalogVersion: "ranking-test",
      listAllowedElements: () => records,
      getAllowedElementById: (id) => records.find((r) => r.id === id),
      resolveAssetPath: (p) => repo.resolveAssetPath(p),
    };

    expect(browseCatalog(ranked, { kind: "hero" }).items.map((i) => i.id)).toEqual(["b", "c", "a"]);
    expect(browseCatalog(ranked, {}).items[0]?.id).toBe("b");
    expect(browseCatalog(ranked, { query: "elegant serif" }).items.map((i) => i.id)).toEqual(["b", "c"]);
    expect(browseCatalog(ranked, { query: "clean" }).items.map((i) => i.id)).toEqual(["a"]);
    expect(browseCatalog(ranked, { theme: "dark" }).items.map((i) => i.id)).toEqual(["b", "c"]);
    expect(browseCatalog(ranked, { like: "b" }).items.map((i) => i.id)).toEqual(["c", "a"]);
    expect(browseCatalog(ranked, { like: "missing" }).errors?.[0]?.field).toBe("like");

    const first = browseCatalog(ranked, { like: "b", limit: 1 });
    const next = browseCatalog(ranked, { like: "b", limit: 1, cursor: first.nextCursor ?? "" });
    expect(next.items.map((i) => i.id)).toEqual(["a"]);
    expect(browseCatalog(ranked, { like: "c", limit: 1, cursor: first.nextCursor ?? "" }).status).toBe("invalid_input");
  });
});
