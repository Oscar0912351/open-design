import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { ManifestCatalogRepository } from "../src/catalog/manifestAdapter.js";
import { buildApp } from "../src/server/app.js";
import { registerArchive } from "../src/server/archive.js";
import { consoleRoutes, registeredOrigin } from "../src/server/console.js";
import { Usage } from "../src/server/usage.js";
import { registerDemoWeb, warmDemoWeb } from "../src/server/web.js";

const preview = process.argv.includes("--preview");
const port = Number(process.env.PORT ?? 18975);
const host =
  !preview && process.env.OPEN_DESIGN_CONTAINER === "1"
    ? "0.0.0.0"
    : "127.0.0.1";
const origin = process.env.OPEN_DESIGN_ORIGIN ?? `http://${host}:${port}`;
if (!preview && origin !== registeredOrigin)
  throw new Error(
    "Set OPEN_DESIGN_ORIGIN to the registered Central origin or use npm run preview locally.",
  );
if (preview && origin !== `http://${host}:${port}`)
  throw new Error("Preview must run on loopback.");
const repository = await ManifestCatalogRepository.fromFile(
  path.resolve("fixtures/pages.json"),
);
mkdirSync(".local", { recursive: true, mode: 0o700 });
// Seals new agent keys so their owner can reveal them after verification.
function sealKey() {
  const env = process.env.OPEN_DESIGN_KEY_SECRET?.trim();
  if (env) return Buffer.from(env, "base64");
  const file = preview ? ".local/preview.key" : ".local/console.key";
  try {
    return Buffer.from(readFileSync(file, "utf8").trim(), "base64");
  } catch {
    const key = randomBytes(32);
    writeFileSync(file, key.toString("base64"), { mode: 0o600, flag: "wx" });
    console.warn(`Created ${file}. Keep it with the database to reveal keys.`);
    return key;
  }
}
const usage = new Usage(
  preview ? ".local/preview.sqlite" : ".local/console.sqlite",
  sealKey(),
);
const app = buildApp({ repository, usage, logger: true });
app.addHook("onClose", (_app, done) => {
  usage.close();
  done();
});
void app.register(consoleRoutes, { origin, usage, preview });
registerDemoWeb(app, repository, path.resolve("dist/web"));
if (preview && process.argv.includes("--archive")) {
  await registerArchive(app, path.resolve(".local/archive-review"), port);
  console.log(`Private archive: ${origin}/#archive`);
}
await app.listen({ host, port });
console.log(`Open Design: ${origin}`);
// Warm the sample payload and its compressed forms without delaying listen.
void warmDemoWeb(repository).catch((err: unknown) => {
  app.log.warn({ err }, "demo web warm-up failed");
});
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, () => {
    void app.close();
  });
