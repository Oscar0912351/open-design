import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { brotliDecompressSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { browseCatalog } from "../../src/catalog/browse.js";
import { suggestDirections } from "../../src/catalog/directions.js";
import { inspectElements } from "../../src/catalog/inspect.js";
import { ManifestCatalogRepository } from "../../src/catalog/manifestAdapter.js";
import { cachedRender, clearRenderCache } from "../../src/media/cache.js";
import type { RenderedImageAsset } from "../../src/catalog/contract.js";
import { buildApp } from "../../src/server/app.js";
import { registerDemoWeb } from "../../src/server/web.js";
import { briefs, queries } from "../../scripts/curation-cases.js";

const manifestPath = path.resolve(import.meta.dirname, "../../fixtures/pages.json");
const repo = await ManifestCatalogRepository.fromFile(manifestPath);
const library = repo.listAllowedElements().filter((record) => !record.selection || record.selection === "featured");

describe("performance & stability", () => {
  it("returns identical results on repeated and concurrent browse/direction calls", async () => {
    const browseSnapshot = (query: string) => {
      const result = browseCatalog(repo, { query });
      return JSON.stringify({
        status: result.status,
        total: result.total,
        ids: result.items.map((item) => item.id),
        cursor: result.nextCursor,
      });
    };
    const directionSnapshot = (brief: (typeof briefs)[number]) => {
      const result = suggestDirections(repo, brief);
      return JSON.stringify({
        status: result.status,
        kind: result.kind,
        matched: result.briefMatched,
        directions: result.directions.map((direction) => ({
          letter: direction.letter,
          name: direction.name,
          ids: direction.references.map((ref) => ref.id),
        })),
      });
    };

    const querySet = queries.slice(0, 10);
    const expected = querySet.map(browseSnapshot);
    const repeated = querySet.map(browseSnapshot);
    const concurrent = await Promise.all(querySet.map((query) => Promise.resolve(browseSnapshot(query))));
    expect(repeated).toEqual(expected);
    expect(concurrent).toEqual(expected);

    const briefSet = briefs.slice(0, 8);
    const expectedBriefs = briefSet.map(directionSnapshot);
    const repeatedBriefs = briefSet.map(directionSnapshot);
    const concurrentBriefs = await Promise.all(briefSet.map((brief) => Promise.resolve(directionSnapshot(brief))));
    expect(repeatedBriefs).toEqual(expectedBriefs);
    expect(concurrentBriefs).toEqual(expectedBriefs);
  });

  it("paginates every library record exactly once with stable cursors", () => {
    const seen = new Set<string>();
    let totalItems = 0;
    let pages = 0;
    let cursor: string | undefined;
    do {
      const page = browseCatalog(repo, { mode: "elements", limit: 6, ...(cursor ? { cursor } : {}) });
      expect(page.status).toBe("ok");
      expect(page.mode).toBe("elements");
      for (const item of page.items) {
        expect(seen.has(item.id)).toBe(false);
        seen.add(item.id);
        totalItems += 1;
      }
      cursor = page.nextCursor ?? undefined;
      pages += 1;
    } while (cursor && pages < 1000);

    expect(cursor).toBeUndefined();
    expect(totalItems).toBe(library.length);
    expect(seen.size).toBe(library.length);
    expect(pages).toBe(Math.ceil(library.length / 6));

    // First page is identical before and after a full traversal (no cursor state leaks).
    expect(browseCatalog(repo, { mode: "elements", limit: 6 }).items.map((item) => item.id))
      .toEqual(browseCatalog(repo, { mode: "elements", limit: 6 }).items.map((item) => item.id));
  });

  it("handles adversarial inputs without throwing", async () => {
    const weird: unknown[] = [
      null, undefined, 42, "x", [], {}, { query: "" }, { query: "   " },
      { query: "a".repeat(120) }, { query: "😀".repeat(60) }, { query: "the and with of" },
      { query: "----" }, { query: "uden uden uden" }, { query: "a ".repeat(60) },
      { brief: "x".repeat(500), kind: "hero" }, { brief: "😀".repeat(160) },
      { ids: ["x".repeat(300)], view: "crop" }, { ids: ["site-linear"], view: "bogus" },
      { kind: "WEBSITE" }, { selection: "nope" }, { like: "../etc/passwd" },
      { mode: "index", kind: "hero" }, { cursor: "A".repeat(100_000) }, { limit: 6.0001 },
      { query: "a".repeat(120), theme: "dark", viewport: "mobile", selection: "all", code: true, images: false },
    ];
    const validBrowse = new Set(["ok", "empty", "invalid_input", "catalog_changed"]);
    const validDirections = new Set(["ok", "empty", "invalid_input"]);

    for (const input of weird) {
      const browse = browseCatalog(repo, input);
      expect(validBrowse.has(browse.status)).toBe(true);
      expect(Array.isArray(browse.items)).toBe(true);
      expect(typeof browse.total).toBe("number");

      const directions = suggestDirections(repo, input);
      expect(validDirections.has(directions.status)).toBe(true);
      expect(Array.isArray(directions.directions)).toBe(true);

      const inspect = await inspectElements(repo, input);
      expect(Array.isArray(inspect.items)).toBe(true);
      expect(Array.isArray(inspect.images)).toBe(true);
    }
  });

  it("builds the sample list once under concurrent load and serves ETag/304", async () => {
    const fresh = await ManifestCatalogRepository.fromFile(manifestPath);
    const app = buildApp({ repository: fresh, bearerToken: "stability-test-token-0123456789" });
    registerDemoWeb(app, fresh, path.resolve(import.meta.dirname, "../../web/art"));
    try {
      const responses = await Promise.all(Array.from({ length: 8 }, () => app.inject({ url: "/api/samples" })));
      for (const response of responses) expect(response.statusCode).toBe(200);
      const bodies = new Set(responses.map((response) => response.body));
      expect(bodies.size).toBe(1);
      const cards = responses[0]?.json<{ id: string }[]>() ?? [];
      expect(cards.length).toBe(fresh.listAllowedElements().length);

      const etag = responses[0]?.headers.etag;
      expect(typeof etag).toBe("string");
      const cached = await app.inject({ url: "/api/samples", headers: { "if-none-match": String(etag) } });
      expect(cached.statusCode).toBe(304);
      expect((await app.inject({ url: "/api/samples?ids=a&ids=b" })).statusCode).toBe(400);
      expect((await app.inject({ url: "/api/samples?ids=not-approved" })).json<unknown[]>()).toEqual([]);
      const detail = await app.inject({ url: `/api/samples/${cards[0]?.id ?? "missing"}` });
      expect(detail.statusCode).toBe(200);
      expect((await app.inject({ url: "/api/samples/not-a-reference" })).statusCode).toBe(404);
    } finally {
      await app.close();
    }
  });

  it("serves static text assets with the same cached Brotli output on repeat requests", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "open-design-stability-static-"));
    const content = `export const payload = "${'x'.repeat(40_000)}";\n`;
    fs.writeFileSync(path.join(root, "bundle.js"), content, "utf8");
    const app = buildApp({ repository: repo, bearerToken: "stability-test-token-0123456789" });
    registerDemoWeb(app, repo, root);
    try {
      const first = await app.inject({ url: "/bundle.js", headers: { "accept-encoding": "br" } });
      const second = await app.inject({ url: "/bundle.js", headers: { "accept-encoding": "br" } });
      expect(first.statusCode).toBe(200);
      expect(first.headers["content-encoding"]).toBe("br");
      expect(brotliDecompressSync(first.rawPayload).toString("utf8")).toBe(content);
      expect(second.statusCode).toBe(200);
      expect(second.rawPayload.equals(first.rawPayload)).toBe(true);
    } finally {
      await app.close();
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("deduplicates concurrent identical renders and does not cache failures", async () => {
    clearRenderCache();
    const asset = (): RenderedImageAsset => ({
      id: "stability",
      mimeType: "image/jpeg",
      data: Buffer.alloc(1024),
      width: 1,
      height: 1,
      base64Bytes: 1368,
    });
    let producers = 0;
    const key = `stability-dedupe-${String(Date.now())}`;
    const results = await Promise.all(
      Array.from({ length: 12 }, () =>
        cachedRender(key, async () => {
          producers += 1;
          await new Promise((resolve) => setTimeout(resolve, 10));
          return asset();
        }, []),
      ),
    );
    expect(producers).toBe(1);
    expect(new Set(results.map((result) => result?.data)).size).toBe(1);

    let attempts = 0;
    const failKey = `stability-fail-${String(Date.now())}`;
    await expect(
      cachedRender(failKey, () => {
        attempts += 1;
        return Promise.reject(new Error("render failed"));
      }, []),
    ).rejects.toThrow("render failed");
    const retried = await cachedRender(failKey, () => {
      attempts += 1;
      return Promise.resolve(asset());
    }, []);
    expect(retried).not.toBeNull();
    expect(attempts).toBe(2);
    clearRenderCache();
  });
});
