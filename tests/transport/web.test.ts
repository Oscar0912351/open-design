import path from "node:path";
import sharp from "sharp";
import { expect, it } from "vitest";
import { ManifestCatalogRepository } from "../../src/catalog/manifestAdapter.js";
import { buildApp } from "../../src/server/app.js";
import { registerDemoWeb } from "../../src/server/web.js";

const repository = await ManifestCatalogRepository.fromFile(
  path.resolve(import.meta.dirname, "../../fixtures/manifest.json"),
);
const root = path.resolve(import.meta.dirname, "../../web/art");
const bearerToken = "demo-web-test-only";

it("keeps sample routes off the MCP-only server", async () => {
  const app = buildApp({ repository, bearerToken });
  try {
    expect((await app.inject("/api/samples")).statusCode).toBe(404);
  } finally {
    await app.close();
  }
});

it("only exposes approved sample metadata and rendered views", async () => {
  const app = buildApp({ repository, bearerToken });
  registerDemoWeb(app, repository, root);
  try {
    const list = await app.inject("/api/samples");
    expect(list.json<{ id: string }[]>().map(item => item.id)).toEqual(
      repository.listAllowedElements().map(item => item.id),
    );
    expect(list.body).not.toMatch(/cropPath|contextPath|demo-web-test-only/);
    for (const view of ["crop", "context"]) {
      const image = await app.inject(`/api/samples/el-hero-01/${view}`);
      expect(image.headers["cache-control"]).toContain("no-store");
      expect((await sharp(image.rawPayload).metadata()).width).toBeGreaterThan(0);
    }
    expect((await app.inject("/api/samples/el-nav-06/context")).statusCode).toBe(404);
    expect((await app.inject("/api/samples/missing/crop")).statusCode).toBe(404);
  } finally {
    await app.close();
  }
});
