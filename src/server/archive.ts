import { createReadStream } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import sharp from "sharp";
import { z } from "zod";

const filename = z.string().regex(/^[a-z0-9-]+\.(avif|webp)$/);
const candidate = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  source: z.string().min(1),
  origin: z.url({ protocol: /^https$/ }),
  attribution: z.url({ protocol: /^https$/ }),
  kind: z.string(),
  title: z.string(),
  note: z.string().nullable(),
  img: filename,
  viewport: z.enum(["mobile", "desktop"]).optional(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  full: z.object({ filename, width: z.number(), height: z.number() }),
  rights: z.literal("internal-only"),
  allowModelTransfer: z.literal(false),
  usage: z.literal("inspiration"),
});

// The archive is a separate browser-only projection, never an MCP repository.
export async function registerArchive(
  app: FastifyInstance,
  root: string,
  port: number,
) {
  const records = z
    .array(candidate)
    .parse(
      JSON.parse(await readFile(path.join(root, "candidates.json"), "utf8")),
    );
  const files = new Map<string, string>();
  const pages = new Map<
    string,
    {
      id: string;
      title: string;
      details: { id: string; title: string; kind: string }[];
    }
  >();
  const items = records.map((record) => {
    const { id, kind, origin, attribution, width, height, full } = record;
    const key = full.filename;
    const page = pages.get(key) ?? {
      id: `archive-${path.parse(key).name}`,
      title: record.source,
      details: [],
    };
    pages.set(key, page);
    files.set(page.id, key);
    files.set(id, record.img);
    const title = `${record.source} / ${record.title}`;
    page.details.push({ id, title, kind });
    return {
      id,
      title,
      kind,
      width,
      height,
      page: { id: page.id, title: page.title },
      viewport: record.viewport ?? "desktop",
      usage: "inspiration",
      alt: title,
      tags: [record.source, kind],
      source: { title: record.source, origin, rights: record.rights },
      observation:
        record.note ??
        "Proposed crop. Check placement against the original page.",
      attribution,
      archive: true,
    };
  });
  const websites = Array.from(pages, ([file, page]) => {
    const record = records.find((r) => r.full.filename === file);
    if (!record) throw new Error("Missing archive source");
    return {
      ...page,
      kind: "website",
      width: record.full.width,
      height: record.full.height,
      viewport: "desktop",
      usage: "inspiration",
      alt: `${page.title} full website`,
      tags: [record.source, "website"],
      archive: true,
      attribution: record.attribution,
      source: {
        title: record.source,
        origin: record.origin,
        rights: record.rights,
      },
    };
  });
  void app.register((local, _options, ready) => {
    local.addHook("onRequest", (req, reply, done) => {
      void reply
        .header("Cache-Control", "private, no-store")
        .header("Cross-Origin-Resource-Policy", "same-origin");
      if (
        req.ip !== "127.0.0.1" ||
        req.headers.host !== `127.0.0.1:${port}` ||
        !["same-origin", "none"].includes(req.headers["sec-fetch-site"] ?? "")
      ) {
        void reply.code(403).send();
        return;
      }
      done();
    });
    local.get("/api/archive", () => [...websites, ...items]);
    local.get<{ Params: { id: string }; Querystring: { cover?: string } }>(
      "/api/archive/:id",
      async (req, reply) => {
        const file = files.get(req.params.id);
        if (!file) return reply.code(404).send();
        if (req.query.cover === "1" && req.params.id.startsWith("archive-")) {
          const cover = await sharp(path.join(root, file))
            .resize(744, 480, { position: "top" })
            .webp({ quality: 85 })
            .toBuffer();
          return reply.type("image/webp").send(cover);
        }
        const mime = file.endsWith(".webp") ? "image/webp" : "image/avif";
        return reply.type(mime).send(createReadStream(path.join(root, file)));
      },
    );
    ready();
  });
}
