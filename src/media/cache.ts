import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { RenderedImageAsset } from "../catalog/contract.js";

/**
 * Bounded cache for rendered catalog images (crops, context views, contact sheets).
 *
 * Entries are derivable only from the published fixtures: the key holds the asset
 * path, the requested rectangle and the response budget, never an owner, key or
 * prompt. Rendered images may therefore be shared between requests.
 *
 * Assets are immutable for the life of the process (one release serves one
 * fixture set), so the key does not need file mtimes. The memory cache is capped
 * by bytes, by entry count and by age; the oldest entry is evicted first.
 *
 * Finished renders are also written to a size-capped directory under `.local`, so
 * a restarted server does not pay for sharp again. The disk key adds a
 * fingerprint of the source files' size and mtime, so new fixtures never serve an
 * old render.
 */
const MAX_TOTAL_BYTES = 96 * 1024 * 1024;
const MAX_ENTRIES = 160;
const TTL_MS = 15 * 60 * 1000;

/** Bump when the encoder changes, so old renders are not served after a release. */
const RENDER_VERSION = 7;
const DISK_ENABLED = process.env.NODE_ENV !== "test";
const DISK_DIR = path.resolve(process.env.OPEN_DESIGN_CACHE_DIR ?? ".local/render-cache");
const DISK_MAX_BYTES = 256 * 1024 * 1024;
const DISK_MAX_ENTRY_BYTES = 8 * 1024 * 1024;
const DISK_HEADROOM = 0.9;

type Entry = { asset: RenderedImageAsset; bytes: number; expires: number };
type DiskMeta = { id: string; mimeType: "image/png" | "image/jpeg"; width: number; height: number };

const entries = new Map<string, Entry>();
const pending = new Map<string, Promise<RenderedImageAsset | null>>();
let totalBytes = 0;

let diskBytes: number | undefined;
let diskPrepared = false;
const diskWrites = new Set<Promise<void>>();

/** Stable short key for a render request. */
export function renderKey(parts: readonly unknown[]): string {
  return createHash("sha256")
    .update(JSON.stringify(parts))
    .digest("base64url")
    .slice(0, 32);
}

/** Size and mtime of every source file, so a fixture change makes a new disk key. */
function fingerprint(files: readonly string[]): string {
  const stamps = files.map((file) => {
    try {
      const stat = fs.statSync(file);
      return `${stat.size}:${Math.round(stat.mtimeMs)}`;
    } catch {
      return "missing";
    }
  });
  return createHash("sha256").update(stamps.join("|")).digest("base64url").slice(0, 12);
}

function diskPaths(key: string): { image: string; meta: string } {
  return {
    image: path.join(DISK_DIR, `${key}.img`),
    meta: path.join(DISK_DIR, `${key}.json`),
  };
}

function prepareDisk(): void {
  if (diskPrepared) return;
  diskPrepared = true;
  try {
    fs.mkdirSync(DISK_DIR, { recursive: true, mode: 0o700 });
    let total = 0;
    for (const name of fs.readdirSync(DISK_DIR)) {
      try {
        total += fs.statSync(path.join(DISK_DIR, name)).size;
      } catch {
        // A file removed between listing and stat adds nothing to the total.
      }
    }
    diskBytes = total;
  } catch {
    diskBytes = -1;
  }
}

/** Drops the oldest files until the directory is back under its byte budget. */
function trimDisk(): void {
  if (diskBytes === undefined || diskBytes < 0) return;
  if (diskBytes <= DISK_MAX_BYTES) return;
  const target = DISK_MAX_BYTES * DISK_HEADROOM;
  let names: string[];
  try {
    names = fs.readdirSync(DISK_DIR);
  } catch {
    return;
  }
  const aged = names
    .map((name) => {
      const file = path.join(DISK_DIR, name);
      try {
        const stat = fs.statSync(file);
        return { file, size: stat.size, mtime: stat.mtimeMs };
      } catch {
        return null;
      }
    })
    .filter((item): item is { file: string; size: number; mtime: number } => item !== null)
    .sort((a, b) => a.mtime - b.mtime);
  for (const item of aged) {
    if (diskBytes <= target) break;
    try {
      fs.rmSync(item.file, { force: true });
      diskBytes -= item.size;
    } catch {
      // A file that cannot be removed is retried on the next write.
    }
  }
}

async function readDisk(key: string): Promise<RenderedImageAsset | null> {
  const paths = diskPaths(key);
  try {
    const raw = await fs.promises.readFile(paths.meta, "utf8");
    const meta: unknown = JSON.parse(raw);
    if (typeof meta !== "object" || meta === null) return null;
    const { id, mimeType, width, height } = meta as Partial<DiskMeta>;
    if (typeof id !== "string" || typeof width !== "number" || typeof height !== "number") return null;
    if (mimeType !== "image/png" && mimeType !== "image/jpeg") return null;
    const data = await fs.promises.readFile(paths.image);
    if (data.length === 0) return null;
    const base64Bytes = Math.ceil(data.length / 3) * 4;
    return { id, mimeType, data, width, height, base64Bytes };
  } catch {
    return null;
  }
}

function writeDisk(key: string, asset: RenderedImageAsset): void {
  if (!DISK_ENABLED) return;
  if (asset.data.length > DISK_MAX_ENTRY_BYTES) return;
  prepareDisk();
  if (diskBytes === undefined || diskBytes < 0) return;
  const paths = diskPaths(key);
  const meta: DiskMeta = {
    id: asset.id,
    mimeType: asset.mimeType,
    width: asset.width,
    height: asset.height,
  };
  diskBytes += asset.data.length;
  const task = (async () => {
    try {
      await fs.promises.writeFile(`${paths.image}.tmp`, asset.data);
      await fs.promises.rename(`${paths.image}.tmp`, paths.image);
      await fs.promises.writeFile(`${paths.meta}.tmp`, JSON.stringify(meta));
      await fs.promises.rename(`${paths.meta}.tmp`, paths.meta);
      trimDisk();
    } catch {
      // A failed disk write only means the next request renders again.
    }
  })();
  diskWrites.add(task);
  void task.finally(() => diskWrites.delete(task));
}

/** Waits for queued disk writes; used before the cache directory is removed. */
export async function flushRenderCache(): Promise<void> {
  await Promise.all([...diskWrites]);
}

function evict() {
  while (
    (totalBytes > MAX_TOTAL_BYTES || entries.size > MAX_ENTRIES) &&
    entries.size > 1
  ) {
    const oldest = entries.keys().next();
    if (oldest.done) return;
    const entry = entries.get(oldest.value);
    entries.delete(oldest.value);
    if (entry) totalBytes -= entry.bytes;
  }
}

function remember(key: string, asset: RenderedImageAsset): void {
  const bytes = asset.data.length + 256;
  if (bytes > MAX_TOTAL_BYTES) return;
  entries.set(key, { asset, bytes, expires: Date.now() + TTL_MS });
  totalBytes += bytes;
  evict();
}

/**
 * Returns the cached render for `key`, or runs `produce` once. Concurrent
 * callers with the same key share one render. `sources` are the asset files the
 * render reads; their size and mtime join the disk key.
 */
export async function cachedRender(
  key: string,
  produce: () => Promise<RenderedImageAsset | null>,
  sources: readonly string[] = [],
): Promise<RenderedImageAsset | null> {
  const hit = entries.get(key);
  if (hit) {
    if (hit.expires > Date.now()) {
      entries.delete(key);
      entries.set(key, hit);
      return hit.asset;
    }
    entries.delete(key);
    totalBytes -= hit.bytes;
  }

  const running = pending.get(key);
  if (running) return running;

  const task = (async () => {
    if (DISK_ENABLED) {
      const diskKey = `${key}-v${RENDER_VERSION}-${fingerprint(sources)}`;
      const cached = await readDisk(diskKey);
      if (cached) {
        remember(key, cached);
        return cached;
      }
      const asset = await produce();
      if (asset) {
        remember(key, asset);
        writeDisk(diskKey, asset);
      }
      return asset;
    }
    const asset = await produce();
    if (asset) remember(key, asset);
    return asset;
  })();
  pending.set(key, task);
  try {
    return await task;
  } finally {
    pending.delete(key);
  }
}

/** Test helper: drops every cached render, in memory and (on request) on disk. */
export function clearRenderCache(options?: { disk?: boolean }): void {
  entries.clear();
  pending.clear();
  totalBytes = 0;
  if (!options?.disk) return;
  diskPrepared = false;
  diskBytes = undefined;
  try {
    fs.rmSync(DISK_DIR, { recursive: true, force: true });
  } catch {
    // Nothing to remove.
  }
}
