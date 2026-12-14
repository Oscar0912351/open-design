import type { AddressInfo } from "node:net";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { FastifyInstance } from "fastify";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ManifestCatalogRepository } from "../../src/catalog/manifestAdapter.js";
import { buildApp } from "../../src/server/app.js";

const manifestPath = path.resolve(import.meta.dirname, "../../fixtures/manifest.json");
const TEST_TOKEN = "od_test_token_0123456789abcdef";

function extractImages(
  content: Array<{ type: string; data?: string; mimeType?: string; text?: string }>,
): Array<{ data: string; mimeType: string }> {
  return content
    .filter(
      (block): block is { type: "image"; data: string; mimeType: string } =>
        block.type === "image" &&
        typeof block.data === "string" &&
        typeof block.mimeType === "string",
    )
    .map((b) => ({ data: b.data, mimeType: b.mimeType }));
}

describe("Task 05 MCP Streamable HTTP transport", () => {
  let app: FastifyInstance;
  let trial: FastifyInstance;
  let baseUrl: string;
  let repo: ManifestCatalogRepository;

  beforeAll(async () => {
    repo = await ManifestCatalogRepository.fromFile(path.resolve("fixtures/pages.json"));
    trial = buildApp({ repository: await ManifestCatalogRepository.fromFile(manifestPath), bearerToken: TEST_TOKEN });
    await trial.listen({ host: "127.0.0.1", port: 0 });
    app = buildApp({ repository: repo, bearerToken: TEST_TOKEN });
    await app.listen({ host: "127.0.0.1", port: 0 });
    const addr = app.server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await app.close();
    await trial.close();
  });

  async function createClient(server = app): Promise<{
    client: Client;
    transport: StreamableHTTPClientTransport;
  }> {
    const addr = server.server.address() as AddressInfo;
    const transport = new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${addr.port}/mcp`), {
      requestInit: {
        headers: {
          Authorization: `Bearer ${TEST_TOKEN}`,
        },
      },
    });
    const client = new Client({ name: "open-design-test-client", version: "1.0.0" });
    await client.connect(transport);
    return { client, transport };
  }

  it("rejects unauthorized MCP requests and exposes /live and /ready", async () => {
    const unauth = await fetch(`${baseUrl}/mcp`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    });
    expect(unauth.status).toBe(401);

    const live = await fetch(`${baseUrl}/live`);
    expect(live.status).toBe(200);

    const ready = await fetch(`${baseUrl}/ready`);
    expect(ready.status).toBe(200);
    const readyBody = (await ready.json()) as { ok: boolean; allowedElements: number };
    expect(readyBody.ok).toBe(true);
    expect(readyBody.allowedElements).toBe(repo.listAllowedElements().length);
  });

  it("discovers standalone websites, reads linked details, the last page slice and motion frames", async () => {
    const { client } = await createClient();
    try {
      const browse = await client.callTool({ name: "explore_elements", arguments: { kind: "website", images: false } });
      const records = repo.listAllowedElements();
      expect(browse.structuredContent).toMatchObject({ total: records.filter(item => item.kind === "website").length });
      const heroes = await client.callTool({ name: "explore_elements", arguments: { kind: "hero" } });
      expect(heroes.structuredContent).toMatchObject({
        total: records.filter(item => item.kind === "hero").length, imageStatus: "included",
      });
      const inspect = (id: string, slice?: number) => client.callTool({
        name: "inspect_elements", arguments: { ids: [id], view: "crop", slice, images: slice !== undefined },
      });
      expect((await inspect("site-ref-dedly")).structuredContent).toMatchObject({ items: [{ details: [] }] });
      expect((await inspect("site-linear-hero")).structuredContent).toMatchObject({
        items: [{ page: { id: "site-linear" }, source: { owner: "Linear", rights: "reference" } }],
      });
      const result = await inspect("site-clerk", 8);
      expect(result.structuredContent).toMatchObject({
        items: [{
          sliceCount: 8,
          slice: 8,
          details: [
            { id: "site-clerk-hero" },
            { id: "site-clerk-authentication" },
            { id: "site-clerk-billing" },
            { id: "site-clerk-sdk" },
          ],
        }],
      });
      const [image] = extractImages(result.content as { type: string; data?: string; mimeType?: string }[]);
      const returned = sharp(Buffer.from(image?.data ?? "", "base64"));
      const returnedMeta = await returned.metadata();
      expect(returnedMeta.width).toBe(1440);
      expect(returnedMeta.height).toBe(628);
      const pixels = await returned.removeAlpha().raw().toBuffer();
      const expected = await sharp(repo.resolveAssetPath("library/sites/clerk-full.avif"))
        .extract({ top: 7000, left: 0, width: 1440, height: 628 }).removeAlpha().raw().toBuffer();
      // The slice is the requested region at full resolution; lossy encoding may
      // soften pixels, so compare by mean channel difference instead of equality.
      expect(pixels.length).toBe(expected.length);
      let totalDifference = 0;
      for (let i = 0; i < pixels.length; i += 1) totalDifference += Math.abs((pixels[i] ?? 0) - (expected[i] ?? 0));
      expect(totalDifference / pixels.length).toBeLessThan(6);
      expect((await inspect("site-clerk", 9)).structuredContent).toMatchObject({ status: "unavailable" });
      for (const withdrawn of ["loopy", "chiang-v4", "site-tempo", "ref-mizu", "archive-linear-full", "el-nav-05"]) {
        expect((await inspect(withdrawn)).structuredContent).toMatchObject({ status: "unavailable" });
      }

      const moving = records.find(item => item.motionPath && !item.code);
      if (!moving) throw new Error("Catalog has no motion reference");
      const motion = await client.callTool({ name: "inspect_elements", arguments: { ids: [moving.id], view: "motion" } });
      expect(motion.structuredContent).toMatchObject({
        status: "ok",
        view: "motion",
        items: [{ id: moving.id, motionFrames: moving.motionFrames, source: { rights: "reference" } }],
      });
      const [frames] = extractImages(motion.content as { type: string; data?: string; mimeType?: string }[]);
      const sheet = await sharp(Buffer.from(frames?.data ?? "", "base64")).metadata();
      expect(sheet.width).toBeGreaterThan(1000);
      const still = await client.callTool({ name: "inspect_elements", arguments: { ids: ["site-linear"], view: "motion" } });
      expect(still.structuredContent).toMatchObject({ status: "unavailable", items: [{ status: "motion_unavailable" }] });

      const listed = await client.callTool({ name: "explore_elements", arguments: { code: true, query: "marquee", images: false } });
      expect(JSON.stringify(listed.content)).toContain("mu-marquee");
      expect(JSON.stringify(listed.content)).toContain("code MIT");
      const source = await client.callTool({ name: "inspect_elements", arguments: { ids: ["mu-marquee"], view: "code" } });
      expect(source.structuredContent).toMatchObject({ status: "ok", view: "code", items: [{ code: { license: "MIT" } }] });
      const blocks = (source.content as { type: string; text?: string }[]).map(block => block.text ?? "");
      expect(extractImages(source.content as { type: string }[])).toHaveLength(0);
      expect(blocks[0]).toContain("npx shadcn@latest add @magicui/marquee");
      expect(blocks.some(text => text.startsWith("File components/ui/marquee.tsx for mu-marquee") && text.includes("export function Marquee"))).toBe(true);
    } finally {
      await client.close();
    }
  });

  it("lists exactly three read-only tools, browses with real decoded image blocks, and inspects two chosen IDs in exact order", async () => {
    const { client, transport } = await createClient(trial);
    try {
      const listed = await client.listTools();
      expect(listed.tools.map((t) => t.name).sort()).toEqual([
        "explore_elements",
        "inspect_elements",
        "suggest_directions",
      ]);

      // 1. Visual index
      const indexCall = await client.callTool({ name: "explore_elements", arguments: {} });
      const indexContent = indexCall.content as Array<{
        type: string;
        data?: string;
        mimeType?: string;
        text?: string;
      }>;
      const indexImages = extractImages(indexContent);
      expect(indexImages.length).toBe(1);
      const indexImgMeta = await sharp(Buffer.from(indexImages[0]?.data ?? "", "base64")).metadata();
      // Rendered images are the smaller of PNG and JPEG; the block must match the bytes.
      expect(["png", "jpeg"]).toContain(indexImgMeta.format);
      expect(indexImages[0]?.mimeType).toBe(`image/${indexImgMeta.format}`);
      expect(indexImgMeta.width).toBeGreaterThan(200);

      // 2. Browse navigation page 1 & page 2
      const navPage1 = await client.callTool({
        name: "explore_elements",
        arguments: { kind: "navigation", limit: 6 },
      });
      const nav1Content = navPage1.content as Array<{
        type: string;
        data?: string;
        mimeType?: string;
        text?: string;
      }>;
      const nav1Images = extractImages(nav1Content);
      expect(nav1Images.length).toBe(1);
      const nav1SheetMeta = await sharp(Buffer.from(nav1Images[0]?.data ?? "", "base64")).metadata();
      expect(nav1SheetMeta.width).toBeLessThanOrEqual(1536);
      expect(nav1SheetMeta.height).toBeLessThanOrEqual(1536);

      const nav1Struct = navPage1.structuredContent as {
        status: string;
        nextCursor: string | null;
        items: Array<{ id: string }>;
      };
      expect(nav1Struct.status).toBe("ok");
      expect(nav1Struct.nextCursor).not.toBeNull();
      // Ensure base64 image data is never stuffed into text or structuredContent
      expect(JSON.stringify(nav1Struct)).not.toContain("iVBORw0KGgo");

      const navPage2 = await client.callTool({
        name: "explore_elements",
        arguments: { kind: "navigation", limit: 6, cursor: nav1Struct.nextCursor },
      });
      const nav2Struct = navPage2.structuredContent as {
        status: string;
        items: Array<{ id: string }>;
        nextCursor: string | null;
      };
      expect(nav2Struct.status).toBe("ok");
      expect(nav2Struct.items.length).toBe(2);
      expect(nav2Struct.nextCursor).toBeNull();

      // 3. Inspect two chosen IDs in explicit reverse order (el-nav-05 before el-nav-04)
      const inspectCall = await client.callTool({
        name: "inspect_elements",
        arguments: { ids: ["el-nav-05", "el-nav-04"], view: "crop" },
      });
      const inspectContent = inspectCall.content as Array<{
        type: string;
        data?: string;
        mimeType?: string;
        text?: string;
      }>;
      const inspectImages = extractImages(inspectContent);
      expect(inspectImages.length).toBe(2);

      // Verify text ID precedes each image block in exact requested order
      const firstImageIdx = inspectContent.findIndex((b) => b.type === "image");
      expect(inspectContent[firstImageIdx - 1]?.text).toContain("el-nav-05");
      const secondImageIdx = inspectContent.findIndex(
        (b, idx) => idx > firstImageIdx && b.type === "image",
      );
      expect(inspectContent[secondImageIdx - 1]?.text).toContain("el-nav-04");

      for (const img of inspectImages) {
        const meta = await sharp(Buffer.from(img.data, "base64")).metadata();
        expect(meta.width).toBe(1200);
        expect(meta.height).toBe(84);
      }

      // 4. images=false returns zero image blocks
      const textOnly = await client.callTool({
        name: "explore_elements",
        arguments: { kind: "hero", images: false },
      });
      const textOnlyImages = extractImages(
        textOnly.content as Array<{ type: string; data?: string; mimeType?: string }>,
      );
      expect(textOnlyImages.length).toBe(0);
      expect((textOnly.structuredContent as { imageStatus: string }).imageStatus).toBe(
        "omitted_by_request",
      );

      // 5. Unknown ID returns unavailable; unknown kind returns empty
      const missingId = await client.callTool({
        name: "inspect_elements",
        arguments: { ids: ["el-unknown-999"], view: "crop" },
      });
      expect((missingId.structuredContent as { status: string }).status).toBe("unavailable");

      const emptyKind = await client.callTool({
        name: "explore_elements",
        arguments: { kind: "nonexistent-category" },
      });
      expect((emptyKind.structuredContent as { status: string }).status).toBe("empty");
      expect(
        extractImages(
          emptyKind.content as Array<{ type: string; data?: string; mimeType?: string }>,
        ).length,
      ).toBe(0);
    } finally {
      await transport.close();
      await client.close();
    }
  });

  it("sends agent instructions, the design prompt and one direction sheet with three directions", async () => {
    const { client } = await createClient();
    try {
      const instructions = client.getInstructions() ?? "";
      expect(instructions).toContain("suggest_directions");
      expect(instructions).toContain("inspect_elements");

      const prompts = await client.listPrompts();
      expect(prompts.prompts.map((p) => p.name)).toContain("design_with_references");
      const prompt = await client.getPrompt({
        name: "design_with_references",
        arguments: { brief: "luxury hotel" },
      });
      expect(prompt.messages).toHaveLength(1);
      const message = prompt.messages[0];
      if (!message) throw new Error("Expected one prompt message");
      expect(message.content).toMatchObject({ type: "text" });
      expect((message.content as { text: string }).text.startsWith("Design brief: luxury hotel")).toBe(true);

      const directions = await client.callTool({
        name: "suggest_directions",
        arguments: { brief: "Exclusive minimal architecture studio" },
      });
      const blocks = directions.content as Array<{
        type: string;
        data?: string;
        mimeType?: string;
        text?: string;
      }>;
      const images = extractImages(blocks);
      expect(images).toHaveLength(1);
      const sheet = await sharp(Buffer.from(images[0]?.data ?? "", "base64")).metadata();
      expect(["png", "jpeg"]).toContain(sheet.format);
      expect(images[0]?.mimeType).toBe(`image/${sheet.format}`);
      expect(sheet.width).toBeLessThanOrEqual(1536);
      expect(sheet.height).toBeLessThanOrEqual(1536);

      const text = blocks.filter((b) => b.type === "text").map((b) => b.text ?? "").join("\n");
      for (const letter of ["A.", "B.", "C."]) expect(text).toContain(letter);

      const structured = directions.structuredContent as Record<string, unknown> & {
        directions: unknown[];
      };
      expect(structured.directions).toHaveLength(3);
      expect(structured).not.toHaveProperty("records");
      expect(JSON.stringify(structured)).not.toContain("iVBORw0KGgo");

      const bad = await client.callTool({ name: "suggest_directions", arguments: { brief: "x" } });
      expect(bad.isError).toBe(true);

      const textOnly = await client.callTool({
        name: "suggest_directions",
        arguments: { brief: "editorial serif", images: false },
      });
      expect(
        extractImages(textOnly.content as Array<{ type: string; data?: string; mimeType?: string }>),
      ).toHaveLength(0);
    } finally {
      await client.close();
    }
  });
});
