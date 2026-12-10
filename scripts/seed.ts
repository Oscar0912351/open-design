import { closeDb, query } from '../src/db.js';
import { ingestReference } from '../src/designService.js';

const sourceCatalogs = [
  ['Best SaaS Web Designs', 'https://bestsaaswebdesigns.com/', 'saas landing page inspiration catalog'],
  ['Impeccable', 'https://impeccable.style/', 'high-taste design inspiration catalog'],
  ['Inspora', 'https://www.inspora.design/', 'visual design inspiration catalog'],
  ['60fps', 'https://60fps.design/', 'motion and interaction inspiration catalog'],
  ['Posts', 'https://posts.design/', 'visual composition and post design inspiration catalog'],
  ['Bencho', 'https://bencho.dev/', 'developer-oriented design inspiration catalog'],
  ['Transitions', 'https://transitions.dev/', 'transition and motion reference catalog'],
  ['Backgrounds Supply', 'https://backgrounds.supply/', 'background and texture inspiration catalog']
] as const;

const patterns = [
  {
    name: 'Single-promise hero hierarchy',
    category: 'hero',
    description: 'A hero built around one precise value proposition, one primary action and one restrained supporting proof element.',
    when_to_use: 'Use for SaaS and product landing pages where clarity matters more than spectacle.',
    implementation_notes: 'Keep the headline short enough to scan in one fixation. Use supporting copy for specificity, not repetition.',
    do_rules: ['Use one dominant headline', 'Use one primary CTA', 'Use product proof or artifact near the first fold'],
    dont_rules: ['Do not stack multiple competing CTAs', 'Do not use generic benefit words without concrete meaning'],
    quality_score: 82
  },
  {
    name: 'Dense but calm dashboard',
    category: 'dashboard',
    description: 'High information density with disciplined alignment, restrained color, consistent card anatomy and clear operational hierarchy.',
    when_to_use: 'Use for analytics, trading, admin and monitoring interfaces.',
    implementation_notes: 'Align metrics, labels and controls to a strict grid. Reserve saturated color for state and exceptions.',
    do_rules: ['Prioritize scanability', 'Use consistent metric formatting', 'Define empty/loading/error states'],
    dont_rules: ['Do not give every metric equal visual weight', 'Do not use decorative charts without actionable meaning'],
    quality_score: 84
  },
  {
    name: 'Decision-oriented pricing table',
    category: 'pricing',
    description: 'Pricing layout optimized around comparison confidence, not symmetrical card decoration.',
    when_to_use: 'Use when users must choose between plans or understand value tradeoffs quickly.',
    implementation_notes: 'Make the recommended plan legible through hierarchy and emphasis rather than excessive badges and glow.',
    do_rules: ['Make plan differences scannable', 'Use honest feature grouping', 'Make the primary choice obvious'],
    dont_rules: ['Do not make all plans identical cards', 'Do not hide key limitations below decorative feature lists'],
    quality_score: 80
  },
  {
    name: 'Restrained spatial motion',
    category: 'motion',
    description: 'Motion that explains spatial relationships through transform/opacity, short durations and consistent easing.',
    when_to_use: 'Use for UI feedback, overlays, panel transitions and small moments of orientation.',
    implementation_notes: 'Prefer transform and opacity. Keep motion below the threshold where it becomes theatrical unless the surface explicitly calls for it.',
    do_rules: ['Use consistent easing', 'Animate transform and opacity first', 'Provide reduced-motion fallbacks'],
    dont_rules: ['Do not animate layout properties casually', 'Do not make every element move independently'],
    quality_score: 86
  },
  {
    name: 'Editorial typography contrast',
    category: 'typography',
    description: 'Strong editorial hierarchy created through scale, weight, spacing and measured line lengths rather than decorative font pairings.',
    when_to_use: 'Use for premium landing pages, narratives, portfolios and product storytelling.',
    implementation_notes: 'Set a narrow display scale, disciplined body measure, and strong contrast between display and interface text.',
    do_rules: ['Use tight display tracking carefully', 'Keep body text readable', 'Use whitespace as structure'],
    dont_rules: ['Do not combine several expressive typefaces', 'Do not sacrifice body readability for visual drama'],
    quality_score: 83
  }
];

async function seed() {
  for (const [title, source_url, description] of sourceCatalogs) {
    const existing = await query('SELECT id FROM refs_references WHERE source_url = $1 AND reference_type = $2 LIMIT 1', [source_url, 'source-catalog']);
    if (existing.rowCount) continue;
    await ingestReference({
      title,
      source_url,
      source_name: title,
      license_status: 'link-only',
      reference_type: 'source-catalog',
      description,
      quality_status: 'candidate',
      added_by: 'seed',
      tags: [{ name: 'inspiration-source', kind: 'technique' }],
      rubric_scores: {}
    });
    console.log(`seeded catalog ${title}`);
  }

  for (const pattern of patterns) {
    await query(
      `INSERT INTO patterns (name, category, description, when_to_use, implementation_notes, do_rules, dont_rules, quality_score)
       VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8)
       ON CONFLICT (name) DO UPDATE SET
         category = EXCLUDED.category,
         description = EXCLUDED.description,
         when_to_use = EXCLUDED.when_to_use,
         implementation_notes = EXCLUDED.implementation_notes,
         do_rules = EXCLUDED.do_rules,
         dont_rules = EXCLUDED.dont_rules,
         quality_score = EXCLUDED.quality_score`,
      [
        pattern.name,
        pattern.category,
        pattern.description,
        pattern.when_to_use,
        pattern.implementation_notes,
        JSON.stringify(pattern.do_rules),
        JSON.stringify(pattern.dont_rules),
        pattern.quality_score
      ]
    );
    console.log(`seeded pattern ${pattern.name}`);
  }
}

seed()
  .then(async () => closeDb())
  .catch(async (error) => {
    console.error(error);
    await closeDb();
    process.exit(1);
  });
