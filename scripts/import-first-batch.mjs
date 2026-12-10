import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const entries = JSON.parse(await readFile(path.join(root, 'data/first-batch.generated.json'), 'utf8'));
const baseUrl = (process.env.OPEN_DESIGN_URL ?? 'https://design.ossidev.dk').replace(/\/$/, '');
const apiKey = process.env.OPEN_DESIGN_API_KEY;
if (!apiKey) throw new Error('Set OPEN_DESIGN_API_KEY');

async function api(pathname, options = {}) {
  const response = await fetch(`${baseUrl}${pathname}`, {
    ...options,
    headers: {
      authorization: `Bearer ${apiKey}`,
      'content-type': 'application/json',
      ...(options.headers ?? {})
    }
  });
  const text = await response.text();
  let body;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  if (!response.ok) throw new Error(`${options.method ?? 'GET'} ${pathname}: ${response.status} ${typeof body === 'string' ? body : JSON.stringify(body)}`);
  return body;
}

function rubric(score, entry) {
  const dark = entry.extracted_style_tags.some((tag) => tag.toLowerCase() === 'dark');
  const colorful = entry.extracted_style_tags.some((tag) => tag.toLowerCase() === 'colorful');
  const motion = entry.patterns.some((pattern) => pattern.includes('motion'));
  return {
    hierarchy: Math.min(100, score + 1),
    typography: score,
    spacing: Math.min(100, score + 1),
    color: dark || colorful ? score : Math.max(0, score - 2),
    composition: score,
    motion: motion ? score : Math.max(0, score - 8),
    craft: Math.min(100, score + 2),
    originality: Math.max(0, score - 2),
    usefulness: Math.min(100, score + 2),
    execution: Math.min(100, score + 1)
  };
}

function postJson(pathname, body) {
  return api(pathname, { method: 'POST', body: JSON.stringify(body) });
}

let imported = 0;
let skipped = 0;
for (const entry of entries) {
  const existing = await api(`/api/references?query=${encodeURIComponent(entry.title)}&include_candidates=true&limit=20`);
  const exact = existing.find((reference) => reference.title.toLowerCase() === entry.title.toLowerCase());
  if (exact) {
    console.log(`skip existing ${entry.title}`);
    skipped += 1;
    continue;
  }

  const reference = await postJson('/api/references', {
    title: entry.title,
    source_url: entry.source_url,
    source_name: entry.title,
    author_or_owner: entry.title,
    license_status: 'internal-only',
    reference_type: 'website',
    product_type: entry.product_type,
    description: `${entry.description}\n\nCurated source detail page: ${entry.detail_url}`,
    why_it_works: entry.why_it_works,
    quality_status: 'approved',
    quality_score: entry.quality_score,
    rubric_scores: rubric(entry.quality_score, entry),
    added_by: 'open-design-first-batch',
    tags: [
      ...entry.extracted_style_tags.map((name) => ({ name: name.toLowerCase(), kind: 'style' })),
      { name: entry.industry, kind: 'industry' },
      { name: 'marketing-site', kind: 'surface' },
      ...entry.extra_tags.map((name) => ({ name, kind: 'technique' }))
    ]
  });

  await postJson('/api/palettes', {
    reference_id: reference.id,
    name: `${entry.title} extracted palette`,
    colors: entry.palette.map((hex, index) => ({ hex, order: index + 1, source: 'bestsaaswebdesigns-extracted' })),
    mood: entry.extracted_style_tags.join(', '),
    usage_notes: `Extracted from the BestSaaSWebDesigns detail page for ${entry.title}; use as directional inspiration, not a copied brand palette.`,
    quality_score: entry.quality_score
  });

  const displayFont = entry.fonts.find((font) => font.role === 'Display font')?.name ?? entry.fonts[0]?.name;
  const bodyFont = entry.fonts.find((font) => font.role === 'Body font')?.name ?? displayFont;
  const monoFont = entry.fonts.find((font) => /mono/i.test(font.name))?.name;
  await postJson('/api/typography-sets', {
    reference_id: reference.id,
    display_font: displayFont,
    body_font: bodyFont,
    mono_font: monoFont,
    type_scale: { source: 'bestsaaswebdesigns-extracted', fonts: entry.fonts },
    usage_notes: 'Font pairing extracted from the reference. Treat as a directional typographic signal, not a mandate to use the same commercial font.',
    quality_score: entry.quality_score
  });

  for (const patternName of entry.patterns) {
    await postJson(`/api/references/${reference.id}/patterns`, { pattern_name: patternName });
  }

  for (const asset of entry.assets) {
    const data = await readFile(path.join(root, 'data/first-batch-assets', asset.filename));
    await postJson(`/api/references/${reference.id}/assets`, {
      asset_type: asset.kind === 'hero' ? 'thumbnail' : 'screenshot',
      data_base64: data.toString('base64'),
      mime_type: 'image/avif',
      license_status: 'internal-only'
    });
  }

  console.log(`imported ${entry.title}`);
  imported += 1;
}
console.log(`done imported=${imported} skipped=${skipped}`);
