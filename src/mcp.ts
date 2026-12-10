import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  approveReference,
  getDesignBrief,
  ingestReference,
  listPatterns,
  recommendMotion,
  recommendPalette,
  searchReferences
} from './designService.js';
import { jsonToolResult } from './result.js';

export function createMcpServer() {
  const server = new McpServer({
    name: 'open-design',
    version: '0.1.0'
  });

  server.registerTool(
    'search_references',
    {
      description: 'Search curated, quality-scored design references with concrete analysis and reusable patterns.',
      inputSchema: {
        query: z.string().optional(),
        reference_type: z.enum(['website', 'app', 'component', 'motion', 'palette', 'poster', 'typography', 'background', 'transition', 'source-catalog']).optional(),
        product_type: z.string().optional(),
        style: z.string().optional(),
        industry: z.string().optional(),
        surface: z.string().optional(),
        motion_required: z.boolean().default(false),
        min_quality_score: z.number().int().min(0).max(100).optional(),
        include_candidates: z.boolean().default(false),
        limit: z.number().int().min(1).max(20).default(5)
      }
    },
    async (args) => jsonToolResult(await searchReferences(args))
  );

  server.registerTool(
    'get_design_brief',
    {
      description: 'Create a concrete design brief with curated references, tokens, layout rules, motion rules, and anti-slop constraints.',
      inputSchema: {
        product_type: z.string().optional(),
        surface: z.string().optional(),
        industry: z.string().optional(),
        audience: z.string().optional(),
        desired_personality: z.string().optional(),
        constraints: z.string().optional(),
        references_wanted: z.number().int().min(1).max(10).default(5)
      }
    },
    async (args) => jsonToolResult(await getDesignBrief(args))
  );

  server.registerTool(
    'recommend_palette',
    {
      description: 'Recommend a restrained semantic color palette with usage and accessibility rules.',
      inputSchema: {
        mood: z.string().optional(),
        industry: z.string().optional(),
        contrast_requirements: z.string().optional(),
        dark_or_light: z.enum(['dark', 'light']).optional(),
        brand_constraints: z.string().optional()
      }
    },
    async (args) => jsonToolResult(recommendPalette(args))
  );

  server.registerTool(
    'recommend_motion',
    {
      description: 'Recommend concrete motion timing, easing and restraint rules for a UI interaction or surface.',
      inputSchema: {
        surface: z.string().optional(),
        interaction_type: z.string().optional(),
        personality: z.string().optional(),
        performance_constraints: z.string().optional()
      }
    },
    async (args) => jsonToolResult(recommendMotion(args))
  );

  server.registerTool(
    'get_patterns',
    {
      description: 'List reusable curated implementation patterns and their do/don’t rules.',
      inputSchema: {
        category: z.string().optional(),
        quality_threshold: z.number().int().min(0).max(100).optional(),
        limit: z.number().int().min(1).max(50).default(10)
      }
    },
    async (args) => jsonToolResult(await listPatterns(args))
  );

  server.registerTool(
    'ingest_reference',
    {
      description: 'Create a candidate design reference. Human approval is still required before it becomes trusted.',
      inputSchema: {
        title: z.string(),
        source_url: z.string().url(),
        source_name: z.string().optional(),
        author_or_owner: z.string().optional(),
        license_status: z.enum(['unknown', 'internal-only', 'licensed', 'public-domain', 'permission-granted', 'link-only']).default('unknown'),
        reference_type: z.enum(['website', 'app', 'component', 'motion', 'palette', 'poster', 'typography', 'background', 'transition', 'source-catalog']),
        product_type: z.string().optional(),
        description: z.string().optional(),
        why_it_works: z.string().optional(),
        quality_score: z.number().int().min(0).max(100).optional(),
        tags: z.array(z.object({
          name: z.string(),
          kind: z.enum(['style', 'industry', 'surface', 'component', 'motion', 'mood', 'technique'])
        })).default([])
      }
    },
    async (args) => jsonToolResult(await ingestReference({ ...args, quality_status: 'candidate', rubric_scores: {} }))
  );

  server.registerTool(
    'approve_reference',
    {
      description: 'Approve a reference after human-quality review and set its trusted quality score.',
      inputSchema: {
        id: z.string().uuid(),
        quality_score: z.number().int().min(0).max(100),
        why_it_works: z.string().optional(),
        rubric_scores: z.record(z.string(), z.number()).optional()
      }
    },
    async (args) => jsonToolResult(await approveReference(args))
  );

  return server;
}
