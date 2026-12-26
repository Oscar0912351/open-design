import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { parseSearch } from "../../src/catalog/search.js";
import { suggestDirections } from "../../src/catalog/directions.js";
import { ManifestCatalogRepository } from "../../src/catalog/manifestAdapter.js";

describe("suggestDirections", () => {
  let repo: ManifestCatalogRepository;

  beforeAll(async () => {
    repo = await ManifestCatalogRepository.fromFile(path.resolve("fixtures/pages.json"));
  });

  it("turns a brief into three distinct directions built from matching references", () => {
    const result = suggestDirections(repo, { brief: "Exclusive minimal architecture studio" });
    expect(result.status).toBe("ok");
    expect(result.kind).toBe("website");
    expect(result.briefMatched).toBe(true);
    expect(result.terms).toContain("minimal");
    expect(result.terms).toContain("architecture");
    expect(new Set(result.terms).size).toBe(result.terms.length);
    expect(result.terms).not.toContain("should");
    expect(result.directions.map((direction) => direction.letter)).toEqual(["A", "B", "C"]);

    const seen = new Set<string>();
    for (const [row, direction] of result.directions.entries()) {
      expect(direction.references.length).toBeGreaterThanOrEqual(2);
      expect(direction.references.length).toBeLessThanOrEqual(4);
      expect(direction.references.map((ref) => ref.number)).toEqual(
        direction.references.map((_, index) => index + 1),
      );
      for (const ref of direction.references) {
        expect(seen.has(ref.id)).toBe(false);
        seen.add(ref.id);
      }
      const seed = repo.getAllowedElementById(direction.references[0]?.id ?? "");
      expect(seed?.kind).toBe("website");
      expect(direction.matched.length).toBeGreaterThan(0);
      expect(result.records[row]?.map((record) => record.id)).toEqual(
        direction.references.map((ref) => ref.id),
      );
    }
  });

  it("is deterministic for the same brief", () => {
    const input = { brief: "Exclusive minimal architecture studio" };
    expect(suggestDirections(repo, input)).toEqual(suggestDirections(repo, input));
  });

  it("keeps every seed on the requested theme", () => {
    const result = suggestDirections(repo, { brief: "AI developer tool", theme: "dark" });
    expect(result.status).toBe("ok");
    expect(result.directions).toHaveLength(3);
    for (const direction of result.directions) {
      const seed = repo.getAllowedElementById(direction.references[0]?.id ?? "");
      expect(seed?.design?.theme).toBe("dark");
    }
  });

  it("keeps unrelated examples out when no brief word matches", () => {
    const result = suggestDirections(repo, { brief: "zzzz qqqq" });
    expect(result.status).toBe("empty");
    expect(result.briefMatched).toBe(false);
    expect(result.records).toEqual([]);
  });

  it("builds directions from another kind", () => {
    const result = suggestDirections(repo, { brief: "glass", kind: "card" });
    expect(result.status).toBe("ok");
    for (const direction of result.directions) {
      const seed = repo.getAllowedElementById(direction.references[0]?.id ?? "");
      expect(seed?.kind).toBe("card");
    }
  });

  it("rejects invalid input with the failing field", () => {
    const short = suggestDirections(repo, { brief: "x" });
    expect(short.status).toBe("invalid_input");
    expect(short.errors?.[0]?.field).toBe("brief");

    const unknownKind = suggestDirections(repo, { brief: "nice site", kind: "nope" });
    expect(unknownKind.status).toBe("invalid_input");
    expect(unknownKind.errors?.[0]?.field).toBe("kind");

    const extraKey = suggestDirections(repo, { brief: "ok brief", extra: 1 });
    expect(extraKey.status).toBe("invalid_input");
  });

  it("returns empty when no reference of the kind has the requested theme", () => {
    const all = repo.listAllowedElements();
    const kinds = [...new Set(all.map((record) => record.kind))];
    const kind = kinds.find((slug) =>
      all.every((record) => record.kind !== slug || record.design?.theme !== "mixed"),
    );
    if (!kind) {
      // Every kind measures at least one reference as mixed; nothing to assert without inventing data.
      return;
    }
    const result = suggestDirections(repo, { brief: "editorial serif", kind, theme: "mixed" });
    expect(result.status).toBe("empty");
  });

  it("extracts brief terms without stopwords or duplicates", () => {
    expect(parseSearch("A modern, clean website for our AI company", true).terms).toEqual(["clean", "ai"]);
    expect(parseSearch("3D 3d glass", true).terms).toEqual(["3d", "glass"]);
  });
});
