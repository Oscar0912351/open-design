import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { browseCatalog } from "../../src/catalog/browse.js";
import { CODE_BUDGET_CHARS, inspectElements, readCodeBundle } from "../../src/catalog/inspect.js";
import { ManifestCatalogRepository } from "../../src/catalog/manifestAdapter.js";
import { buildApp } from "../../src/server/app.js";
import { registerDemoWeb } from "../../src/server/web.js";

describe("published source code", () => {
  let repo: ManifestCatalogRepository;

  beforeAll(async () => {
    repo = await ManifestCatalogRepository.fromFile(path.resolve("fixtures/pages.json"));
  });

  it("lists only references with code when asked and keeps the filter across pages", () => {
    const withCode = repo.listAllowedElements().filter((item) => item.code);
    expect(withCode.length).toBeGreaterThan(100);
    const seen: string[] = [];
    let page = browseCatalog(repo, { code: true, selection: "all", images: false });
    expect(page.mode).toBe("elements");
    expect(page.total).toBe(withCode.length);
    for (let i = 0; i < 3; i++) {
      for (const item of page.items) {
        expect(item.code?.license).toBeTruthy();
        seen.push(item.id);
      }
      if (!page.nextCursor) break;
      const cursor = page.nextCursor;
      expect(browseCatalog(repo, { cursor, images: false }).status).toBe("invalid_input");
      page = browseCatalog(repo, { code: true, selection: "all", cursor, images: false });
    }
    expect(new Set(seen).size).toBe(seen.length);
    expect(browseCatalog(repo, { mode: "index", code: true }).status).toBe("invalid_input");
  });

  it("every code reference is licensed, reusable and has its bundle on disk", async () => {
    for (const item of repo.listAllowedElements()) {
      if (!item.code) continue;
      expect(item.usage).toBe("reusable");
      expect(item.source.rights).toBe("licensed");
      expect(item.code.licenseUrl).toMatch(/^https:\/\//);
      expect(item.code.install ?? item.code.sourceUrl).toBeTruthy();
      if (!item.code.path) continue;
      const files = await readCodeBundle(repo, item);
      expect(files.map((f) => ({ path: f.path, bytes: f.content.length }))).toEqual(item.code.files);
    }
  });

  it("returns the bundled files, one named file, and a pointer when the licence forbids redistribution", async () => {
    const result = await inspectElements(repo, { ids: ["mu-marquee"], view: "code" });
    expect(result).toMatchObject({ status: "ok", imageStatus: "none", images: [] });
    expect(result.items[0]).toMatchObject({ status: "ok", code: { license: "MIT", install: "npx shadcn@latest add @magicui/marquee" } });
    expect(JSON.stringify(result.items)).not.toContain("library/code");
    expect(result.code?.[0]?.files[0]).toMatchObject({ path: "components/ui/marquee.tsx" });
    expect(result.code?.[0]?.files[0]?.content).toContain("export function Marquee");

    const named = await inspectElements(repo, { ids: ["mu-marquee"], view: "code", file: "marquee.tsx" });
    expect(named.code?.[0]?.files.map((f) => f.path)).toEqual(["components/ui/marquee.tsx"]);
    const missing = await inspectElements(repo, { ids: ["mu-marquee"], view: "code", file: "nope.tsx" });
    expect(missing).toMatchObject({ status: "unavailable", items: [{ status: "code_unavailable" }] });
    expect((await inspectElements(repo, { ids: ["mu-marquee"], view: "crop", file: "marquee.tsx" })).status).toBe("invalid_input");

    const pointer = repo.listAllowedElements().find((item) => item.code && !item.code.path);
    if (!pointer) throw new Error("Catalog has no pointer-only code reference");
    const linked = await inspectElements(repo, { ids: [pointer.id], view: "code" });
    expect(linked).toMatchObject({ status: "ok", code: [{ id: pointer.id, files: [], omitted: [] }] });
    expect(linked.items[0]).toMatchObject({ code: { license: "MIT + Commons Clause" } });

    const plain = await inspectElements(repo, { ids: ["site-linear", "mu-marquee"], view: "code" });
    expect(plain).toMatchObject({ status: "partial", items: [{ status: "code_unavailable" }, { status: "ok" }] });
  });

  it("keeps a large bundle inside the response budget and names what it left out", async () => {
    const large = repo
      .listAllowedElements()
      .find((item) => (item.code?.files ?? []).reduce((sum, f) => sum + f.bytes, 0) > CODE_BUDGET_CHARS && (item.code?.files?.length ?? 0) > 1);
    if (!large?.code?.files) throw new Error("Catalog has no large bundle");
    const result = await inspectElements(repo, { ids: [large.id], view: "code" });
    const delivery = result.code?.[0];
    if (!delivery) throw new Error("No delivery");
    const sent = delivery.files.reduce((sum, f) => sum + f.content.length, 0);
    expect(sent).toBeLessThanOrEqual(CODE_BUDGET_CHARS + 300);
    expect(delivery.files.length + delivery.omitted.length).toBe(large.code.files.length);
    const next = delivery.omitted[0];
    if (next) {
      const one = await inspectElements(repo, { ids: [large.id], view: "code", file: next.path });
      expect(one.code?.[0]?.files[0]?.path).toBe(next.path);
    }
  });

  it("serves source to the library and never the bundle path", async () => {
    const app = buildApp({ repository: repo, bearerToken: "code-web-test-only" });
    registerDemoWeb(app, repo, path.resolve("web/art"));
    try {
      const list = await app.inject("/api/samples");
      expect(list.body).not.toMatch(/library\/code|cropPath/);
      const marquee = list.json<{ id: string; code?: { license: string } }[]>().find((item) => item.id === "mu-marquee");
      expect(marquee?.code?.license).toBe("MIT");
      const code = await app.inject("/api/samples/mu-marquee/code");
      expect(code.json<{ files: { path: string }[] }>().files[0]?.path).toBe("components/ui/marquee.tsx");
      expect((await app.inject("/api/samples/site-linear/code")).statusCode).toBe(404);
    } finally {
      await app.close();
    }
  });
});
