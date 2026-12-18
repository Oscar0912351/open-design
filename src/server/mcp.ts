import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { browseCatalog } from "../catalog/browse.js";
import {
  EXPLORE_MODES,
  INSPECT_VIEWS,
  SELECTIONS,
  THEMES,
  VIEWPORTS,
  type CatalogRepository,
  type DirectionsResult,
  type ExploreCatalogResult,
  type InspectResult,
} from "../catalog/contract.js";
import { suggestDirections } from "../catalog/directions.js";
import { inspectElements } from "../catalog/inspect.js";
import { renderContactSheet } from "../media/sheet.js";

export const SERVER_INSTRUCTIONS = [
  "Open Design is a library of real, published web design (whole websites, sections, components, motion and 3D) for building interfaces with taste.",
  "Workflow: 1) suggest_directions with the brief to get up to three directions. Check briefMatched and missing before choosing; 2) pick ONE on purpose and say why it fits; 3) explore_elements to widen it (like: <id>, query, kind, theme); 4) inspect_elements on 1-3 references: view 'crop' for an overview, then slice only the relevant sections, 'motion' for frames, 'code' only where a code licence is listed; 5) build your own design from the principles you saw (layout, type scale, spacing, colour ratios, imagery, motion), not a copy of one site.",
  "Images are the truth; design notes, traits and ranks are automatic hints. Keep licence notices when you adapt published code. Never paste a whole design.",
].join("\n");

export function designWorkflowPrompt(brief: string): string {
  return [
    `Design brief: ${brief}`,
    "",
    "Use the Open Design MCP tools before writing UI code:",
    "1. Call suggest_directions with the brief (add kind or theme if the brief implies them).",
    "2. Check briefMatched and missing terms. If empty, consider relatedSearch.input only when a different category helps. Skip weak matches. Choose a direction only if the images support the brief.",
    '3. Call explore_elements({ like: "<seed id>" }) or a focused query to find 2-3 more references in that direction, including the kinds you need (hero, navigation, pricing, footer, card).',
    '4. Call inspect_elements on the best 1-3 references. For websites inspect the overview first, then request relevant slices only; use view "motion" where frames exist.',
    "5. Write a short design spec: layout grid, type scale and pairing, palette with hex values and ratios, imagery, motion, and which reference each decision comes from.",
    "6. Build it. Combine principles from several references into an original design; use published source only where a code licence is listed, and keep its licence notice.",
  ].join("\n");
}

function formatDirectionsText(result: DirectionsResult): string {
  if (result.status === "invalid_input") {
    const details = (result.errors ?? []).map((e) => `${e.field}: ${e.message}`).join("; ");
    return `Invalid suggest_directions input (${details}).`;
  }
  if (result.status === "empty") {
    const search = result.relatedSearch;
    return (result.message ?? "No directions available.") + (search
      ? ` To explore ${search.total} result(s) in that category, call explore_elements(${JSON.stringify(search.input)}).`
      : "");
  }
  const lines = [
    `Open Design directions for "${result.brief}" (kind ${result.kind}, catalog ${result.catalogVersion}). Brief terms: ${result.terms.join(", ") || "none"}.`,
    "Each row shows a seed and, when available, a compatible visual neighbour. Matches describe the seed only.",
    "Choose a direction only if it fits the brief. Then inspect its references and borrow principles (layout, type scale, colour ratios, imagery, motion). Do not blend all three and do not copy one site.",
  ];
  if (!result.briefMatched) {
    lines.push("No strong match. These are partial matches or general examples. Check missing terms and try a focused query before choosing.");
  }
  for (const direction of result.directions) {
    const matches = direction.matched.length ? ` | matches ${direction.matched.join(", ")}` : "";
    const gaps = direction.missing.length ? ` | missing ${direction.missing.join(", ")}` : "";
    lines.push(`${direction.letter}. ${direction.name} | palette ${direction.palette.join(" ") || "-"}${matches}${gaps}`);
    for (const ref of direction.references) {
      const quality = ref.selection ? ` | ${ref.selection}` : ref.quality !== undefined ? ` | rank ${ref.quality}/100` : "";
      const note = ref.observation ?? ref.design?.summary;
      const notes = note ? "\n      " + note : "";
      lines.push(`   ${direction.letter}${ref.number}. ${ref.id} | ${ref.kind} | "${ref.title}"${quality}${notes}`);
    }
  }
  lines.push('Next: inspect_elements({ ids: ["<id>"], view: "crop" }) to look closely, explore_elements({ like: "<seed id>" }) for more in one direction, or call again with theme or kind.');
  return lines.join("\n");
}

function formatExploreText(result: ExploreCatalogResult): string {
  if (result.status === "invalid_input") {
    const details = (result.errors ?? [])
      .map((e) => `${e.field}: ${e.message}`)
      .join("; ");
    return `Invalid explore_elements input (${details}).`;
  }
  if (result.status === "catalog_changed") {
    return result.message ?? "Catalog changed; restart browsing from page 1.";
  }
  if (result.status === "empty") {
    return result.message ?? "No elements matched.";
  }

  const header =
    result.mode === "index"
      ? `Open Design visual index (${result.total} kinds, catalog ${result.catalogVersion}). Each kind is shown with its highest-ranked reference. Call explore_elements({ kind: "<slug>" }) to browse a category, explore_elements({ query: "editorial serif luxury" }) to search by look, mood, industry or colour, add theme: "dark" | "light", or code: true for references that ship source code.`
      : `Open Design elements (${result.items.length} of ${result.total} shown, catalog ${result.catalogVersion}). Ordered by relevance, editorial selection and rank, with repeated sources deferred. Design notes are automatic hints from the pixels; trust the image over the words. Call inspect_elements({ ids: ["..."], view: "crop" | "motion" | "context" | "code" }) to look closely at 1-3 items; view "motion" works where motion frames are listed and view "code" where a code licence is listed. explore_elements({ like: "<id>" }) shows visually similar references from other makers.`;

  const lines = result.items.map((item) => {
    const countSuffix = item.kindCount !== undefined ? ` (${item.kindCount} items)` : "";
    const code = result.mode === "elements" && item.code ? ` | code ${item.code.license}` : "";
    const quality = item.selection ? ` | ${item.selection}` : item.quality !== undefined ? ` | rank ${item.quality}/100` : "";
    const line = `${item.number}. ${item.id} (rev ${item.revision}) | ${item.kind}${countSuffix} | "${item.title}" | ${item.viewport} ${item.width}x${item.height} | ${item.usage}${quality}${result.mode === "elements" && item.motionFrames ? ` | motion ${item.motionFrames} frames` : ""}${code}`;
    const note = item.observation ?? item.design?.summary;
    return note ? `${line}\n   ${note}` : line;
  });

  const footer = result.nextCursor
    ? `Next page available: pass cursor="${result.nextCursor}" with the same filters.`
    : "End of collection for this view.";

  return [header, ...lines, footer].join("\n");
}

function formatInspectSummary(result: InspectResult): string {
  if (result.status === "invalid_input") {
    const details = (result.errors ?? [])
      .map((e) => `${e.field}: ${e.message}`)
      .join("; ");
    return `Invalid inspect_elements input (${details}).`;
  }
  if (result.status === "request_fewer") {
    return (
      result.message ??
      "Payload exceeds 2 MiB budget without losing readability. Request fewer IDs."
    );
  }

  const lines = result.items.map((entry, idx) => {
    const slot = idx + 1;
    if (entry.status !== "ok") {
      return `${slot}. ${entry.id} | ${entry.status}: ${entry.message}`;
    }
    const parts = [
      `${slot}. ${entry.id} (rev ${entry.revision})`,
      entry.kind,
      `"${entry.title}"`,
      `${entry.viewport} ${entry.width}x${entry.height}`,
      `usage=${entry.usage}`,
      ...(entry.selection ? [`selection=${entry.selection}`] : []),
      `rights=${entry.source.rights}`,
      `context=${entry.contextAvailable ? "available" : "unavailable"}`,
      entry.motionFrames
        ? `motion=${entry.motionFrames} frames (view='motion'; time runs left to right, then top to bottom)`
        : "motion=unavailable",
      entry.code
        ? `code=${entry.code.license}${entry.code.files ? ` (view='code', ${entry.code.files.length} file${entry.code.files.length === 1 ? "" : "s"})` : " (not bundled; use install or source)"}`
        : "code=unavailable",
    ];
    if (entry.code?.install) parts.push(`install: ${entry.code.install}`);
    if (entry.code && result.view === "code") {
      if (entry.code.stack) parts.push(`stack: ${entry.code.stack}`);
      if (entry.code.dependencies?.length) parts.push(`dependencies: ${entry.code.dependencies.join(", ")}`);
      if (entry.code.sourceUrl) parts.push(`source: ${entry.code.sourceUrl}`);
      parts.push(`licence: ${entry.code.license} · ${entry.code.licenseUrl}`);
    }
    if (entry.quality !== undefined) parts.push(`rank ${entry.quality}/100`);
    if (entry.design) {
      parts.push(`design (automatic): ${entry.design.summary}`);
      if (entry.design.traits.length) parts.push(`traits: ${entry.design.traits.join(", ")}`);
    }
    if (entry.similar?.length) {
      parts.push(`similar: ${entry.similar.map((s) => `${s.id} (${s.kind})`).join(", ")}; or explore_elements({ like: "${entry.id}" }) to see them`);
    }
    if (entry.page) parts.push(`Full reference: ${entry.page.title} (${entry.page.id})`);
    if (entry.source.rights === "licensed" || entry.source.rights === "reference") parts.push(`Source: ${entry.source.owner} · ${entry.source.origin}`);
    if (entry.sliceCount) {
      parts.push(`${entry.slice ? `Slice ${entry.slice}` : "Full page"} of ${entry.sliceCount} slices. Request individual slices with view='crop' as needed.`);
      for (const detail of entry.details ?? []) parts.push(`${detail.kind}: ${detail.title} (${detail.id})`);
    }
    if (entry.componentRef) {
      parts.push(`componentRef=${entry.componentRef}`);
    }
    if (entry.observation) {
      const dated = entry.observedAt ? ` (${entry.observedAt})` : "";
      parts.push(`observation${dated}: ${entry.observation}`);
    }
    return parts.join(" | ");
  });

  return [
    `Inspected ${result.items.length} element(s) in view="${result.view}" (status=${result.status}, catalog=${result.catalogVersion}). Distinguish visual observation from interpretation. Stills do not document motion; use view="motion" where frames are available. ${result.view === "code" ? "Source is the maker's published code under the licence stated per item: keep the licence notice, adapt it to the project, and combine ideas instead of pasting a whole design." : "Source code exists only where an item lists code=<licence>; everything else is a visual reference to learn from, not to copy."}`,
    ...lines,
  ].join("\n");
}

export function createOpenDesignMcpServer(
  repository: CatalogRepository,
  onInspected?: (ids: string[]) => void,
): McpServer {
  const server = new McpServer(
    {
      name: "open-design",
      version: "1.0.0-alpha.1",
    },
    {
      capabilities: {
        tools: {},
        prompts: {},
      },
      instructions: SERVER_INSTRUCTIONS,
    },
  );

  server.registerTool(
    "explore_elements",
    {
      title: "Explore visual UI elements",
      description:
        "Browse visual inspiration collected from working designers and design communities. Call with {} for a category index, kind='website' for whole sites, or any other kind from the index for interactions, motion, 3D, heroes and components. Search with query by look, mood, industry or colour; filter dark or light pages with theme; find visually similar work with like=<id>. Results are ranked best first. Compare up to six references and paginate via nextCursor. Use inspect_elements for a closer still, motion frames, full pages, readable slices and, where a code licence is listed, the published source. Set code=true to list only references with source. References are for inspiration: study the idea and build your own version, do not reproduce the work.",
      inputSchema: {
        mode: z
          .enum(EXPLORE_MODES)
          .optional()
          .describe("index (default when empty) or elements (browse individual items)"),
        kind: z
          .string()
          .optional()
          .describe("Category slug discovered from the visual index, e.g. navigation or hero"),
        viewport: z
          .enum(VIEWPORTS)
          .optional()
          .describe("Filter by recorded viewport: desktop, mobile, or unknown"),
        query: z
          .string()
          .optional()
          .describe("Search by look, mood, layout, industry, colour or name, e.g. 'dark futuristic ai', 'serif editorial', 'bento grid' (max 120 chars). Partial matches are allowed and ranked lower."),
        code: z
          .boolean()
          .optional()
          .describe("true to list only references that ship source code or an install command"),
        selection: z.enum(SELECTIONS).optional().describe("Default library includes featured and regular references. Choose featured for editor’s picks, experimental for special effects, alternate for similar takes, or all."),
        theme: z
          .enum(THEMES)
          .optional()
          .describe("Filter by measured overall brightness: dark, light or mixed"),
        like: z
          .string()
          .optional()
          .describe("Element ID: list the visually closest references from other makers, closest first"),
        cursor: z
          .string()
          .optional()
          .describe("Opaque pagination cursor returned as nextCursor from a previous page"),
        limit: z
          .number()
          .optional()
          .describe("Items per page (integer 1-6, default 6)"),
        images: z
          .boolean()
          .optional()
          .describe("Include rendered contact sheet image (default true)"),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args): Promise<CallToolResult> => {
      const browseResult = browseCatalog(repository, args);
      const includeImages = args.images ?? true;

      let sheetImage: Awaited<ReturnType<typeof renderContactSheet>> = null;
      let finalImageStatus = browseResult.imageStatus;
      let finalStatus: string = browseResult.status;
      let extraMessage = browseResult.message;

      if (browseResult.status === "ok" && includeImages) {
        sheetImage = await renderContactSheet({
          sheetId: `sheet-${browseResult.mode}-${browseResult.items.map((i) => i.id).join("-")}`,
          entries: browseResult.items.map((item, idx) => {
            const rec = browseResult.records[idx];
            if (!rec) {
              throw new Error(`Missing catalog record at index ${idx}`);
            }
            const label =
              browseResult.mode === "index" && item.kindCount !== undefined
                ? `${item.kind} (${item.kindCount})`
                : item.id;
            const preview = (item.kind === "website" || item.kind === "interface") && item.height > 1400;
            const sublabel = `${preview ? "Top · " : ""}${item.width}x${item.height} · ${item.viewport}`;
            return {
              number: item.number,
              id: item.id,
              label,
              sublabel,
              ...(preview && { top: { width: item.width, height: item.viewport === "mobile" ? 844 : 1000 } }),
              filePath: repository.resolveAssetPath(rec.cropPath),
            };
          }),
        });

        if (!sheetImage) {
          finalStatus = "request_fewer";
          finalImageStatus = "request_fewer";
          extraMessage =
            "Contact sheet exceeded the 2 MiB budget without losing readability. Retry with a smaller limit.";
        }
      }

      const content: CallToolResult["content"] = [
        {
          type: "text",
          text:
            finalStatus === "request_fewer" && extraMessage
              ? extraMessage
              : formatExploreText(browseResult),
        },
      ];

      if (sheetImage) {
        content.push({
          type: "image",
          data: sheetImage.data.toString("base64"),
          mimeType: sheetImage.mimeType,
        });
      }

      const structuredContent: Record<string, unknown> = {
        status: finalStatus,
        mode: browseResult.mode,
        catalogVersion: browseResult.catalogVersion,
        total: browseResult.total,
        items: browseResult.items,
        nextCursor: browseResult.nextCursor,
        imageStatus: finalImageStatus,
        ...(browseResult.errors ? { errors: browseResult.errors } : {}),
        ...(extraMessage ? { message: extraMessage } : {}),
      };

      return {
        content,
        structuredContent,
        ...(finalStatus === "invalid_input" ? { isError: true } : {}),
      };
    },
  );

  server.registerTool(
    "inspect_elements",
    {
      title: "Inspect selected visual elements",
      description:
        "Inspect 1-3 references. Use crop for the still or a complete website, motion for a time-ordered sheet of frames from the original recording (when motion frames are listed), context for a highlighted detail, code for the maker's published source and install command (when a code licence is listed). Follow page and details IDs in either direction. For long pages read sliceCount then request individual slices.",
      inputSchema: {
        ids: z
          .array(z.string())
          .describe("1 to 3 unique stable element IDs in desired display order"),
        view: z
          .enum(INSPECT_VIEWS)
          .describe("'crop' for a still, full page or detail; 'motion' for time-ordered frames; 'context' for marked placement; 'code' for published source files"),
        slice: z.number().int().positive().optional().describe("Website or interface crop: 1-based vertical segment, 1000 pixels high except the last. Omit for overview."),
        file: z.string().optional().describe("View 'code' only: return this one file by its listed path, for files left out of the first response."),
        images: z
          .boolean()
          .optional()
          .describe("Include rendered detail images (default true)"),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args): Promise<CallToolResult> => {
      const inspectResult = await inspectElements(repository, args);
      if (inspectResult.status === "ok" || inspectResult.status === "partial") {
        onInspected?.(inspectResult.items.flatMap(item => item.status === "ok" ? [item.id] : []));
      }

      const content: CallToolResult["content"] = [
        {
          type: "text",
          text: formatInspectSummary(inspectResult),
        },
      ];

      // Put the element's text ID immediately before each image block
      const imageById = new Map(inspectResult.images.map((img) => [img.id, img]));
      for (const entry of inspectResult.items) {
        if (entry.status !== "ok") continue;
        const img = imageById.get(entry.id);
        if (!img) continue;
        content.push({
          type: "text",
          text: `Image for ${entry.id} (rev ${entry.revision}, view=${entry.view}, rendered=${img.width}x${img.height}, original=${entry.width}x${entry.height}): "${entry.title}"`,
        });
        content.push({
          type: "image",
          data: img.data.toString("base64"),
          mimeType: img.mimeType,
        });
      }

      for (const delivery of inspectResult.code ?? []) {
        for (const f of delivery.files) {
          content.push({
            type: "text",
            text: `File ${f.path} for ${delivery.id}:\n\`\`\`\n${f.content}\n\`\`\``,
          });
        }
        if (delivery.omitted.length) {
          content.push({
            type: "text",
            text: `More files for ${delivery.id}, not included to keep this response small. Request one with file="<path>": ${delivery.omitted.map((o) => `${o.path} (${o.bytes} chars)`).join(", ")}`,
          });
        }
      }

      const structuredContent: Record<string, unknown> = {
        status: inspectResult.status,
        view: inspectResult.view,
        catalogVersion: inspectResult.catalogVersion,
        items: inspectResult.items,
        imageStatus: inspectResult.imageStatus,
        totalBase64Bytes: inspectResult.totalBase64Bytes,
        ...(inspectResult.errors ? { errors: inspectResult.errors } : {}),
        ...(inspectResult.message ? { message: inspectResult.message } : {}),
      };

      return {
        content,
        structuredContent,
        ...(inspectResult.status === "invalid_input" ? { isError: true } : {}),
      };
    },
  );

  server.registerTool(
    "suggest_directions",
    {
      title: "Suggest visual directions for a brief",
      description:
        "Start here when you have a design brief. Returns up to three distinct visual directions (A, B, C), each a seed with optional visual neighbours, with theme, shared traits, palette and one contact sheet (one row per direction). Choose one direction deliberately, then use explore_elements and inspect_elements to study it. Infers the category for named patterns and mobile screens. General style briefs default to websites. Set kind to override.",
      inputSchema: {
        viewport: z.enum(VIEWPORTS).optional().describe("Only references captured at this viewport"),
        brief: z
          .string()
          .describe("What you are designing in plain words: product, audience, mood, style, e.g. 'exclusive minimal architecture studio' (3-500 chars)"),
        kind: z.string().optional().describe("Optional category slug from explore_elements({}) to override inference"),
        selection: z.enum(SELECTIONS).optional().describe("Default library includes featured and regular references. Choose featured for editor’s picks, experimental for special effects, alternate for similar takes, or all."),
        theme: z.enum(THEMES).optional().describe("Only directions with this measured brightness: dark, light or mixed"),
        images: z.boolean().optional().describe("Include the contact sheet (default true)"),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args): Promise<CallToolResult> => {
      const result = suggestDirections(repository, args);
      const content: CallToolResult["content"] = [{ type: "text", text: formatDirectionsText(result) }];
      if (result.status === "ok" && (args.images ?? true)) {
        let number = 0;
        const entries = result.directions.flatMap((direction, row) =>
          direction.references.slice(0, 2).map((ref, col) => {
            const record = result.records[row]?.[col];
            if (!record) throw new Error(`Missing record for direction ${direction.letter}`);
            const preview = (ref.kind === "website" || ref.kind === "interface") && ref.height > 1400;
            return {
              number: ++number,
              row,
              id: ref.id,
              label: `${direction.letter}${ref.number} ${ref.id}`,
              sublabel: `${preview ? "Top · " : ""}${ref.width}x${ref.height}`,
              ...(preview && { top: { width: ref.width, height: ref.viewport === "mobile" ? 844 : 1000 } }),
              filePath: repository.resolveAssetPath(record.cropPath),
            };
          }),
        );
        const sheet = await renderContactSheet({ sheetId: `directions-${entries.map((e) => e.id).join("-")}`, entries });
        if (sheet) content.push({ type: "image", data: sheet.data.toString("base64"), mimeType: sheet.mimeType });
      }
      const { records: _records, ...structured } = result;
      return {
        content,
        structuredContent: { ...structured },
        ...(result.status === "invalid_input" ? { isError: true } : {}),
      };
    },
  );

  server.registerPrompt(
    "design_with_references",
    {
      title: "Design with Open Design references",
      description: "Step-by-step workflow: brief, directions, choose one, inspect, spec, build.",
      argsSchema: { brief: z.string().describe("What you are designing") },
    },
    ({ brief }) => ({
      messages: [{ role: "user", content: { type: "text", text: designWorkflowPrompt(brief) } }],
    }),
  );

  return server;
}
