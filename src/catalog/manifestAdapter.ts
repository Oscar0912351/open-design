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
    this.allowedItems = allItems.filter(isAllowedForAgent);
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
      if (item.usage === "inspiration" && item.componentRef) {
        throw new Error(`Inspiration element ${item.id} must not expose componentRef`);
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
