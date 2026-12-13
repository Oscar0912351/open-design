import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";

interface FixtureManifestItem {
  id: string;
  revision: number;
  kind: string;
  title: string;
  viewport: "desktop" | "mobile" | "unknown";
  width: number;
  height: number;
  alt: string;
  tags: string[];
  observation?: string;
  usage: "inspiration" | "reusable";
  componentRef?: string;
  cropPath: string;
  contextPath?: string;
  contextRect?: { x: number; y: number; width: number; height: number };
}

interface FixtureManifest {
  catalogVersion: string;
  items: FixtureManifestItem[];
}

const fixturesRoot = path.resolve(import.meta.dirname, "../../fixtures");

async function loadManifest(name: string): Promise<FixtureManifest> {
  const raw = await fs.readFile(path.join(fixturesRoot, name), "utf8");
  return JSON.parse(raw) as FixtureManifest;
}

async function sha256File(relPath: string): Promise<string> {
  const buf = await fs.readFile(path.join(fixturesRoot, relPath));
  return crypto.createHash("sha256").update(buf).digest("hex");
}

describe("Task 02 visual fixtures", () => {
  it("contains >= 3 kinds, >= 7 items in one kind, unique IDs, and decodable images matching declared bounds", async () => {
    const manifest = await loadManifest("manifest.json");
    const ids = new Set<string>();
    const countsByKind = new Map<string, number>();

    for (const item of manifest.items) {
      expect(ids.has(item.id)).toBe(false);
      ids.add(item.id);
      countsByKind.set(item.kind, (countsByKind.get(item.kind) ?? 0) + 1);

      const cropMeta = await sharp(path.join(fixturesRoot, item.cropPath)).metadata();
      expect(cropMeta.format).toBe("png");
      expect(cropMeta.width).toBe(item.width);
      expect(cropMeta.height).toBe(item.height);

      if (item.contextPath) {
        expect(item.contextRect).toBeDefined();
        const ctxMeta = await sharp(path.join(fixturesRoot, item.contextPath)).metadata();
        expect(ctxMeta.format).toBe("png");
        const rect = item.contextRect;
        if (!rect || !ctxMeta.width || !ctxMeta.height) {
          throw new Error(`Missing context dimensions for ${item.id}`);
        }
        expect(rect.x).toBeGreaterThanOrEqual(0);
        expect(rect.y).toBeGreaterThanOrEqual(0);
        expect(rect.x + rect.width).toBeLessThanOrEqual(ctxMeta.width);
        expect(rect.y + rect.height).toBeLessThanOrEqual(ctxMeta.height);
      }
    }

    expect(countsByKind.size).toBeGreaterThanOrEqual(3);
    const maxKindCount = Math.max(...countsByKind.values());
    expect(maxKindCount).toBeGreaterThanOrEqual(7);
  });

  it("keeps the blind vision pair metadata neutral and swaps only pixel content in manifest-swapped.json", async () => {
    const primary = await loadManifest("manifest.json");
    const swapped = await loadManifest("manifest-swapped.json");

    const a1 = primary.items.find((i) => i.id === "el-nav-04");
    const b1 = primary.items.find((i) => i.id === "el-nav-05");
    const a2 = swapped.items.find((i) => i.id === "el-nav-04");
    const b2 = swapped.items.find((i) => i.id === "el-nav-05");

    expect(a1).toBeDefined();
    expect(b1).toBeDefined();
    expect(a2).toBeDefined();
    expect(b2).toBeDefined();
    if (!a1 || !b1 || !a2 || !b2) return;

    // Visual difference must NOT leak in filename, alt, tags, dimensions, or observation
    expect(a1.alt).toBe(b1.alt);
    expect(a1.tags).toEqual(b1.tags);
    expect(a1.width).toBe(b1.width);
    expect(a1.height).toBe(b1.height);
    expect(a1.observation).toBeUndefined();
    expect(b1.observation).toBeUndefined();
    for (const field of [a1.title, b1.title, a1.alt, b1.alt, a1.cropPath, b1.cropPath]) {
      expect(field.toLowerCase()).not.toMatch(/left|right|asymmetr|center|balanced/);
    }

    // Pixels of A and B must differ, and swapped catalog must invert them cleanly
    const hashA1 = await sha256File(a1.cropPath);
    const hashB1 = await sha256File(b1.cropPath);
    const hashA2 = await sha256File(a2.cropPath);
    const hashB2 = await sha256File(b2.cropPath);

    expect(hashA1).not.toBe(hashB1);
    expect(hashA2).toBe(hashB1);
    expect(hashB2).toBe(hashA1);
  });
});
