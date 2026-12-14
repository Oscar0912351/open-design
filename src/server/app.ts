import crypto from "node:crypto";
import Fastify, { type FastifyInstance } from "fastify";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import sharp from "sharp";
import type { CatalogRepository } from "../catalog/contract.js";
import { createOpenDesignMcpServer } from "./mcp.js";
import type { Usage } from "./usage.js";

export type AppConfig = {
  repository: CatalogRepository;
  logger?: boolean | undefined;
} & (
  { bearerToken: string; usage?: never } | { usage: Usage; bearerToken?: never }
);

function sha256Digest(value: string): Buffer {
  return crypto.createHash("sha256").update(value, "utf8").digest();
}

function isBearerAuthorized(
  headerValue: string | undefined,
  expectedDigest: Buffer,
): boolean {
  if (!headerValue) return false;
  const match = /^Bearer\s+(.+)$/i.exec(headerValue.trim());
  const presented = match?.[1];
  if (!presented) return false;
  const presentedDigest = sha256Digest(presented);
  return (
    presentedDigest.length === expectedDigest.length &&
    crypto.timingSafeEqual(presentedDigest, expectedDigest)
  );
}

export function buildApp(config: AppConfig): FastifyInstance {
  if (
    !config.usage &&
    (!config.bearerToken || config.bearerToken.trim().length < 16)
  ) {
    throw new Error("bearerToken must be at least 16 characters.");
  }

  const expectedDigest = config.usage
    ? undefined
    : sha256Digest(config.bearerToken);

  const app = Fastify({
    logger: config.logger
      ? {
          // Only log route, status, duration, bytes, and error id; never log queries, keys, or images
          redact: ["req.headers.authorization", "req.headers.cookie"],
          serializers: {
            req: (request: { method: string }) => ({ method: request.method }),
          },
        }
      : false,
    bodyLimit: 256 * 1024,
  });

  app.get("/live", () => {
    return { ok: true };
  });

  app.get("/ready", async (_request, reply) => {
    try {
      const probe = await sharp({
        create: { width: 2, height: 2, channels: 4, background: "#F6F5F1" },
      })
        .png()
        .toBuffer();
      if (probe.length === 0) {
        return await reply
          .code(503)
          .send({ ok: false, reason: "image_engine_failed" });
      }
      const allowedCount = config.repository.listAllowedElements().length;
      return {
        ok: true,
        catalogVersion: config.repository.catalogVersion,
        allowedElements: allowedCount,
      };
    } catch {
      const errorId = crypto.randomUUID();
      return reply
        .code(503)
        .send({ ok: false, errorId, reason: "readiness_check_failed" });
    }
  });

  app.all("/mcp", async (request, reply) => {
    const key = config.usage?.authorize(request.headers.authorization);
    if (
      !key &&
      !(
        expectedDigest &&
        isBearerAuthorized(request.headers.authorization, expectedDigest)
      )
    ) {
      return reply.code(401).send({
        error: "unauthorized",
        message: "Valid Bearer token required.",
      });
    }

    let inspected: string[] = [];
    if (key) {
      const start = performance.now();
      reply.raw.once("finish", () => {
        try {
          config.usage?.record(
            key,
            request.body,
            reply.raw.statusCode,
            performance.now() - start,
            inspected,
          );
        } catch {
          request.log.error("MCP request accounting failed");
        }
      });
    }
    if (request.method !== "POST") {
      return reply.code(405).header("Allow", "POST").send({
        error: "method_not_allowed",
        message: "Stateless MCP endpoint accepts POST requests only.",
      });
    }

    const mcpServer = createOpenDesignMcpServer(config.repository, (ids) => {
      inspected = ids;
    });
    const transport = new StreamableHTTPServerTransport({
      enableJsonResponse: true,
    });

    reply.hijack();
    try {
      await mcpServer.connect(transport);
      await transport.handleRequest(request.raw, reply.raw, request.body);
    } catch {
      const errorId = crypto.randomUUID();
      if (!reply.raw.headersSent) {
        reply.raw.statusCode = 500;
        reply.raw.setHeader("content-type", "application/json");
        reply.raw.end(JSON.stringify({ error: "internal_error", errorId }));
      }
    } finally {
      await transport.close().catch(() => undefined);
      await mcpServer.close().catch(() => undefined);
    }
  });

  return app;
}
