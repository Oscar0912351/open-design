import type { CatalogDesign, CatalogElementRecord, Selection } from "./contract.js";

type SearchRecord = Pick<CatalogElementRecord, "id" | "title" | "kind" | "viewport" | "alt" | "tags" | "observation" | "selection" | "quality" | "motionFrames"> & {
  design?: Pick<CatalogDesign, "traits" | "theme" | "summary"> | undefined;
  source: { id?: string; title: string; owner?: string };
};

export function inSelection(record: SearchRecord, selection: Selection = "library"): boolean {
  if (record.selection === "review" || record.selection === "recapture") return false;
  if (selection === "all") return true;
  if (selection === "library") return !record.selection || record.selection === "featured";
  return record.selection === selection;
}

export function orderValue(rank: number, record: SearchRecord): number {
  const tier = record.selection === "featured" ? 0 : !record.selection ? 1 : 2;
  return rank * 1000 + tier * 100 + (100 - (record.quality ?? 50));
}

const STOPWORDS = new Set([
  "a", "an", "the", "and", "or", "with", "for", "of", "in", "on", "to", "that", "like",
  "style", "styled", "design", "designs", "ui", "some", "very", "en", "et", "med", "til", "og", "den", "det", "af", "på", "i", "som",
]);

// Agents describe what they want in their own words; map common phrasings onto catalog traits.
const SYNONYMS: Record<string, string[]> = {
  elegant: ["luxury"], premium: ["luxury"], luxurious: ["luxury"], exclusive: ["luxury"], upscale: ["luxury"],
  clean: ["minimal"], minimalist: ["minimal"], minimalistic: ["minimal"], simple: ["minimal"],
  frosted: ["glassmorphism"], glass: ["glassmorphism"], glow: ["neon-glow"],
  "3d": ["3d-render"], render: ["3d-render"], noise: ["grain-texture"], grain: ["grain-texture"], grainy: ["grain-texture"],
  saas: ["productivity", "developer-tool", "ai-product"], portfolio: ["agency"], studio: ["agency"],
  shop: ["ecommerce"], store: ["ecommerce"], commerce: ["ecommerce"], fashion: ["ecommerce"],
  finance: ["fintech"], bank: ["banking"], banking: ["bank"], payment: ["fintech"], payments: ["fintech"],
  web3: ["crypto"], blockchain: ["crypto"], ai: ["ai-product"], dev: ["developer-tool"], developer: ["developer-tool"],
  devtools: ["developer-tool"], graph: ["data-viz"],
  landing: ["website", "landing-page"], typography: ["type"], font: ["type"],
  serif: ["serif-type"], mono: ["mono-type"], monospace: ["mono-type"], animation: ["motion"], animated: ["motion"],
  moving: ["motion"], interior: ["architecture"], bento: ["bento-grid"], scifi: ["futuristic"], "sci-fi": ["futuristic"],
  techy: ["futuristic"], vintage: ["retro"], y2k: ["retro"], fun: ["playful"], colorful: ["playful"], colourful: ["playful"],
  moody: ["cinematic"], atmospheric: ["cinematic"], photo: ["photography"], photos: ["photography"],
  illustrated: ["illustration"], doodle: ["hand-drawn"],
};

function singular(token: string): string {
  return token.length > 3 && token.endsWith("s") && !token.endsWith("ss") && !token.endsWith("as") ? token.slice(0, -1) : token;
}

// Words that describe the request rather than the look; dropped from design briefs.
const BRIEF_STOPWORDS = new Set([
  ...STOPWORDS, "website", "site", "page", "pages", "landing", "build", "make", "create", "modern",
  "company", "firm", "business", "brand", "feel", "feels", "should", "want", "need", "needs", "it",
  "its", "be", "is", "are", "our", "my", "we", "new", "i", "this", "something", "different", "look",
  "looks", "app", "people", "use", "good", "great", "nice", "cool",
]);

const SUBJECT_WORDS = new Set(["bank", "banking", "fintech", "furniture", "transaction", "ecommerce", "commerce", "filter", "magazine", "analytic"]);

export function patternTerms(terms: string[]): string[] {
  return terms.filter((word) => FUNCTION_WORDS.has(singular(word)) &&
    !(singular(word) === "table" && terms.includes("pricing")));
}

export function requiredTerms(terms: string[]): string[] {
  const patterns = patternTerms(terms);
  return terms.filter((word) =>
    patterns.includes(word) ||
    (patterns.length > 0 && ["minimal", "minimalist", "clean", "simple"].includes(word)) ||
    SUBJECT_WORDS.has(singular(word)) || ["mobile", "desktop", "dark", "light"].includes(word),
  );
}

const TRANSLATIONS: Record<string, string> = {
  mørk: "dark", mørkt: "dark", mørke: "dark", lys: "light", lyst: "light", lyse: "light",
  ren: "clean", rent: "clean", enkel: "simple", enkelt: "simple", minimalistisk: "minimal",
  mobil: "mobile", kontooversigt: "accounts", konti: "accounts", saldo: "balance", betaling: "payment",
  transaktioner: "transactions", filtre: "filters", tabel: "table", faktura: "invoice", fakturaer: "invoices",
  søgeresultater: "search-results", søgeresultat: "search-result", sidepanel: "sidebar",
  hvid: "white", hvidt: "white", simpel: "simple", oversigt: "overview",
  indstillinger: "settings", medlemmer: "members", priser: "pricing", formular: "form",
  graf: "chart", grafer: "charts", navigation: "navigation", hjemmeside: "website",
  animationer: "motion", bevægelse: "motion", farver: "colors", gradienter: "gradient",
};
const EXCLUSIONS = new Set(["uden", "ikke", "without", "no", "avoid", "not"]);
const FUNCTION_WORDS = new Set([
  "dashboard", "login", "invoice", "table", "pricing", "faq", "sidebar", "checkout",
  "onboarding", "setting", "calendar", "form", "navigation", "footer", "hero", "chart",
  "workflow", "kanban", "signup", "invoice-list", "empty-state", "file-manager", "date-picker", "date-range-picker", "search-result",
]);

function tokensOf(input: string): string[] {
  return input.toLowerCase()
    .replace(/\bsign[ -]?in\b/g, "login")
    .replace(/\bsign[ -]?up\b/g, "signup")
    .replace(/\bfakturatabel(?:ler)?\b/g, "invoice table")
    .replace(/\b(?:fakturaliste|invoice[ -]list)\b/g, "invoice-list")
    .replace(/\blog[ -]in\b/g, "login")
    .replace(/\b(empty|search|file)[ -](state|results?|manager)\b/g, "$1-$2")
    .replace(/\bdate[ -]range[ -]picker\b/g, "date-range-picker")
    .replace(/\bdate[ -]picker\b/g, "date-picker")
    .replace(/\bmobilbank\b/g, "mobile banking")
    .split(/[^\p{L}\p{N}-]+/u).filter(Boolean);
}

export function parseSearch(input: string, brief = false) {
  const terms = new Set<string>();
  const excluded = new Set<string>();
  let negate = false;
  for (const raw of tokensOf(input)) {
    if (EXCLUSIONS.has(raw)) { negate = true; continue; }
    const token = raw.replace(/^-+/, "");
    if (!token || (brief ? BRIEF_STOPWORDS : STOPWORDS).has(token)) continue;
    const word = Object.hasOwn(TRANSLATIONS, token) ? TRANSLATIONS[token] ?? token : token;
    (negate || raw.startsWith("-") ? excluded : terms).add(word);
    negate = false;
  }
  return { terms: [...terms].slice(0, brief ? 12 : 60), excluded: [...excluded] };
}

export function briefTerms(brief: string): string[] {
  return parseSearch(brief, true).terms;
}

function vocabulary(text: string) {
  const words = new Set<string>();
  for (const token of tokensOf(text)) {
    for (const word of [token, ...token.split("-")]) {
      words.add(word);
      words.add(singular(word));
    }
  }
  return words;
}

function has(words: Set<string>, token: string): boolean {
  const key = singular(token);
  return words.has(token) || words.has(key) ||
    (Object.hasOwn(SYNONYMS, key) && !!SYNONYMS[key]?.some((alt) => words.has(alt)));
}

const cache = new WeakMap<SearchRecord, { labels: Set<string>; words: Set<string> }>();
function fields(record: SearchRecord) {
  const cached = cache.get(record);
  if (cached) return cached;
  const labels = vocabulary([record.title, record.kind, ...record.tags].join(" "));
  const words = vocabulary([
    record.alt, record.observation, record.source.title, record.source.owner, record.design?.summary,
    ...(record.design?.traits ?? []), record.viewport, record.design?.theme, record.motionFrames ? "motion" : "",
  ].join(" "));
  for (const word of labels) words.add(word);
  const result = { labels, words };
  cache.set(record, result);
  return result;
}

export function matchedTerms(record: SearchRecord, terms: string[]): string[] {
  if (!terms.length) return [];
  const { labels, words } = fields(record);
  return terms.filter((term) => {
    if (term === "mobile" || term === "desktop") return record.viewport === term;
    if (term === "dark" || term === "light") return record.design?.theme === term;
    // A title can describe what happens after sign-in or signing a document.
    if (term === "login") return record.tags.includes("login") || record.kind === "login";
    if (term === "invoice-list") return labels.has("invoice") && labels.has("list");
    if (term === "white") return record.design?.theme === "light" && words.has("white");
    if (term === "motion") return !!record.motionFrames || words.has("motion");
    if (term === "dashboard" || term === "dashboards") {
      return record.kind === "dashboard" || (record.kind === "interface" && labels.has("dashboard"));
    }
    if (["hero", "footer", "pricing"].includes(term)) return record.kind === term;
    const labelOnly = FUNCTION_WORDS.has(singular(term)) || ["magazine", "analytics", "data", "bank", "banking"].includes(term);
    return has(labelOnly ? labels : words, term);
  });
}

export function searchRanker(query: string) {
  const normalized = query.trim().toLowerCase().replace(/\s+/g, " ");
  const { terms, excluded } = parseSearch(normalized);
  const phrase = terms.join(" ").replaceAll("-", " ");
  const subject = terms.filter((word) => !["homepage", "website", "page", "site", "landing"].includes(word));
  // A named pattern is essential. "Pricing table" also describes pricing plans.
  const required = requiredTerms(terms);
  return (record: SearchRecord): number | null => {
    if (excluded.length && matchedTerms(record, excluded).length) return null;
    const title = record.title.toLowerCase();
    if (record.id === normalized || record.kind === normalized || title === normalized) return 0;
    if (!terms.length) return excluded.length || !normalized ? 0 : title.includes(normalized) ? 1 : null;
    const hits = matchedTerms(record, terms);
    if (required.some((word) => !hits.includes(word))) return null;
    if (subject.length && !subject.some((word) => hits.includes(word))) return null;
    const missing = terms.length - hits.length;
    if (missing > Math.floor(terms.length / 2)) return null;
    if (missing) return 3 + missing;
    if (title.includes(phrase) || record.tags.some((tag) => tag.toLowerCase() === phrase)) return 1;
    return hits.every((term) => has(fields(record).labels, term)) ? 2 : 3;
  };
}

export type SortKey = [number, string, string];

export function compareSortKeys(a: SortKey, b: SortKey): number {
  return a[0] - b[0] || a[1].localeCompare(b[1], "en") || a[2].localeCompare(b[2], "en");
}

/** Make a second crop discoverable on a later page without losing its cursor. */
export function rankRecords<T extends SearchRecord>(
  records: T[],
  query: string | null,
  similarity?: Map<string, number>,
) {
  const rankFor = query ? searchRanker(query) : undefined;
  const ranked: { record: T; sortKey: SortKey }[] = [];
  for (const record of records) {
    const position = similarity ? similarity.get(record.id) : 0;
    if (position === undefined) continue;
    const rank = rankFor ? rankFor(record) : 0;
    if (rank === null) continue;
    const score = position * 100_000 + orderValue(rank, record);
    ranked.push({ record, sortKey: [score, record.title.trim().toLowerCase().replace(/\s+/g, " "), record.id] });
  }
  ranked.sort((a, b) => compareSortKeys(a.sortKey, b.sortKey));
  if (query && !similarity) {
    const seen = new Set<string>();
    for (const { record, sortKey } of ranked) {
      const source = record.source.id ?? record.id;
      if (seen.has(source)) sortKey[0] += 100_000;
      seen.add(source);
    }
    ranked.sort((a, b) => compareSortKeys(a.sortKey, b.sortKey));
  }
  return ranked;
}
