import Fastify, { type FastifyReply } from 'fastify';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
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
import { authenticateBearerToken, principalActor, type Principal } from './auth.js';

const app = Fastify({ logger: true, bodyLimit: 20 * 1024 * 1024 });
const webDir = path.resolve(process.cwd(), 'web');
const publicPaths = new Set([
  '/health',
  '/',
  '/app',
  '/app/',
  '/oauth-callback',
  '/styles.css',
  '/landing.js',
  '/app.js',
  '/favicon.svg',
  '/api/auth/config',
  '/api/auth/ossi/exchange',
  '/api/auth/ossi/refresh',
  '/api/auth/ossi/2fa'
]);

app.addHook('onRequest', async (request, reply) => {
  const pathname = request.url.split('?')[0];
  if (publicPaths.has(pathname) || pathname.startsWith('/api/public-')) return;
  const match = /^Bearer\s+(.+)$/.exec(String(request.headers.authorization ?? ''));
  const principal = match ? await authenticateBearerToken(match[1]) : null;
  if (!principal) {
    await reply.code(401).send({ error: 'unauthorized' });
    return;
  }
  (request as typeof request & { principal?: Principal }).principal = principal;
});

app.addHook('onResponse', async (request, reply) => {
  const pathname = request.url.split('?')[0];
  if (!pathname.startsWith('/api') && pathname !== '/mcp') return;
  if (pathname.startsWith('/api/public-')) return;
  try {
    await query(
      `INSERT INTO api_requests (method, path, status_code, duration_ms, user_agent, client_kind, actor_type, actor_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        request.method,
        pathname,
        reply.statusCode,
        Math.round((request as typeof request & { elapsedTime?: number }).elapsedTime ?? 0),
        String(request.headers['user-agent'] ?? '').slice(0, 240) || null,
        pathname === '/mcp' ? 'mcp' : 'api',
        principalActor((request as typeof request & { principal?: Principal }).principal).actorType,
        principalActor((request as typeof request & { principal?: Principal }).principal).actorId
      ]
    );
  } catch (error) {
    request.log.warn(error, 'failed to record api request');
  }
});

async function sendWebFile(reply: FastifyReply, filename: string, contentType: string) {
  try {
    const file = await readFile(path.join(webDir, filename));
    reply.header('content-type', contentType);
    reply.header('cache-control', filename.endsWith('.html') ? 'no-cache' : 'public, max-age=300');
    return reply.send(file);
  } catch {
    return reply.code(404).send({ error: 'not_found' });
  }
}

app.get('/', async (_request, reply) => sendWebFile(reply, 'index.html', 'text/html; charset=utf-8'));
app.get('/app', async (_request, reply) => sendWebFile(reply, 'app.html', 'text/html; charset=utf-8'));
app.get('/app/', async (_request, reply) => sendWebFile(reply, 'app.html', 'text/html; charset=utf-8'));
app.get('/oauth-callback', async (_request, reply) => sendWebFile(reply, 'app.html', 'text/html; charset=utf-8'));
app.get('/styles.css', async (_request, reply) => sendWebFile(reply, 'styles.css', 'text/css; charset=utf-8'));
app.get('/landing.js', async (_request, reply) => sendWebFile(reply, 'landing.js', 'text/javascript; charset=utf-8'));
app.get('/app.js', async (_request, reply) => sendWebFile(reply, 'app.js', 'text/javascript; charset=utf-8'));
app.get('/favicon.svg', async (_request, reply) => sendWebFile(reply, 'favicon.svg', 'image/svg+xml'));

app.get('/health', async () => {
  try {
    await query('SELECT 1');
    return { ok: true, database: 'ok' };
  } catch {
    return { ok: true, database: 'unavailable' };
  }
});

app.get('/api/public-stats', async () => {
  const result = await query<{
    approved_references: string;
    assets: string;
    palettes: string;
    typography_sets: string;
    patterns: string;
    average_quality: string | null;
  }>(
    `SELECT
      (SELECT count(*) FROM refs_references WHERE quality_status = 'approved') AS approved_references,
      (SELECT count(*) FROM assets) AS assets,
      (SELECT count(*) FROM color_palettes) AS palettes,
      (SELECT count(*) FROM typography_sets) AS typography_sets,
      (SELECT count(*) FROM patterns) AS patterns,
      (SELECT round(avg(quality_score)::numeric, 1)::text FROM refs_references WHERE quality_status = 'approved') AS average_quality`
  );
  const row = result.rows[0];
  return {
    approved_references: Number(row.approved_references),
    assets: Number(row.assets),
    palettes: Number(row.palettes),
    typography_sets: Number(row.typography_sets),
    patterns: Number(row.patterns),
    average_quality: row.average_quality === null ? null : Number(row.average_quality)
  };
});

app.get('/api/stats', async () => {
  const publicStats = await query<{ count: string }>(
    `SELECT count(*) FROM api_requests WHERE created_at > now() - interval '24 hours'`
  );
  const clientStats = await query<{ client_kind: string; count: string }>(
    `SELECT client_kind, count(*) FROM api_requests WHERE created_at > now() - interval '24 hours' GROUP BY client_kind`
  );
  const latency = await query<{ avg_ms: string | null; p95_ms: string | null }>(
    `SELECT round(avg(duration_ms)::numeric, 1)::text AS avg_ms,
            round(percentile_cont(0.95) within group (order by duration_ms)::numeric, 1)::text AS p95_ms
     FROM api_requests
     WHERE created_at > now() - interval '24 hours'`
  );
  return {
    requests_24h: Number(publicStats.rows[0]?.count ?? 0),
    clients_24h: Object.fromEntries(clientStats.rows.map((row) => [row.client_kind, Number(row.count)])),
    avg_ms_24h: latency.rows[0]?.avg_ms === null ? null : Number(latency.rows[0]?.avg_ms),
    p95_ms_24h: latency.rows[0]?.p95_ms === null ? null : Number(latency.rows[0]?.p95_ms)
  };
});

app.get('/api/requests', async (request) => {
  const q = request.query as Record<string, string | undefined>;
  const limit = Math.min(Math.max(Number(q.limit ?? 50), 1), 200);
  const result = await query(
    `SELECT id, created_at, method, path, status_code, duration_ms, user_agent, client_kind, actor_type, actor_id
     FROM api_requests
     ORDER BY created_at DESC
     LIMIT $1`,
    [limit]
  );
  return result.rows;
});

app.get('/api/auth/config', async () => ({
  central_origin: config.centralOrigin,
  central_app_id: config.centralAppId,
  central_client_id: config.centralClientId,
  oauth_providers: ['google', 'github', 'discord']
}));

async function proxyCentralPost(reply: FastifyReply, pathName: string, body: unknown) {
  try {
    const response = await fetch(`${config.centralApiUrl}/${pathName}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000)
    });
    const payload = await response.json().catch(() => ({ error: 'invalid_central_response' }));
    return reply.code(response.status).send(payload);
  } catch {
    return reply.code(503).send({ error: 'central_unavailable' });
  }
}

app.post('/api/auth/ossi/exchange', async (request, reply) => {
  const body = z.object({ code: z.string().min(1), code_verifier: z.string().min(1) }).parse(request.body);
  return proxyCentralPost(reply, 'auth/oauth/exchange', {
    code: body.code,
    client_id: config.centralClientId,
    code_verifier: body.code_verifier
  });
});

app.post('/api/auth/ossi/refresh', async (request, reply) => {
  const body = z.object({ refreshToken: z.string().min(1) }).parse(request.body);
  return proxyCentralPost(reply, 'auth/refresh', { refreshToken: body.refreshToken });
});

app.post('/api/auth/ossi/2fa', async (request, reply) => {
  const body = z.object({
    pending2FAToken: z.string().min(1),
    totpCode: z.string().optional(),
    backupCode: z.string().optional()
  }).parse(request.body);
  return proxyCentralPost(reply, 'auth/2fa/challenge', {
    pending2FAToken: body.pending2FAToken,
    ...(body.totpCode ? { totpCode: body.totpCode } : {}),
    ...(body.backupCode ? { backupCode: body.backupCode } : {}),
    app: config.centralAppId
  });
});

app.get('/api/auth/session', async (request, reply) => {
  const principal = (request as typeof request & { principal?: Principal }).principal;
  if (!principal) return reply.code(401).send({ error: 'unauthorized' });
  if (principal.kind === 'central_user') {
    return { authenticated: true, kind: 'central_user', user: principal.user };
  }
  if (principal.kind === 'api_key') {
    return { authenticated: true, kind: 'api_key', key_id: principal.id, username: principal.username };
  }
  return { authenticated: true, kind: 'service' };
});

function requireCentralUser(request: unknown) {
  const principal = (request as { principal?: Principal }).principal;
  return principal?.kind === 'central_user' ? principal : null;
}

app.get('/api/api-keys', async (request, reply) => {
  const principal = requireCentralUser(request);
  if (!principal) return reply.code(403).send({ error: 'central_login_required' });
  const result = await query(
    `SELECT id, created_at, updated_at, revoked_at, last_used_at, name, prefix
     FROM api_keys
     WHERE central_user_id = $1
     ORDER BY created_at DESC`,
    [principal.id]
  );
  return result.rows;
});

app.post('/api/api-keys', async (request, reply) => {
  const principal = requireCentralUser(request);
  if (!principal) return reply.code(403).send({ error: 'central_login_required' });
  const body = z.object({ name: z.string().trim().min(1).max(80) }).parse(request.body);
  const plaintext = `odk_${randomBytes(32).toString('base64url')}`;
  const prefix = plaintext.slice(0, 12);
  const keyHash = createHash('sha256').update(plaintext).digest('hex');
  const result = await query(
    `INSERT INTO api_keys (central_user_id, central_username, central_email, name, prefix, key_hash)
     VALUES ($1,$2,$3,$4,$5,$6)
     RETURNING id, created_at, name, prefix`,
    [principal.id, principal.user.username || null, principal.user.email || null, body.name, prefix, keyHash]
  );
  return {
    ...result.rows[0],
    api_key: plaintext,
    mcp_url: 'https://design.ossidev.dk/mcp',
    api_url: 'https://design.ossidev.dk',
    note: 'Denne nøgle vises kun nu. Gem den sikkert.'
  };
});

app.delete('/api/api-keys/:id', async (request, reply) => {
  const principal = requireCentralUser(request);
  if (!principal) return reply.code(403).send({ error: 'central_login_required' });
  const params = z.object({ id: z.string().uuid() }).parse(request.params);
  const result = await query(
    `UPDATE api_keys
     SET revoked_at = now(), updated_at = now()
     WHERE id = $1 AND central_user_id = $2 AND revoked_at IS NULL
     RETURNING id, revoked_at`,
    [params.id, principal.id]
  );
  if (!result.rowCount) return reply.code(404).send({ error: 'api_key_not_found' });
  return { revoked: true, id: params.id };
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
