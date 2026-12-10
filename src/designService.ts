import { z } from 'zod';
import { query } from './db.js';

export const referenceInputSchema = z.object({
  title: z.string().min(1),
  source_url: z.string().url(),
  source_name: z.string().optional(),
  author_or_owner: z.string().optional(),
  license_status: z.enum(['unknown', 'internal-only', 'licensed', 'public-domain', 'permission-granted', 'link-only']).default('unknown'),
  reference_type: z.enum(['website', 'app', 'component', 'motion', 'palette', 'poster', 'typography', 'background', 'transition', 'source-catalog']),
  product_type: z.string().optional(),
  description: z.string().optional(),
  why_it_works: z.string().optional(),
  quality_status: z.enum(['candidate', 'approved', 'rejected', 'archived']).default('candidate'),
  quality_score: z.number().int().min(0).max(100).optional(),
  rubric_scores: z.record(z.string(), z.number()).default({}),
  added_by: z.string().optional(),
  tags: z.array(z.object({ name: z.string(), kind: z.enum(['style', 'industry', 'surface', 'component', 'motion', 'mood', 'technique']) })).default([])
});

export type ReferenceInput = z.infer<typeof referenceInputSchema>;

export type ReferenceRow = {
  id: string;
  title: string;
  source_url: string;
  source_name: string | null;
  author_or_owner: string | null;
  license_status: string;
  reference_type: string;
  product_type: string | null;
  description: string | null;
  why_it_works: string | null;
  quality_status: string;
  quality_score: number | null;
  rubric_scores: Record<string, number>;
  added_by: string | null;
  created_at: string;
  updated_at: string;
};

export type PatternRow = {
  id: string;
  name: string;
  category: string;
  description: string;
  when_to_use: string | null;
  implementation_notes: string | null;
  do_rules: unknown[];
  dont_rules: unknown[];
  quality_score: number | null;
};

export async function ingestReference(input: ReferenceInput) {
  const parsed = referenceInputSchema.parse(input);
  const inserted = await query<ReferenceRow>(
    `INSERT INTO refs_references (
      title, source_url, source_name, author_or_owner, license_status, reference_type,
      product_type, description, why_it_works, quality_status, quality_score, rubric_scores, added_by
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
    RETURNING *`,
    [
      parsed.title,
      parsed.source_url,
      parsed.source_name ?? null,
      parsed.author_or_owner ?? null,
      parsed.license_status,
      parsed.reference_type,
      parsed.product_type ?? null,
      parsed.description ?? null,
      parsed.why_it_works ?? null,
      parsed.quality_status,
      parsed.quality_score ?? null,
      JSON.stringify(parsed.rubric_scores),
      parsed.added_by ?? null
    ]
  );

  const reference = inserted.rows[0];
  for (const tag of parsed.tags) {
    await query(
      `INSERT INTO tags (name, kind) VALUES ($1, $2)
       ON CONFLICT (name, kind) DO NOTHING`,
      [tag.name, tag.kind]
    );
    await query(
      `INSERT INTO reference_tags (reference_id, tag_id)
       SELECT $1, id FROM tags WHERE name = $2 AND kind = $3
       ON CONFLICT DO NOTHING`,
      [reference.id, tag.name, tag.kind]
    );
  }

  return reference;
}

export async function searchReferences(filters: {
  query?: string;
  reference_type?: string;
  product_type?: string;
  style?: string;
  industry?: string;
  surface?: string;
  motion_required?: boolean;
  min_quality_score?: number;
  include_candidates?: boolean;
  limit?: number;
}) {
  const where: string[] = [];
  const values: unknown[] = [];
  const add = (value: unknown) => {
    values.push(value);
    return `$${values.length}`;
  };

  if (!filters.include_candidates) where.push(`r.quality_status = 'approved'`);
  if (filters.reference_type) where.push(`r.reference_type = ${add(filters.reference_type)}`);
  if (filters.product_type) where.push(`r.product_type = ${add(filters.product_type)}`);
  if (filters.min_quality_score !== undefined) where.push(`r.quality_score >= ${add(filters.min_quality_score)}`);
  if (filters.motion_required) where.push(`r.reference_type IN ('motion', 'transition')`);
  if (filters.query) {
    const p = add(filters.query);
    where.push(`(
      r.search_text @@ plainto_tsquery('english', ${p}) OR
      r.title ILIKE '%' || ${p} || '%' OR
      r.description ILIKE '%' || ${p} || '%' OR
      r.why_it_works ILIKE '%' || ${p} || '%'
    )`);
  }

  const tagFilters = [
    ['style', filters.style],
    ['industry', filters.industry],
    ['surface', filters.surface]
  ].filter(([, value]) => Boolean(value));

  for (const [kind, value] of tagFilters) {
    where.push(`EXISTS (
      SELECT 1 FROM reference_tags rt
      JOIN tags t ON t.id = rt.tag_id
      WHERE rt.reference_id = r.id AND t.kind = ${add(kind)} AND t.name ILIKE ${add(value)}
    )`);
  }

  const limit = Math.min(Math.max(filters.limit ?? 5, 1), 20);
  values.push(limit);

  const sql = `
    SELECT r.id, r.title, r.source_url, r.source_name, r.author_or_owner, r.license_status,
      r.reference_type, r.product_type, r.description, r.why_it_works, r.quality_status,
      r.quality_score, r.rubric_scores, r.added_by, r.created_at, r.updated_at,
      COALESCE((
        SELECT jsonb_agg(jsonb_build_object('name', t.name, 'kind', t.kind) ORDER BY t.kind, t.name)
        FROM reference_tags rt JOIN tags t ON t.id = rt.tag_id
        WHERE rt.reference_id = r.id
      ), '[]'::jsonb) AS tags,
      COALESCE((
        SELECT jsonb_agg(jsonb_build_object('name', p.name, 'category', p.category, 'description', p.description) ORDER BY p.quality_score DESC NULLS LAST)
        FROM reference_patterns rp JOIN patterns p ON p.id = rp.pattern_id
        WHERE rp.reference_id = r.id
      ), '[]'::jsonb) AS patterns,
      COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'id', a.id,
          'asset_type', a.asset_type,
          'mime_type', a.mime_type,
          'width', a.width,
          'height', a.height,
          'duration_ms', a.duration_ms,
          'license_status', a.license_status,
          'url', '/api/assets/' || a.id || '/file'
        ) ORDER BY a.created_at)
        FROM assets a
        WHERE a.reference_id = r.id
      ), '[]'::jsonb) AS assets,
      COALESCE((
        SELECT jsonb_agg(jsonb_build_object('id', cp.id, 'name', cp.name, 'colors', cp.colors, 'mood', cp.mood, 'usage_notes', cp.usage_notes, 'quality_score', cp.quality_score) ORDER BY cp.created_at)
        FROM color_palettes cp
        WHERE cp.reference_id = r.id
      ), '[]'::jsonb) AS color_palettes,
      COALESCE((
        SELECT jsonb_agg(jsonb_build_object('id', ts.id, 'display_font', ts.display_font, 'body_font', ts.body_font, 'mono_font', ts.mono_font, 'type_scale', ts.type_scale, 'usage_notes', ts.usage_notes, 'quality_score', ts.quality_score) ORDER BY ts.created_at)
        FROM typography_sets ts
        WHERE ts.reference_id = r.id
      ), '[]'::jsonb) AS typography_sets
    FROM refs_references r
    ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
    ORDER BY r.quality_score DESC NULLS LAST, r.updated_at DESC
    LIMIT $${values.length}
  `;

  const result = await query(sql, values);
  return result.rows;
}

export async function approveReference(input: { id: string; quality_score: number; why_it_works?: string; rubric_scores?: Record<string, number> }) {
  const result = await query<ReferenceRow>(
    `UPDATE refs_references
     SET quality_status = 'approved',
         quality_score = $2,
         why_it_works = COALESCE($3, why_it_works),
         rubric_scores = COALESCE($4::jsonb, rubric_scores)
     WHERE id = $1
     RETURNING *`,
    [input.id, input.quality_score, input.why_it_works ?? null, input.rubric_scores ? JSON.stringify(input.rubric_scores) : null]
  );
  return result.rows[0] ?? null;
}

export async function createPalette(input: {
  reference_id?: string;
  name: string;
  colors: unknown[];
  mood?: string;
  usage_notes?: string;
  quality_score?: number;
}) {
  const result = await query(
    `INSERT INTO color_palettes (reference_id, name, colors, mood, usage_notes, quality_score)
     VALUES ($1,$2,$3::jsonb,$4,$5,$6)
     RETURNING *`,
    [input.reference_id ?? null, input.name, JSON.stringify(input.colors), input.mood ?? null, input.usage_notes ?? null, input.quality_score ?? null]
  );
  return result.rows[0];
}

export async function createTypographySet(input: {
  reference_id?: string;
  display_font?: string;
  body_font?: string;
  mono_font?: string;
  type_scale?: Record<string, unknown>;
  usage_notes?: string;
  quality_score?: number;
}) {
  const result = await query(
    `INSERT INTO typography_sets (reference_id, display_font, body_font, mono_font, type_scale, usage_notes, quality_score)
     VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7)
     RETURNING *`,
    [
      input.reference_id ?? null,
      input.display_font ?? null,
      input.body_font ?? null,
      input.mono_font ?? null,
      JSON.stringify(input.type_scale ?? {}),
      input.usage_notes ?? null,
      input.quality_score ?? null
    ]
  );
  return result.rows[0];
}

export async function linkPatternToReference(input: { reference_id: string; pattern_name?: string; pattern_id?: string }) {
  const result = await query(
    `INSERT INTO reference_patterns (reference_id, pattern_id)
     SELECT $1, p.id FROM patterns p
     WHERE ($2::uuid IS NOT NULL AND p.id = $2::uuid) OR ($3::text IS NOT NULL AND p.name = $3::text)
     ON CONFLICT DO NOTHING
     RETURNING pattern_id`,
    [input.reference_id, input.pattern_id ?? null, input.pattern_name ?? null]
  );
  return result.rows[0] ?? null;
}

export async function listPatterns(filters: { category?: string; quality_threshold?: number; limit?: number }) {
  const where: string[] = [];
  const values: unknown[] = [];
  if (filters.category) {
    values.push(filters.category);
    where.push(`category = $${values.length}`);
  }
  if (filters.quality_threshold !== undefined) {
    values.push(filters.quality_threshold);
    where.push(`quality_score >= $${values.length}`);
  }
  values.push(Math.min(Math.max(filters.limit ?? 10, 1), 50));

  const result = await query<PatternRow>(
    `SELECT * FROM patterns
     ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
     ORDER BY quality_score DESC NULLS LAST, updated_at DESC
     LIMIT $${values.length}`,
    values
  );
  return result.rows;
}

export async function getDesignBrief(input: {
  product_type?: string;
  surface?: string;
  industry?: string;
  audience?: string;
  desired_personality?: string;
  constraints?: string;
  references_wanted?: number;
}) {
  const references = await searchReferences({
    product_type: input.product_type,
    industry: input.industry,
    surface: input.surface,
    limit: input.references_wanted ?? 5,
    min_quality_score: 80
  });
  const patterns = await listPatterns({ category: input.surface, quality_threshold: 75, limit: 8 });

  return {
    direction: input.desired_personality ?? 'precise, premium, restrained',
    audience: input.audience ?? null,
    constraints: input.constraints ?? null,
    references,
    patterns,
    design_tokens: {
      spacing: {
        section_gap: '96-128px desktop; 56-72px mobile',
        card_padding: '24-32px desktop; 16-20px mobile',
        layout_grid: '12-column desktop grid with disciplined alignment; avoid improvised offsets'
      },
      typography: {
        display: '48-64px desktop, tracking -0.02em to -0.04em, line-height 0.95-1.05',
        body: '16-18px, line-height 1.55-1.7',
        ui: '13-15px, line-height 1.35-1.5, avoid all-caps body text'
      },
      color: {
        rule: 'one dominant neutral system, one primary accent, at most one secondary accent',
        contrast: 'normal body text should target WCAG AA contrast or better'
      },
      motion: {
        duration: '120-240ms for UI feedback; 300-500ms for larger spatial transitions',
        easing: 'ease-out for entrances, ease-in-out for state changes; avoid bouncy defaults'
      }
    },
    do_rules: [
      'Use a visible hierarchy: one primary message, one primary action, restrained secondary actions.',
      'Use spacing and typography to create structure before adding decoration.',
      'Use references for principles and quality signals, not pixel-for-pixel copying.',
      'Define hover, focus, loading, empty and error states for key components.'
    ],
    dont_rules: [
      'Do not use generic purple-blue AI gradients as a substitute for direction.',
      'Do not center every section or make every card identical.',
      'Do not stack multiple display fonts, heavy shadows, glows and noise effects at once.',
      'Do not describe output as premium without concrete tokens, measurements and state rules.'
    ],
    library_gap: references.length === 0 ? 'No approved references matched this brief yet; curate references before relying on the result.' : null
  };
}

export function recommendPalette(input: { mood?: string; industry?: string; contrast_requirements?: string; dark_or_light?: string; brand_constraints?: string }) {
  const dark = input.dark_or_light === 'dark';
  return {
    palette: dark
      ? {
          background: '#0B0D10',
          surface: '#12161B',
          surface_elevated: '#1A2027',
          text_primary: '#F3F5F7',
          text_secondary: '#A8B0BA',
          border: '#2A323C',
          accent: '#D7FF4A',
          accent_muted: '#2E3A22'
        }
      : {
          background: '#FAFAF7',
          surface: '#FFFFFF',
          surface_elevated: '#F1F0EB',
          text_primary: '#161817',
          text_secondary: '#626862',
          border: '#D9DAD4',
          accent: '#315CFF',
          accent_muted: '#E8EDFF'
        },
    usage_rules: [
      'Use background/surface contrast through subtle value shifts, not heavy borders everywhere.',
      'Reserve the accent for primary actions, key data and small moments of emphasis.',
      'Do not use accent_muted as a large background unless text contrast is verified.',
      'Build dark and light themes as semantic tokens, not one-off hex values.'
    ],
    context: input
  };
}

export function recommendMotion(input: { surface?: string; interaction_type?: string; personality?: string; performance_constraints?: string }) {
  return {
    motion_profile: input.personality ?? 'precise and restrained',
    timings: {
      hover: '90-140ms',
      state_change: '140-220ms',
      overlay_enter: '180-260ms',
      page_or_panel_transition: '280-450ms'
    },
    easing: {
      standard: 'cubic-bezier(0.2, 0, 0, 1)',
      entrance: 'cubic-bezier(0.16, 1, 0.3, 1)',
      exit: 'cubic-bezier(0.7, 0, 0.84, 0)'
    },
    rules: [
      'Animate transform and opacity before layout-affecting properties.',
      'Use motion to explain spatial relationships, not to decorate every element.',
      'Provide reduced-motion fallbacks for large transitions.',
      'Avoid springy motion for serious workflows unless personality explicitly calls for it.'
    ],
    context: input
  };
}
