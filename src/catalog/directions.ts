import { inSelection, matchedTerms, orderValue, parseSearch, patternTerms, primaryHits, requiredTerms } from "./search.js";
import { browseCatalog, toSummary } from "./browse.js";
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
  const { terms, excluded } = parseSearch(brief, true);
  const viewport = parsed.data.viewport ?? (terms.includes("mobile") ? "mobile" : terms.includes("desktop") ? "desktop" : undefined);
  const brightness = theme ?? (terms.includes("dark") ? "dark" : terms.includes("light") ? "light" : undefined);
  const patterns = patternTerms(terms);
  const all = repository.listAllowedElements();
  const explicitSite = parseSearch(brief).terms.some((term) => ["website", "homepage", "site", "landing"].includes(term));
  const component = terms.some(term => ["card", "input", "loader", "notification", "button", "video", "slider", "dialog",
    "support", "account", "accounts", "balance", "analytics", "crm", "file", "drag", "progress"].includes(term));
  const infer = !parsed.data.kind && !explicitSite && (patterns.length > 0 || component || viewport === "mobile");
  const kindHint = parsed.data.kind ?? (infer ? undefined : "website");
  if (kindHint && !all.some((record) => record.kind === kindHint)) {
    return {
      ...base,
      status: "invalid_input",
      brief,
      kind: kindHint,
      errors: [{ field: "kind", message: `unknown kind '${kindHint}'; call explore_elements({}) for the index` }],
      message: "Unknown kind.",
    };
  }

  // Match the pattern before choosing a category. A search result may be a
  // dropdown or a table, and mobile banking examples may be full interfaces.
  const intent = terms.filter((term) => term !== brightness && term !== viewport);
  const required = requiredTerms(intent);
  const preferred = [...patterns, ...terms].find((term) => all.some((item) => item.kind === term)) ?? "interface";
  const candidates = all.filter((record) =>
    (!infer || record.kind !== "website") &&
    inSelection(record, parsed.data.selection) && (!kindHint || record.kind === kindHint) &&
    (!brightness || record.design?.theme === brightness) && (!viewport || record.viewport === viewport) &&
    !matchedTerms(record, excluded).length,
  ).map((record) => {
    const hits = matchedTerms(record, terms);
    const coverage = intent.filter((term) => hits.includes(term)).length;
    const gaps = required.filter((word) => !hits.includes(word)).length;
    return { record, hits, coverage, gaps, primary: primaryHits(record, hits) };
  }).filter(({ hits }) => patterns.every((term) => hits.includes(term)))
    .sort((a, b) => a.gaps - b.gaps || b.coverage - a.coverage || b.primary - a.primary ||
      Number(b.record.kind === preferred) - Number(a.record.kind === preferred) ||
      orderValue(0, a.record) - orderValue(0, b.record) ||
      a.record.id.localeCompare(b.record.id, "en"));

  const kind = kindHint ?? candidates[0]?.record.kind ?? preferred;
  const scored = candidates.filter((entry) => entry.record.kind === kind);
  const context = intent.filter((term) => term !== kind);
  const minimum = Math.max(1, Math.ceil(context.length / 2));
  const strong = scored.filter(({ hits, gaps }) =>
    !gaps && (context.filter((term) => hits.includes(term)).length >= minimum ||
      (infer && !context.length && patterns.length > 0)),
  );
  // Even a fallback must show the requested pattern. Keep alternatives with
  // the fewest missing requirements and apply the same rule to neighbours.
  const partial = scored.filter((entry) => entry.gaps === scored[0]?.gaps &&
    entry.coverage > 0 && (!required.length || entry.gaps < required.length));
  const briefMatched = strong.length > 0;
  const compatible = briefMatched ? strong : intent.length ? partial : scored;
  const pool = compatible.slice(0, POOL_SIZE);
  const allowed = new Map(compatible.map(({ record }) => [record.id, record]));

  const picked: typeof scored = [];
  const sources = new Set<string>();
  // Prefer distinct styles, then allow the same style from a different
  // visual cluster. Only use close neighbours when choices are scarce.
  for (const pass of ["style", "cluster", "remaining"]) {
    for (const entry of pool) {
      if (picked.length === DIRECTION_COUNT) break;
      const { record } = entry;
      if (sources.has(record.source.id)) continue;
      const style = styleOf(record);
      if (pass !== "remaining" && picked.some(({ record: other }) =>
        other.similar?.includes(record.id) || record.similar?.includes(other.id) ||
        (pass === "style" && style && styleOf(other) === style && other.design?.theme === record.design?.theme),
      )) continue;
      sources.add(record.source.id);
      picked.push(entry);
    }
  }

  // Reserve the strongest seeds before assigning neighbours. A single good
  // example is still useful when the visual index has no compatible pair.
  const groups = picked.map(({ record, hits }) => {
    const members = [record];
    for (const id of record.similar ?? []) {
      const item = allowed.get(id);
      if (!item || sources.has(item.source.id) ||
          (item.selection !== "featured" && (item.quality ?? 50) < MIN_NEIGHBOUR_QUALITY)) continue;
      members.push(item);
      sources.add(item.source.id);
      if (members.length === MEMBERS_PER_DIRECTION) break;
    }
    return { seed: record, hits, members };
  });

  if (picked.length === 0) {
    // Offer a separate tool call, never put another kind on the requested sheet.
    // Keep every pattern, exclusion and explicit filter except the category.
    const input = {
      query: [...intent, ...excluded.map((word) => `-${word}`)].join(" "),
      theme: brightness, viewport, selection: parsed.data.selection,
    };
    const related = kindHint && patterns.length ? browseCatalog(repository, input) : undefined;
    const relatedKind = related?.records[0]?.kind;
    const alternative = relatedKind && relatedKind !== kind
      ? browseCatalog(repository, { ...input, kind: relatedKind })
      : undefined;
    const relatedSearch = alternative?.status === "ok"
      ? { input: { ...input, kind: relatedKind }, total: alternative.total }
      : undefined;
    return {
      ...base,
      status: "empty",
      brief,
      kind,
      terms,
      ...(relatedSearch ? { relatedSearch } : {}),
      message: `No ${kind} references match the requested pattern and filters.` +
        (relatedSearch ? " A different category is available." : " Try explore_elements with fewer constraints."),
    };
  }

  const directions: DesignDirection[] = groups.map(({ seed, hits, members }, index) => {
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
      missing: terms.filter((term) => !hits.includes(term)),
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
    records: groups.map((p) => p.members),
  };
}
