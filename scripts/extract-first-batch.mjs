import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as he from 'he';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sources = JSON.parse(await readFile(path.join(root, 'data/first-batch-sources.json'), 'utf8'));
const assetDir = path.join(root, 'data/first-batch-assets');
await mkdir(assetDir, { recursive: true });

function linesFromHtml(html) {
  return he.decode(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<svg[\s\S]*?<\/svg>/gi, '')
      .replace(/<[^>]+>/g, '\n')
  ).split('\n').map((line) => line.trim()).filter(Boolean);
}

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

function findLabelValues(lines, label, stopLabels, after = 0) {
  const index = lines.findIndex((line, lineIndex) => line === label && lineIndex > after);
  if (index === -1) return [];
  const values = [];
  for (let i = index + 1; i < lines.length; i += 1) {
    if (stopLabels.includes(lines[i])) break;
    values.push(lines[i]);
  }
  return values;
}

function absoluteImageUrl(src) {
  return new URL(he.decode(src), 'https://bestsaaswebdesigns.com').toString();
}

async function downloadAsset(url, filePath) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`asset download failed ${response.status}: ${url}`);
  await writeFile(filePath, Buffer.from(await response.arrayBuffer()));
}

const output = [];
for (const source of sources) {
  const detailUrl = `https://bestsaaswebdesigns.com/site/${source.slug}`;
  const response = await fetch(detailUrl);
  if (!response.ok) throw new Error(`${source.slug}: detail page ${response.status}`);
  const html = await response.text();
  const lines = linesFromHtml(html);

  const canonicalMatch = html.match(/href="(https?:\/\/[^"?]+)[^"]*utm_source=bestsaaswebdesigns\.com/);
  const sourceUrl = canonicalMatch ? he.decode(canonicalMatch[1]) : undefined;
  if (!sourceUrl) throw new Error(`${source.slug}: canonical source URL not found`);

  const domain = new URL(sourceUrl).hostname.replace(/^www\./, '') + '/';
  const titleIndex = lines.findIndex((line, index) => line === source.title && lines[index + 1] === domain);
  const summary = titleIndex >= 0 ? lines[titleIndex + 2] : '';
  if (!summary || summary.length < 80) throw new Error(`${source.slug}: summary extraction failed`);

  const copyLinkIndex = lines.indexOf('Copy link');
  const categoryIndex = lines.findIndex((line, index) => line === 'Category' && index > copyLinkIndex);
  const category = lines[categoryIndex + 1] ?? source.industry;
  const styleTags = findLabelValues(lines, 'Style', ['Stack', 'Fonts'], copyLinkIndex);
  const fontMatches = [...html.matchAll(/title="([^"]*font)">([^<]+)<\/span>/gi)].map((match) => ({ role: match[1], name: he.decode(match[2]) }));
  const palette = unique([...html.matchAll(/title="Copy (#[0-9a-fA-F]{6})"/g)].map((match) => match[1].toLowerCase())).slice(0, 7);

  const reviewIndex = lines.findIndex((line, index) => line === source.title && lines[index + 1] === 'design review:');
  const worthIndex = lines.indexOf('Worth borrowing');
  const guidesIndex = lines.findIndex((line) => line === `${source.title} in our guides` || line === 'Similar designs');
  if (reviewIndex === -1 || worthIndex === -1) throw new Error(`${source.slug}: review extraction failed`);
  const overview = lines[reviewIndex + 3] ?? '';
  const worthBorrowing = lines.slice(worthIndex + 1, guidesIndex > worthIndex ? guidesIndex : worthIndex + 5).filter((line) => !['All guides →'].includes(line)).slice(0, 5);

  const imageMatches = [...html.matchAll(/<img[^>]+src="([^"]+\/(full|hero)\.avif[^"]*)"[^>]*>/gi)].map((match) => ({ src: absoluteImageUrl(match[1]), kind: match[2].toLowerCase() }));
  const firstFull = imageMatches.find((image) => image.kind === 'full');
  const firstHero = imageMatches.find((image) => image.kind === 'hero');
  const assets = [];
  for (const image of [firstHero, firstFull].filter(Boolean)) {
    const filename = `${source.slug}-${image.kind}.avif`;
    const filePath = path.join(assetDir, filename);
    await downloadAsset(image.src, filePath);
    assets.push({ kind: image.kind, filename, source_url: image.src });
  }

  output.push({
    ...source,
    detail_url: detailUrl,
    source_url: sourceUrl,
    category,
    extracted_style_tags: styleTags,
    fonts: fontMatches,
    palette,
    description: summary,
    why_it_works: [
      `Curated rationale: ${source.curated_note}`,
      `Observed structure: ${overview}`,
      worthBorrowing.length ? `Worth borrowing:\n${worthBorrowing.map((item) => `- ${item}`).join('\n')}` : '',
      `Attribution: analysis and section crops reviewed via BestSaaSWebDesigns (${detailUrl}); canonical product site is ${sourceUrl}.`
    ].filter(Boolean).join('\n\n'),
    assets
  });
  console.log(`extracted ${source.slug}`);
}

await writeFile(path.join(root, 'data/first-batch.generated.json'), JSON.stringify(output, null, 2));
console.log(`wrote ${output.length} references`);
