import crypto from "node:crypto";
import path from "node:path";
import { ManifestCatalogRepository } from "../src/catalog/manifestAdapter.js";
import { buildApp } from "../src/server/app.js";
import { registerDemoWeb } from "../src/server/web.js";

function parseCatalogArg(argv: string[]): "default" | "swapped" {
  const arg = argv.find((a) => a.startsWith("--catalog="));
  if (arg === "--catalog=swapped") return "swapped";
  return "default";
}

async function main(): Promise<void> {
  const catalogChoice = parseCatalogArg(process.argv.slice(2));
  const manifestName =
    catalogChoice === "swapped" ? "manifest-swapped.json" : "manifest.json";
  const manifestPath = path.resolve(import.meta.dirname, "../fixtures", manifestName);
  const repository = await ManifestCatalogRepository.fromFile(manifestPath);

  const port = Number.parseInt(process.env["PORT"] ?? "18975", 10);
  const host = "127.0.0.1";
  const bearerToken =
    process.env["OPEN_DESIGN_DEMO_KEY"] ??
    `od_demo_${crypto.randomBytes(20).toString("hex")}`;

  const app = buildApp({
    repository,
    bearerToken,
    logger: true,
  });

  if (process.argv.includes("--web")) {
    registerDemoWeb(app, repository, path.resolve("dist/web"));
    console.log(`Open Design: http://${host}:${port}/`);
  }
  await app.listen({ host, port });

  const endpoint = `http://${host}:${port}/mcp`;
  console.log("");
  console.log("Open Design v1 (Phase 1 MCP Prototype) running on loopback.");
  console.log(`  Catalog : ${catalogChoice} (${repository.catalogVersion}, ${repository.listAllowedElements().length} elements)`);
  console.log(`  Endpoint: ${endpoint}`);
  console.log(`  Ready   : http://${host}:${port}/ready`);
  console.log(`  Header  : Authorization: Bearer ${bearerToken}`);
  console.log("");
  console.log("Example MCP client configuration (Streamable HTTP):");
  console.log(
    JSON.stringify(
      {
        mcpServers: {
          "open-design-local": {
            type: "http",
            url: endpoint,
            headers: {
              Authorization: `Bearer ${bearerToken}`,
            },
          },
        },
      },
      null,
      2,
    ),
  );
  console.log("");
  console.log("Tip: pass --catalog=swapped for Trial B of tests/vision/protocol.md.");

  const shutdown = (): void => {
    void app.close().finally(() => process.exit(0));
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

await main();
