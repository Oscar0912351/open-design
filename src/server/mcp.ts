import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { browseCatalog } from "../catalog/browse.js";
import {
  EXPLORE_MODES,
  INSPECT_VIEWS,
  VIEWPORTS,
  type CatalogRepository,
  type ExploreCatalogResult,
  type InspectResult,
} from "../catalog/contract.js";
import { inspectElements } from "../catalog/inspect.js";
import { renderContactSheet } from "../media/sheet.js";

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
      ? `Open Design visual index (${result.total} kinds, catalog ${result.catalogVersion}). Call explore_elements({ kind: "<slug>" }) to browse a category, or explore_elements({ mode: "elements" }) to browse all elements.`
      : `Open Design elements (${result.items.length} of ${result.total} shown, catalog ${result.catalogVersion}). Call inspect_elements({ ids: ["..."], view: "crop" | "motion" | "context" }) to look closely at 1-3 items; view "motion" works where motion frames are listed.`;

  const lines = result.items.map((item) => {
    const countSuffix = item.kindCount !== undefined ? ` (${item.kindCount} items)` : "";
    return `${item.number}. ${item.id} (rev ${item.revision}) | ${item.kind}${countSuffix} | "${item.title}" | ${item.viewport} ${item.width}x${item.height} | ${item.usage}${result.mode === "elements" && item.motionFrames ? ` | motion ${item.motionFrames} frames` : ""}`;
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
      `rights=${entry.source.rights}`,
      `context=${entry.contextAvailable ? "available" : "unavailable"}`,
      entry.motionFrames
        ? `motion=${entry.motionFrames} frames (view='motion'; time runs left to right, then top to bottom)`
        : "motion=unavailable",
    ];
    if (entry.page) parts.push(`Full reference: ${entry.page.title} (${entry.page.id})`);
    if (entry.source.rights === "licensed" || entry.source.rights === "reference") parts.push(`Source: ${entry.source.owner} · ${entry.source.origin}`);
    if (entry.sliceCount) {
      parts.push(`${entry.slice ? `Slice ${entry.slice}` : "Full page"} of ${entry.sliceCount} slices. Use view='crop' and slice=1..${entry.sliceCount} to read top to bottom.`);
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
    `Inspected ${result.items.length} element(s) in view="${result.view}" (status=${result.status}, catalog=${result.catalogVersion}). Distinguish visual observation from interpretation. Stills do not document motion; use view="motion" where frames are available. No source code is provided.`,
    ...lines,
  ].join("\n");
}

export function createOpenDesignMcpServer(repository: CatalogRepository): McpServer {
  const server = new McpServer(
    {
      name: "open-design",
      version: "1.0.0-alpha.1",
    },
    {
      capabilities: {
        tools: {},
      },
    },
  );

  server.registerTool(
    "explore_elements",
    {
      title: "Explore visual UI elements",
      description:
        "Browse visual inspiration collected from working designers and design communities. Call with {} for a category index, kind='website' for whole sites, or any other kind from the index for interactions, motion, 3D, heroes and components. Search with query. Compare up to six references and paginate via nextCursor. Use inspect_elements for a closer still, motion frames, full pages and readable slices. References are for inspiration: study the idea and build your own version, do not reproduce the work.",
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
          .describe("Optional search across title, kind, tags, and observation (max 120 chars)"),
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
        "Inspect 1-3 references. Use crop for the still or a complete website, motion for a time-ordered sheet of frames from the original recording (when motion frames are listed), context for a highlighted detail. Follow page and details IDs in either direction. For long pages read sliceCount then request individual slices.",
      inputSchema: {
        ids: z
          .array(z.string())
          .describe("1 to 3 unique stable element IDs in desired display order"),
        view: z
          .enum(INSPECT_VIEWS)
          .describe("'crop' for a still, full page or detail; 'motion' for time-ordered frames; 'context' for marked placement"),
        slice: z.number().int().positive().optional().describe("Website or interface crop: 1-based vertical segment, 1000 pixels high except the last. Omit for overview."),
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

  return server;
}
