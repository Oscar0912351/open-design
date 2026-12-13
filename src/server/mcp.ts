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
      : `Open Design elements (${result.items.length} of ${result.total} shown, catalog ${result.catalogVersion}). Call inspect_elements({ ids: ["..."], view: "crop" | "context" }) to look closely at 1-3 items.`;

  const lines = result.items.map((item) => {
    const countSuffix = item.kindCount !== undefined ? ` (${item.kindCount} items)` : "";
    return `${item.number}. ${item.id} (rev ${item.revision}) | ${item.kind}${countSuffix} | "${item.title}" | ${item.viewport} ${item.width}x${item.height} | ${item.usage}`;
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
    ];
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
    `Inspected ${result.items.length} element(s) in view="${result.view}" (status=${result.status}, catalog=${result.catalogVersion}). Distinguish visual observation from interpretation; images do not document motion or code unless explicitly provided.`,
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
        "Browse the curated Open Design visual element library. Call with {} for a visual category index with actual counts. Pass kind, viewport, query, or mode='elements' to view a numbered visual contact sheet of up to 6 elements and paginate via nextCursor. Use inspect_elements afterwards to zoom into 1-3 promising IDs at higher resolution or in page context.",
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
            const sublabel = `${item.width}x${item.height} · ${item.viewport}`;
            return {
              number: item.number,
              id: item.id,
              label,
              sublabel,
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
        "Inspect 1 to 3 chosen element IDs from explore_elements in higher resolution (view='crop') or highlighted on their original page without occlusion (view='context'). Returns separate image blocks preceded by each element's ID and metadata.",
      inputSchema: {
        ids: z
          .array(z.string())
          .describe("1 to 3 unique stable element IDs in desired display order"),
        view: z
          .enum(INSPECT_VIEWS)
          .describe("'crop' for the isolated element or 'context' for marked full-page placement"),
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
