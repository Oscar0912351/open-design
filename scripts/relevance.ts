import type { CatalogElementRecord, CatalogRepository } from "../src/catalog/contract.js";
import { browseCatalog } from "../src/catalog/browse.js";
import { suggestDirections } from "../src/catalog/directions.js";
import { tasks } from "./relevance-cases.js";

export function evaluate(repo: CatalogRepository, cases = tasks) {
  const catalog = repo.listAllowedElements()
    .filter(item => !item.selection || item.selection === "featured")
    .map(item => [item.id, [item.kind, item.title, ...item.tags, ...(item.design?.traits ?? []),
      item.viewport, item.design?.theme, item.motionFrames ? "motion" : ""].join(" ").toLowerCase()] as const);
  return cases.map(([query, ...criteria]) => {
    const search = browseCatalog(repo, { query });
    const suggestions = suggestDirections(repo, { brief: query });
    const matches = new Set(catalog.filter(([, text]) => criteria.every(test => test.test(text))).map(([id]) => id));
    function assess(items: CatalogElementRecord[]) {
      const results = items.slice(0, 3).map(item => {
        return { id: item.id, relevant: matches.has(item.id) };
      });
      return {
        first: results[0]?.relevant ?? false,
        found: results.some(row => row.relevant),
        results,
        repeated: new Set(items.map(item => item.source.id)).size !== items.length,
      };
    }
    return {
      query, candidates: matches.size, invalid: [search.status, suggestions.status].includes("invalid_input"),
      search: assess(search.records),
      directions: assess(suggestions.records.flatMap(row => row.slice(0, 1))),
    };
  });
}

export function summarize(rows: ReturnType<typeof evaluate>) {
  function count(key: "search" | "directions") {
    const scores = rows.map(row => row[key]);
    return {
      first: scores.filter(score => score.first).length,
      top3: scores.filter(score => score.found).length,
      empty: scores.filter(score => !score.results.length).length,
      relevant: scores.flatMap(score => score.results).filter(row => row.relevant).length,
      returned: scores.flatMap(score => score.results).length,
      repeated: scores.filter(score => score.repeated).length,
    };
  }
  return { tasks: rows.length, uncovered: rows.filter(row => !row.candidates).map(row => row.query), search: count("search"), directions: count("directions") };
}
