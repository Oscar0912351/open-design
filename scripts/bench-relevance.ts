import { ManifestCatalogRepository } from "../src/catalog/manifestAdapter.js";
import { evaluate, summarize } from "./relevance.js";

const repo = await ManifestCatalogRepository.fromFile("fixtures/pages.json");
const rows = evaluate(repo);
console.log(JSON.stringify({ catalog: repo.catalogVersion, summary: summarize(rows), rows }, null, 2));
