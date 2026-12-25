import path from "node:path";
import sharp from "sharp";
import { expect, it } from "vitest";
import { ManifestCatalogRepository } from "../../src/catalog/manifestAdapter.js";
import { buildApp } from "../../src/server/app.js";
import { inspectElements } from "../../src/catalog/inspect.js";
import { buildSampleDetails, registerDemoWeb } from "../../src/server/web.js";

const repository = await ManifestCatalogRepository.fromFile(
  path.resolve(import.meta.dirname, "../../fixtures/manifest.json"),
);
const root = path.resolve(import.meta.dirname, "../../web/art");
const bearerToken = "demo-web-test-only";

it("builds the same sample details as inspecting every record", async () => {
  const details = buildSampleDetails(repository);
  const records = repository.listAllowedElements();
  expect(details.map((item) => item.id)).toEqual(records.map((record) => record.id));
  for (const [index, record] of records.entries()) {
    const { items } = await inspectElements(repository, {
      ids: [record.id],
      view: "crop",
      images: false,
    });
    expect(JSON.stringify(details[index])).toBe(
      JSON.stringify({ ...items[0], tags: record.tags }),
    );
  }
});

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
    expect(list.json<{ id: string }[]>().map((item) => item.id)).toEqual(
      repository.listAllowedElements().map((item) => item.id),
    );
    expect(list.body).not.toMatch(/cropPath|contextPath|demo-web-test-only/);
    const selected = await app.inject(
      "/api/samples?ids=el-hero-01,missing,el-hero-01",
    );
    expect(selected.json<{ id: string }[]>().map((item) => item.id)).toEqual([
      "el-hero-01",
    ]);
    expect((await app.inject("/api/samples?ids=a&ids=b")).statusCode).toBe(400);
    for (const view of ["crop", "context"]) {
      const image = await app.inject(`/api/samples/el-hero-01/${view}`);
      expect(image.headers["cache-control"]).toContain("no-store");
      expect((await sharp(image.rawPayload).metadata()).width).toBeGreaterThan(
        0,
      );
    }
    expect(
      (await app.inject("/api/samples/el-nav-06/context")).statusCode,
    ).toBe(404);
    expect((await app.inject("/api/samples/missing/crop")).statusCode).toBe(
      404,
    );
  } finally {
    await app.close();
  }
});

it("serves the grid fields in the list and the full record on demand", async () => {
  const app = buildApp({ repository, bearerToken });
  registerDemoWeb(app, repository, root);
  try {
    const list = await app.inject("/api/samples");
    const cards = list.json<{ id: string; source: object }[]>();
    expect(cards.length).toBeGreaterThan(0);
    for (const card of cards) {
      // Grid fields stay; the dialog fetches the rest per reference.
      expect(card).not.toHaveProperty("similar");
      expect(card).not.toHaveProperty("details");
      expect(card).not.toHaveProperty("page");
      expect(card.source).not.toHaveProperty("origin");
      expect(card.source).not.toHaveProperty("rights");
    }
    const first = cards[0]?.id ?? "";
    const one = await app.inject(`/api/samples/${first}`);
    expect(one.statusCode).toBe(200);
    const record = one.json<{
      id: string;
      tags: string[];
      usage: string;
      source: { origin?: string; rights?: string };
    }>();
    expect(record.id).toBe(first);
    expect(record.source.rights).toBeTruthy();
    expect(record.usage).toBeTruthy();
    expect(Array.isArray(record.tags)).toBe(true);
    const etag = one.headers.etag ?? "";
    expect(etag).toBeTruthy();
    const cached = await app.inject({
      url: `/api/samples/${first}`,
      headers: { "if-none-match": etag },
    });
    expect(cached.statusCode).toBe(304);
    // Only ids that passed rights filtering resolve; anything else is a 404.
    expect((await app.inject("/api/samples/not-a-reference")).statusCode).toBe(
      404,
    );
  } finally {
    await app.close();
  }
});
