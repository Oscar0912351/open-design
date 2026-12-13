import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { beforeAll, describe, expect, it } from "vitest";
import { browseCatalog } from "../../src/catalog/browse.js";
import { inspectElements } from "../../src/catalog/inspect.js";
import { ManifestCatalogRepository } from "../../src/catalog/manifestAdapter.js";
import { MAX_CALL_BASE64_BYTES, MAX_DETAIL_LONG_SIDE } from "../../src/media/crop.js";
import { renderContactSheet, MAX_SHEET_SIZE } from "../../src/media/sheet.js";

const manifestPath = path.resolve(import.meta.dirname, "../../fixtures/manifest.json");

describe("Task 04 media rendering & inspectElements", () => {
  let repo: ManifestCatalogRepository;

  beforeAll(async () => {
    repo = await ManifestCatalogRepository.fromFile(manifestPath);
  });

  it("renders numbered contact sheets for 1 item and 6 items within 1536x1536 and 2 MiB budget", async () => {
    const page1 = browseCatalog(repo, { kind: "navigation", limit: 6 });
    expect(page1.records.length).toBe(6);

    const sheet6 = await renderContactSheet({
      entries: page1.items.map((summary, idx) => {
        const rec = page1.records[idx];
        if (!rec) throw new Error("Missing record");
        return {
          number: summary.number,
          id: summary.id,
          label: summary.id,
          sublabel: `${summary.width}x${summary.height}`,
          filePath: repo.resolveAssetPath(rec.cropPath),
        };
      }),
    });

    expect(sheet6).not.toBeNull();
    if (!sheet6) return;
    const meta6 = await sharp(sheet6.data).metadata();
    expect(meta6.width).toBeLessThanOrEqual(MAX_SHEET_SIZE);
    expect(meta6.height).toBeLessThanOrEqual(MAX_SHEET_SIZE);
    expect(sheet6.base64Bytes).toBeLessThanOrEqual(MAX_CALL_BASE64_BYTES);

    // Single item contact sheet (tall/narrow sidebar)
    const sidebar = repo.getAllowedElementById("el-nav-01");
    if (!sidebar) throw new Error("Missing sidebar");
    const sheet1 = await renderContactSheet({
      entries: [
        {
          number: 1,
          id: sidebar.id,
          label: sidebar.id,
          sublabel: `${sidebar.width}x${sidebar.height}`,
          filePath: repo.resolveAssetPath(sidebar.cropPath),
        },
      ],
    });
    expect(sheet1).not.toBeNull();
    if (!sheet1) return;
    const meta1 = await sharp(sheet1.data).metadata();
    expect(meta1.width).toBeLessThanOrEqual(MAX_SHEET_SIZE);
    expect(meta1.height).toBeLessThanOrEqual(MAX_SHEET_SIZE);
    expect(sheet1.base64Bytes).toBeLessThanOrEqual(MAX_CALL_BASE64_BYTES);
  });

  it("inspects tall/narrow, wide/low, and standard crops in requested order without upscaling", async () => {
    const res = await inspectElements(repo, {
      ids: ["el-nav-01", "el-nav-02", "el-hero-01"],
      view: "crop",
    });

    expect(res.status).toBe("ok");
    expect(res.items.map((i) => i.id)).toEqual(["el-nav-01", "el-nav-02", "el-hero-01"]);
    expect(res.images.map((img) => img.id)).toEqual(["el-nav-01", "el-nav-02", "el-hero-01"]);
    expect(res.totalBase64Bytes).toBeLessThanOrEqual(MAX_CALL_BASE64_BYTES);

    // Verify no silent upscaling and preserved aspect ratios
    const sidebarImg = res.images[0];
    const topbarImg = res.images[1];
    expect(sidebarImg?.width).toBe(260);
    expect(sidebarImg?.height).toBe(820);
    expect(topbarImg?.width).toBe(1280);
    expect(topbarImg?.height).toBe(72);

    for (const img of res.images) {
      const meta = await sharp(img.data).metadata();
      expect(Math.max(meta.width, meta.height)).toBeLessThanOrEqual(MAX_DETAIL_LONG_SIDE);
    }
  });

  it("renders full-page context view and reports context_unavailable / unavailable without silently renumbering", async () => {
    const res = await inspectElements(repo, {
      ids: ["el-nav-01", "el-nav-06", "el-does-not-exist"],
      view: "context",
    });

    expect(res.status).toBe("partial");
    expect(res.items[0]?.status).toBe("ok");
    expect(res.items[1]?.status).toBe("context_unavailable");
    expect(res.items[2]?.status).toBe("unavailable");
    expect(res.images.map((i) => i.id)).toEqual(["el-nav-01"]);

    const ctxImg = res.images[0];
    expect(ctxImg).toBeDefined();
    if (!ctxImg) return;
    const meta = await sharp(ctxImg.data).metadata();
    expect(meta.width).toBeGreaterThan(260);
    expect(meta.height).toBeGreaterThan(820);
  });

  it("returns explicit request_fewer when byte budget is exceeded", async () => {
    const tight = await inspectElements(
      repo,
      { ids: ["el-hero-01", "el-hero-02", "el-price-01"], view: "crop" },
      { maxTotalBase64Bytes: 1024 },
    );
    expect(tight.status).toBe("request_fewer");
    expect(tight.imageStatus).toBe("request_fewer");
    expect(tight.images).toEqual([]);
  });

  it("omits image rendering when images=false and validates input errors", async () => {
    const noImg = await inspectElements(repo, {
      ids: ["el-nav-04", "el-nav-05"],
      view: "crop",
      images: false,
    });
    expect(noImg.status).toBe("ok");
    expect(noImg.imageStatus).toBe("omitted_by_request");
    expect(noImg.images).toEqual([]);

    const dup = await inspectElements(repo, {
      ids: ["el-nav-04", "el-nav-04"],
      view: "crop",
    });
    expect(dup.status).toBe("invalid_input");

    const tooMany = await inspectElements(repo, {
      ids: ["el-nav-01", "el-nav-02", "el-nav-03", "el-nav-04"],
      view: "crop",
    });
    expect(tooMany.status).toBe("invalid_input");
  });

  it("can persist rendered contact sheet & context artifacts for visual verification", async () => {
    const outDir = await fs.mkdtemp(path.join(os.tmpdir(), "open-design-media-"));
    const page1 = browseCatalog(repo, { kind: "navigation", limit: 6 });
    const sheet = await renderContactSheet({
      entries: page1.items.map((summary, idx) => {
        const rec = page1.records[idx];
        if (!rec) throw new Error("Missing record");
        return {
          number: summary.number,
          id: summary.id,
          label: `${summary.id} · ${summary.title}`,
          sublabel: `${summary.width}x${summary.height}`,
          filePath: repo.resolveAssetPath(rec.cropPath),
        };
      }),
    });
    expect(sheet).not.toBeNull();
    if (!sheet) return;
    const sheetFile = path.join(outDir, "sheet.png");
    await fs.writeFile(sheetFile, sheet.data);
    const stat = await fs.stat(sheetFile);
    expect(stat.size).toBeGreaterThan(1000);
    await fs.rm(outDir, { recursive: true, force: true });
  });
});
