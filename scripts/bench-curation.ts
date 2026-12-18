import { browseCatalog } from "../src/catalog/browse.js";
import { suggestDirections } from "../src/catalog/directions.js";
import { ManifestCatalogRepository } from "../src/catalog/manifestAdapter.js";
import { briefs, queries } from "./curation-cases.js";

const repo = await ManifestCatalogRepository.fromFile("fixtures/pages.json");
const directions = briefs.map((input) => {
  const result = suggestDirections(repo, input);
  const records = result.records.flat();
  const neighbours = result.records.flatMap((row) => row.slice(1));
  return {
    ...input,
    kind: result.kind,
    status: result.status,
    strong: result.briefMatched,
    relatedSearch: result.relatedSearch,
    groups: result.directions.map((direction) => ({
      ids: direction.references.map((item) => item.id),
      missing: direction.missing,
    })),
    neighbours: neighbours.length,
    wrongKind: neighbours.filter((item) => item.kind !== (input.kind ?? result.kind)).length,
    wrongTheme: neighbours.filter((item) => input.theme && input.theme !== item.design?.theme).length,
    repeatedSources: records.length - new Set(records.map((item) => item.source.id)).size,
  };
});
const searches = queries.map((query) => {
  const { status, total, records } = browseCatalog(repo, { query });
  return {
    query, status, total, firstPage: records.map((item) => item.id),
    repeatedSources: records.length - new Set(records.map((item) => item.source.id)).size,
  };
});
const summary = {
  catalog: repo.catalogVersion,
  briefs: directions.length,
  strong: directions.filter((result) => result.strong).length,
  emptyBriefs: directions.filter((result) => result.status === "empty").map((result) => result.brief),
  alternateQueries: directions.filter((result) => result.relatedSearch).length,
  neighbours: directions.reduce((sum, result) => sum + result.neighbours, 0),
  themedNeighbours: directions.reduce((sum, result) => sum + (result.theme ? result.neighbours : 0), 0),
  wrongKind: directions.reduce((sum, result) => sum + result.wrongKind, 0),
  wrongTheme: directions.reduce((sum, result) => sum + result.wrongTheme, 0),
  searches: searches.length,
  emptyQueries: searches.filter((result) => result.status === "empty").map((result) => result.query),
  repeatedSources: [...searches, ...directions].filter((result) => result.repeatedSources > 0).length,
};
console.log(JSON.stringify({ summary, directions, searches }, null, 2));
if (summary.wrongKind || summary.wrongTheme || summary.repeatedSources ||
    [...directions, ...searches].some((result) => result.status === "invalid_input")) {
  process.exitCode = 1;
}
