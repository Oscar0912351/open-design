import { briefTerms, matchedTerms, toSummary } from "./browse.js";
import {
  directionsInputSchema,
  type CatalogElementRecord,
  type CatalogRepository,
  type DesignDirection,
  type DirectionsResult,
} from "./contract.js";

const DIRECTION_COUNT = 3;
const MEMBERS_PER_DIRECTION = 4;
const POOL_SIZE = 60;
const MIN_NEIGHBOUR_QUALITY = 25;
const LETTERS = ["A", "B", "C"] as const;

// Style traits in priority order; the first one a record has names its direction.
const STYLE_TRAITS = [
  "luxury", "editorial", "brutalist", "swiss", "minimal", "futuristic", "retro", "playful", "organic",
  "cinematic", "maximalist", "corporate", "glassmorphism", "3d-render", "photography", "illustration",
  "product-ui", "gradient", "serif-type", "display-type",
];

function styleOf(record: CatalogElementRecord): string | null {
  const traits = record.design?.traits ?? [];
  return STYLE_TRAITS.find((trait) => traits.includes(trait)) ?? null;
}

function sharedTraits(members: CatalogElementRecord[]): string[] {
  const counts = new Map<string, number>();
  for (const member of members) {
    for (const trait of member.design?.traits ?? []) counts.set(trait, (counts.get(trait) ?? 0) + 1);
  }
  const needed = Math.ceil(members.length / 2);
  return [...counts.entries()]
    .filter(([, count]) => count >= needed)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "en"))
    .map(([trait]) => trait)
    .slice(0, 5);
}

/**
 * Turns a brief into up to three distinct visual directions. Each direction is a seed
 * reference that matches the brief plus its closest visual neighbours; seeds are
 * kept apart by excluding each other's neighbours and repeated theme and style.
 */
export function suggestDirections(repository: CatalogRepository, rawInput: unknown): DirectionsResult {
  const parsed = directionsInputSchema.safeParse(rawInput ?? {});
  const base = { catalogVersion: repository.catalogVersion, terms: [], briefMatched: false, directions: [], records: [] };
  if (!parsed.success) {
    return {
      ...base,
      status: "invalid_input",
      brief: "",
      kind: "",
      errors: parsed.error.issues.map((issue) => ({
        field: issue.path.length > 0 ? issue.path.map(String).join(".") : "input",
        message: issue.message,
      })),
      message: "Invalid suggest_directions parameters.",
    };
  }

  const { brief, theme } = parsed.data;
  const kind = parsed.data.kind ?? "website";
  const all = repository.listAllowedElements();
  if (!all.some((record) => record.kind === kind)) {
    return {
      ...base,
      status: "invalid_input",
      brief,
      kind,
      errors: [{ field: "kind", message: `unknown kind '${kind}'; call explore_elements({}) for the index` }],
      message: "Unknown kind.",
    };
  }

  const terms = briefTerms(brief);
  const scored = all
    .filter((record) => record.kind === kind && (!theme || record.design?.theme === theme))
    .map((record) => ({ record, hits: matchedTerms(record, terms) }))
    .sort(
      (a, b) =>
        b.hits.length - a.hits.length ||
        (b.record.quality ?? 50) - (a.record.quality ?? 50) ||
        a.record.id.localeCompare(b.record.id, "en"),
    );
  const matched = scored.filter((entry) => entry.hits.length > 0);
  const briefMatched = matched.length >= DIRECTION_COUNT;
  const pool = (briefMatched ? matched : scored).slice(0, POOL_SIZE);
  const allowed = new Map(all.map((record) => [record.id, record]));

  const picked: { seed: CatalogElementRecord; hits: string[]; members: CatalogElementRecord[] }[] = [];
  const used = new Set<string>();
  for (const strict of [true, false]) {
    for (const { record, hits } of pool) {
      if (picked.length === DIRECTION_COUNT) break;
      if (used.has(record.id)) continue;
      if (picked.some((p) => p.seed.similar?.includes(record.id) || record.similar?.includes(p.seed.id))) continue;
      const style = styleOf(record);
      if (strict && style && picked.some((p) => styleOf(p.seed) === style && p.seed.design?.theme === record.design?.theme)) continue;
      const neighbours = (record.similar ?? [])
        .map((id) => allowed.get(id))
        .filter((item): item is CatalogElementRecord => item !== undefined && !used.has(item.id) && (item.quality ?? 50) >= MIN_NEIGHBOUR_QUALITY);
      const members = [record, ...neighbours].slice(0, MEMBERS_PER_DIRECTION);
      if (members.length < 2) continue;
      for (const member of members) used.add(member.id);
      picked.push({ seed: record, hits, members });
    }
  }

  if (picked.length === 0) {
    return {
      ...base,
      status: "empty",
      brief,
      kind,
      terms,
      message: `No ${kind} references${theme ? ` with theme '${theme}'` : ""} are available for directions.`,
    };
  }

  const directions: DesignDirection[] = picked.map(({ seed, hits, members }, index) => {
    const traits = sharedTraits(members);
    const style = styleOf(seed);
    const seedTheme = seed.design?.theme ?? "mixed";
    return {
      letter: LETTERS[index] ?? String(index + 1),
      name: [seedTheme, ...(style ? [style] : []), ...traits.filter((trait) => trait !== style)].slice(0, 4).join(" · "),
      theme: seedTheme,
      traits,
      palette: (seed.design?.palette ?? []).slice(0, 4),
      matched: hits,
      references: members.map((member, position) => toSummary(member, position + 1)),
    };
  });

  return {
    status: "ok",
    catalogVersion: repository.catalogVersion,
    brief,
    kind,
    terms,
    briefMatched,
    directions,
    records: picked.map((p) => p.members),
  };
}
