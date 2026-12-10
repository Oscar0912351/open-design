import Fastify from 'fastify';
import { createReadStream } from 'node:fs';
import { mkdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import { config } from './config.js';
import { closeDb, query } from './db.js';
import {
  approveReference,
  createPalette,
  createTypographySet,
  getDesignBrief,
  ingestReference,
  linkPatternToReference,
  listPatterns,
  referenceInputSchema,
  searchReferences
} from './designService.js';
import { createMcpServer } from './mcp.js';

const app = Fastify({ logger: true, bodyLimit: 20 * 1024 * 1024 });

app.addHook('onRequest', async (request, reply) => {
  if (request.url === '/health') return;
  if (!config.apiKey) return;
  if (request.headers.authorization !== `Bearer ${config.apiKey}`) {
    await reply.code(401).send({ error: 'unauthorized' });
  }
});

app.get('/health', async () => {
  try {
    await query('SELECT 1');
    return { ok: true, database: 'ok' };
  } catch {
    return { ok: true, database: 'unavailable' };
  }
});

app.post('/api/references', async (request, reply) => {
  try {
    const input = referenceInputSchema.parse(request.body);
    return await ingestReference(input);
  } catch (error) {
    return reply.code(400).send({ error: error instanceof Error ? error.message : 'invalid reference' });
  }
});

app.get('/api/references', async (request) => {
  const q = request.query as Record<string, string | undefined>;
  return searchReferences({
    query: q.query,
    reference_type: q.reference_type,
    product_type: q.product_type,
    style: q.style,
    industry: q.industry,
    surface: q.surface,
    motion_required: q.motion_required === 'true',
    min_quality_score: q.min_quality_score ? Number(q.min_quality_score) : undefined,
    include_candidates: q.include_candidates === 'true',
    limit: q.limit ? Number(q.limit) : 5
  });
});

app.post('/api/references/:id/approve', async (request, reply) => {
  const params = z.object({ id: z.string().uuid() }).parse(request.params);
  const body = z.object({
    quality_score: z.number().int().min(0).max(100),
    why_it_works: z.string().optional(),
    rubric_scores: z.record(z.string(), z.number()).optional()
  }).parse(request.body);

  const reference = await approveReference({ id: params.id, ...body });
  if (!reference) return reply.code(404).send({ error: 'reference_not_found' });
  return reference;
});

const assetUploadSchema = z.object({
  asset_type: z.enum(['screenshot', 'thumbnail', 'video', 'gif', 'palette-image', 'font-specimen']),
  data_base64: z.string().min(1),
  mime_type: z.string().default('image/avif'),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  duration_ms: z.number().int().positive().optional(),
  license_status: z.enum(['unknown', 'internal-only', 'licensed', 'public-domain', 'permission-granted', 'link-only']).default('internal-only')
});

function extensionForMimeType(mimeType: string) {
  const extensions: Record<string, string> = {
    'image/avif': 'avif',
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'video/mp4': 'mp4'
  };
  return extensions[mimeType] ?? 'bin';
}

app.post('/api/references/:id/assets', async (request, reply) => {
  const params = z.object({ id: z.string().uuid() }).parse(request.params);
  const body = assetUploadSchema.parse(request.body);
  const exists = await query('SELECT id FROM refs_references WHERE id = $1', [params.id]);
  if (!exists.rowCount) return reply.code(404).send({ error: 'reference_not_found' });

  const data = Buffer.from(body.data_base64, 'base64');
  if (!data.length) return reply.code(400).send({ error: 'empty_asset' });
  if (data.length > 15 * 1024 * 1024) return reply.code(413).send({ error: 'asset_too_large' });

  const assetId = randomUUID();
  const dir = path.join(config.assetDir, params.id);
  await mkdir(dir, { recursive: true });
  const storagePath = path.join(dir, `${assetId}.${extensionForMimeType(body.mime_type)}`);
  await writeFile(storagePath, data);

  const result = await query(
    `INSERT INTO assets (id, reference_id, asset_type, storage_path, width, height, duration_ms, license_status, mime_type)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
     RETURNING id, reference_id, asset_type, width, height, duration_ms, license_status, mime_type, created_at`,
    [assetId, params.id, body.asset_type, storagePath, body.width ?? null, body.height ?? null, body.duration_ms ?? null, body.license_status, body.mime_type]
  );
  return { ...result.rows[0], url: `/api/assets/${assetId}/file` };
});

app.get('/api/assets/:id/file', async (request, reply) => {
  const params = z.object({ id: z.string().uuid() }).parse(request.params);
  const result = await query<{ storage_path: string; mime_type: string }>(
    'SELECT storage_path, mime_type FROM assets WHERE id = $1',
    [params.id]
  );
  const asset = result.rows[0];
  if (!asset) return reply.code(404).send({ error: 'asset_not_found' });
  try {
    const fileStat = await stat(asset.storage_path);
    reply.header('content-type', asset.mime_type);
    reply.header('content-length', fileStat.size);
    reply.header('cache-control', 'private, max-age=3600');
    return reply.send(createReadStream(asset.storage_path));
  } catch {
    return reply.code(404).send({ error: 'asset_file_missing' });
  }
});

app.post('/api/palettes', async (request, reply) => {
  try {
    const body = z.object({
      reference_id: z.string().uuid().optional(),
      name: z.string().min(1),
      colors: z.array(z.unknown()),
      mood: z.string().optional(),
      usage_notes: z.string().optional(),
      quality_score: z.number().int().min(0).max(100).optional()
    }).parse(request.body);
    return await createPalette(body);
  } catch (error) {
    return reply.code(400).send({ error: error instanceof Error ? error.message : 'invalid_palette' });
  }
});

app.post('/api/typography-sets', async (request, reply) => {
  try {
    const body = z.object({
      reference_id: z.string().uuid().optional(),
      display_font: z.string().optional(),
      body_font: z.string().optional(),
      mono_font: z.string().optional(),
      type_scale: z.record(z.string(), z.unknown()).optional(),
      usage_notes: z.string().optional(),
      quality_score: z.number().int().min(0).max(100).optional()
    }).parse(request.body);
    return await createTypographySet(body);
  } catch (error) {
    return reply.code(400).send({ error: error instanceof Error ? error.message : 'invalid_typography_set' });
  }
});

app.post('/api/references/:id/patterns', async (request, reply) => {
  const params = z.object({ id: z.string().uuid() }).parse(request.params);
  const body = z.object({
    pattern_id: z.string().uuid().optional(),
    pattern_name: z.string().optional()
  }).parse(request.body);
  const linked = await linkPatternToReference({ reference_id: params.id, ...body });
  if (!linked) return reply.code(404).send({ error: 'pattern_not_found' });
  return { linked: true, pattern_id: linked.pattern_id };
});

app.get('/api/patterns', async (request) => {
  const q = request.query as Record<string, string | undefined>;
  return listPatterns({
    category: q.category,
    quality_threshold: q.quality_threshold ? Number(q.quality_threshold) : undefined,
    limit: q.limit ? Number(q.limit) : 10
  });
});

app.post('/api/design-brief', async (request) => {
  const body = z.object({
    product_type: z.string().optional(),
    surface: z.string().optional(),
    industry: z.string().optional(),
    audience: z.string().optional(),
    desired_personality: z.string().optional(),
    constraints: z.string().optional(),
    references_wanted: z.number().int().min(1).max(10).optional()
  }).parse(request.body ?? {});
  return getDesignBrief(body);
});

app.post('/mcp', async (request, reply) => {
  reply.hijack();
  const server = createMcpServer();
  try {
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    await server.connect(transport);
    await transport.handleRequest(request.raw, reply.raw, request.body);
    reply.raw.on('close', () => {
      void transport.close();
      void server.close();
    });
  } catch (error) {
    request.log.error(error);
    if (!reply.raw.headersSent) {
      reply.raw.writeHead(500, { 'content-type': 'application/json' });
      reply.raw.end(JSON.stringify({
        jsonrpc: '2.0',
        error: { code: -32603, message: 'Internal server error' },
        id: null
      }));
    }
  }
});

const methodNotAllowed = {
  jsonrpc: '2.0',
  error: { code: -32000, message: 'Method not allowed.' },
  id: null
};
app.get('/mcp', async (_request, reply) => reply.code(405).send(methodNotAllowed));
app.delete('/mcp', async (_request, reply) => reply.code(405).send(methodNotAllowed));

async function start() {
  await app.listen({ host: config.host, port: config.port });
}

process.on('SIGINT', async () => {
  await app.close();
  await closeDb();
  process.exit(0);
});

process.on('SIGTERM', async () => {
  await app.close();
  await closeDb();
  process.exit(0);
});

start().catch((error) => {
  app.log.error(error);
  process.exit(1);
});
