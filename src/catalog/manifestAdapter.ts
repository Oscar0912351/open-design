import fs from "node:fs/promises";
import path from "node:path";
import {
  manifestSchema,
  type CatalogElementRecord,
  type CatalogRepository,
} from "./contract.js";
import { isAllowedForAgent } from "./rights.js";

export class ManifestCatalogRepository implements CatalogRepository {
  readonly catalogVersion: string;
  private readonly fixturesRoot: string;
  private readonly allowedItems: CatalogElementRecord[];
  private readonly allowedById: Map<string, CatalogElementRecord>;

  private constructor(
    fixturesRoot: string,
    catalogVersion: string,
    allItems: CatalogElementRecord[],
  ) {
    this.fixturesRoot = fixturesRoot;
    this.catalogVersion = catalogVersion;
    const published = allItems.filter((item) =>
      isAllowedForAgent(item) && item.selection !== "review" && item.selection !== "recapture",
    );
    // A detail cannot expose a withheld page through its context image.
    const publishedIds = new Set(published.map((record) => record.id));
    this.allowedItems = published.filter((record) => !record.pageId || publishedIds.has(record.pageId));
    this.allowedById = new Map(this.allowedItems.map((item) => [item.id, item]));
  }

  static async fromFile(manifestFilePath: string): Promise<ManifestCatalogRepository> {
    const absManifestPath = path.resolve(manifestFilePath);
    const fixturesRoot = path.dirname(absManifestPath);
    const raw = await fs.readFile(absManifestPath, "utf8");
    const parsed = manifestSchema.parse(JSON.parse(raw));

    const seenIds = new Set<string>();
    for (const item of parsed.items) {
      if (seenIds.has(item.id)) {
        throw new Error(`Duplicate element id in manifest: ${item.id}`);
      }
      seenIds.add(item.id);
      if (item.contextPath && !item.contextRect) {
        throw new Error(`Element ${item.id} has contextPath without contextRect`);
      }
      if (Boolean(item.motionPath) !== Boolean(item.motionFrames)) {
        throw new Error(`Element ${item.id} must set motionPath and motionFrames together`);
      }
      if (Boolean(item.code?.path) !== Boolean(item.code?.files)) {
        throw new Error(`Element ${item.id} must set code.path and code.files together`);
      }
      if (item.usage === "inspiration" && item.componentRef) {
        throw new Error(`Inspiration element ${item.id} must not expose componentRef`);
      }
    }

    const pages = new Map(parsed.items.filter(item => ["website", "interface"].includes(item.kind)).map(item => [item.id, item]));
    for (const item of parsed.items) {
      if (!item.pageId) continue;
      const page = pages.get(item.pageId);
      if (!page || pages.has(item.id) || page.source.id !== item.source.id ||
          (item.contextPath && (item.contextPath !== page.cropPath || !isAllowedForAgent(page)))) {
        throw new Error(`Invalid page relationship for ${item.id}`);
      }
    }
    return new ManifestCatalogRepository(fixturesRoot, parsed.catalogVersion, parsed.items);
  }

  listAllowedElements(): CatalogElementRecord[] {
    return [...this.allowedItems];
  }

  getAllowedElementById(id: string): CatalogElementRecord | undefined {
    return this.allowedById.get(id);
  }

  resolveAssetPath(relativePath: string): string {
    const resolved = path.resolve(this.fixturesRoot, relativePath);
    const rel = path.relative(this.fixturesRoot, resolved);
    if (rel.startsWith("..") || path.isAbsolute(rel)) {
      throw new Error(`Asset path escapes catalog root: ${relativePath}`);
    }
    return resolved;
  }
}
