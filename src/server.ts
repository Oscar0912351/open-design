import Fastify from 'fastify';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import { config } from './config.js';
import { closeDb, query } from './db.js';
import {
  approveReference,
  getDesignBrief,
  ingestReference,
  listPatterns,
  referenceInputSchema,
  searchReferences
} from './designService.js';
import { createMcpServer } from './mcp.js';

const app = Fastify({ logger: true });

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
