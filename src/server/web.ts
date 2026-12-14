import fastifyStatic from "@fastify/static";
import type { FastifyInstance } from "fastify";
import type { CatalogRepository } from "../catalog/contract.js";
import { inspectElements, readCodeBundle } from "../catalog/inspect.js";

// Never mount this on a private production catalog.
export function registerDemoWeb(
  app: FastifyInstance,
  repository: CatalogRepository,
  root: string,
) {
  if (
    !["fixtures-v1-a", "fixtures-v1-b", "curated-v2", "curated-v3"].includes(
      repository.catalogVersion,
    )
  ) {
    throw new Error("The web demo only accepts sample catalogs.");
  }
  void app.register(fastifyStatic, { root });
  app.get<{ Querystring: { ids?: string } }>(
    "/api/samples",
    async (request, reply) => {
      const { ids } = request.query;
      if (
        ids !== undefined &&
        (typeof ids !== "string" ||
          ids.length > 1500 ||
          ids.split(",").length > 12)
      ) {
        return reply.code(400).send({ error: "invalid_selection" });
      }
      const selected = ids === undefined ? undefined : new Set(ids.split(","));
      const records = repository
        .listAllowedElements()
        .filter((item) => !selected || selected.has(item.id));
      return Promise.all(
        records.map(async ({ id, tags }) => {
          const { items } = await inspectElements(repository, {
            ids: [id],
            view: "crop",
            images: false,
          });
          const item = items[0];
          if (item?.status !== "ok") throw new Error("Sample unavailable");
          return { ...item, tags };
        }),
      );
    },
  );
  app.get<{ Params: { id: string; view: string } }>(
    "/api/samples/:id/:view",
    async (request, reply) => {
      const { id, view } = request.params;
      const page = repository.getAllowedElementById(id);
      if (view === "original" && page) {
        return reply
          .header("Cache-Control", "private, max-age=3600")
          .sendFile(page.cropPath, repository.resolveAssetPath("."));
      }
      if (view === "code") {
        if (!page?.code)
          return reply.code(404).send({ error: "code_unavailable" });
        return reply
          .header("Cache-Control", "private, max-age=3600")
          .send({ files: await readCodeBundle(repository, page) });
      }
      if (view === "frames" && page?.motionPath) {
        return reply
          .header("Cache-Control", "private, max-age=3600")
          .sendFile(page.motionPath, repository.resolveAssetPath("."));
      }
      const result = await inspectElements(repository, { ids: [id], view });
      const image = result.images[0];
      if (!image) return reply.code(404).send({ error: result.status });
      return reply
        .header("Cache-Control", "private, no-store")
        .type(image.mimeType)
        .send(image.data);
    },
  );
}
