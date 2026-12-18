import fs from "node:fs/promises";
import { z } from "zod";
import {
  inspectInputSchema,
  type CatalogCode,
  type CatalogElementRecord,
  type CodeDelivery,
  type CodeFile,
  type CatalogRepository,
  type FieldError,
  type InspectedElementEntry,
  type InspectedElementOk,
  type InspectResult,
  type RenderedImageAsset,
} from "./contract.js";
import { inSelection } from "./search.js";
import { renderContextView } from "../media/context.js";
import { MAX_CALL_BASE64_BYTES, renderCropDetail } from "../media/crop.js";

/** Characters of source returned by one call, shared between the requested ids. */
export const CODE_BUDGET_CHARS = 60_000;
/** Ceiling for one file requested by name. */
export const CODE_FILE_LIMIT_CHARS = 200_000;

const codeBundleSchema = z.object({
  files: z.array(z.object({ path: z.string().min(1), content: z.string() })).min(1),
});

/** Reads the bundled source of a reference. Empty when its licence only allows a pointer to the maker's registry. */
export async function readCodeBundle(
  repository: CatalogRepository,
  record: CatalogElementRecord,
): Promise<CodeFile[]> {
  if (!record.code?.path) return [];
  const raw = await fs.readFile(repository.resolveAssetPath(record.code.path), "utf8");
  return codeBundleSchema.parse(JSON.parse(raw)).files;
}

function publicCode(code: CatalogCode): Omit<CatalogCode, "path"> {
  return Object.fromEntries(Object.entries(code).filter(([key]) => key !== "path")) as Omit<CatalogCode, "path">;
}

function clipFile(file: CodeFile, limit: number): CodeFile {
  if (file.content.length <= limit) return file;
  return {
    path: file.path,
    content: `${file.content.slice(0, limit)}\n/* Open Design: cut after ${limit} of ${file.content.length} characters. Request this file alone with file="${file.path}", or read it at the source. */\n`,
  };
}

function toFieldErrors(issues: ReadonlyArray<{ path: ReadonlyArray<PropertyKey>; message: string }>): FieldError[] {
  return issues.map((issue) => ({
    field: issue.path.length > 0 ? issue.path.map(String).join(".") : "input",
    message: issue.message,
  }));
}

export async function inspectElements(
  repository: CatalogRepository,
  rawInput: unknown,
  options?: { maxTotalBase64Bytes?: number | undefined },
): Promise<InspectResult> {
  const parsed = inspectInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      status: "invalid_input",
      view: "crop",
      catalogVersion: repository.catalogVersion,
      items: [],
      images: [],
      imageStatus: "none",
      totalBase64Bytes: 0,
      errors: toFieldErrors(parsed.error.issues),
      message: "Invalid inspect_elements parameters.",
    };
  }

  const { ids, view, slice, file } = parsed.data;
  if (file !== undefined && view !== "code") {
    return {
      status: "invalid_input",
      view,
      catalogVersion: repository.catalogVersion,
      items: [],
      images: [],
      imageStatus: "none",
      totalBase64Bytes: 0,
      errors: [{ field: "file", message: "file is only valid with view 'code'" }],
      message: "Invalid inspect_elements parameters.",
    };
  }
  const sliceHeight = 1000;
  const includeImages = parsed.data.images ?? true;
  const maxTotalBudget = options?.maxTotalBase64Bytes ?? MAX_CALL_BASE64_BYTES;

  const entries: InspectedElementEntry[] = [];
  const renderQueue: Array<{
    entryIndex: number;
    record: CatalogElementRecord;
  }> = [];

  for (const id of ids) {
    const record = repository.getAllowedElementById(id);
    if (!record) {
      entries.push({
        status: "unavailable",
        id,
        message: `Element '${id}' does not exist or is not permitted for model transfer.`,
      });
      continue;
    }

    const website = record.kind === "website" || record.kind === "interface";
    const sliceCount = Math.ceil(record.height / sliceHeight);
    if (slice !== undefined && (!website || view !== "crop" || slice > sliceCount)) {
      entries.push({ id, status: "unavailable", message: website
        ? `Use view='crop' with slice 1 to ${sliceCount}.` : "Only websites and interfaces have slices." });
      continue;
    }
    const page = record.pageId ? repository.getAllowedElementById(record.pageId) : undefined;
    const contextAvailable = Boolean(record.contextPath && record.contextRect);
    if (view === "context" && !contextAvailable) {
      entries.push({
        status: "context_unavailable",
        id: record.id,
        revision: record.revision,
        title: record.title,
        message: `Full-page context is not available for '${record.id}'. Use view='crop' to inspect the element.`,
      });
      continue;
    }

    if (view === "motion" && !record.motionPath) {
      entries.push({
        status: "motion_unavailable",
        id: record.id,
        revision: record.revision,
        title: record.title,
        message: `No motion frames are recorded for '${record.id}'. Use view='crop' to inspect the still.`,
      });
      continue;
    }

    if (view === "code" && !record.code) {
      entries.push({
        status: "code_unavailable",
        id: record.id,
        revision: record.revision,
        title: record.title,
        message: `No source code is published for '${record.id}'. It is a visual reference only; build your own implementation from what you see.`,
      });
      continue;
    }

    const okEntry: InspectedElementOk = {
      status: "ok",
      id: record.id,
      revision: record.revision,
      kind: record.kind,
      title: record.title,
      viewport: record.viewport,
      width: record.width,
      height: record.height,
      alt: record.alt,
      usage: record.usage,
      ...(record.selection ? { selection: record.selection } : {}),
      ...(record.usage === "reusable" && record.componentRef
        ? { componentRef: record.componentRef }
        : {}),
      ...(record.observation ? { observation: record.observation } : {}),
      ...(record.observedAt ? { observedAt: record.observedAt } : {}),
      source: {
        id: record.source.id,
        title: record.source.title,
        origin: record.source.origin,
        owner: record.source.owner,
        rights: record.source.rights,
        reviewedAt: record.source.reviewedAt,
      },
      view,
      contextAvailable,
      ...(record.motionFrames ? { motionFrames: record.motionFrames } : {}),
      ...(record.code ? { code: publicCode(record.code) } : {}),
      ...(record.quality !== undefined ? { quality: record.quality } : {}),
      ...(record.design ? { design: record.design } : {}),
      ...(record.similar?.length ? {
        similar: record.similar
          .map((similarId) => repository.getAllowedElementById(similarId))
          .filter((item): item is CatalogElementRecord => item !== undefined && inSelection(item))
          .map(({ id, title, kind }) => ({ id, title, kind })),
      } : {}),
      ...(page ? { page: { id: page.id, title: page.title } } : {}),
      ...(website ? {
        sliceCount,
        ...(slice ? { slice } : {}),
        details: repository.listAllowedElements()
          .filter(item => item.pageId === id && (inSelection(item) || item.selection === record.selection))
          .map(({ id, title, kind }) => ({ id, title, kind })),
      } : {}),
    };

    const entryIndex = entries.length;
    entries.push(okEntry);
    renderQueue.push({ entryIndex, record });
  }

  if (renderQueue.length === 0) {
    return {
      status: "unavailable",
      view,
      catalogVersion: repository.catalogVersion,
      items: entries,
      images: [],
      imageStatus: "none",
      totalBase64Bytes: 0,
      message: "None of the requested elements could be rendered for this view.",
    };
  }

  if (view === "code") {
    const perElement = Math.floor(CODE_BUDGET_CHARS / renderQueue.length);
    const code: CodeDelivery[] = [];
    for (const item of renderQueue) {
      const all = await readCodeBundle(repository, item.record);
      if (file !== undefined) {
        const wanted = all.find((f) => f.path === file) ?? all.find((f) => f.path.endsWith(`/${file}`));
        if (!wanted) {
          entries[item.entryIndex] = {
            status: "code_unavailable",
            id: item.record.id,
            revision: item.record.revision,
            title: item.record.title,
            message: all.length
              ? `'${item.record.id}' has no file '${file}'. Files: ${all.map((f) => f.path).join(", ")}.`
              : `The source of '${item.record.id}' is not bundled. Use its install command or source URL.`,
          };
          continue;
        }
        code.push({ id: item.record.id, files: [clipFile(wanted, CODE_FILE_LIMIT_CHARS)], omitted: [] });
        continue;
      }
      const files: CodeFile[] = [];
      const omitted: CodeDelivery["omitted"] = [];
      let used = 0;
      for (const f of all) {
        if (files.length === 0) {
          const first = clipFile(f, perElement);
          files.push(first);
          used += first.content.length;
        } else if (used + f.content.length <= perElement) {
          files.push(f);
          used += f.content.length;
        } else {
          omitted.push({ path: f.path, bytes: f.content.length });
        }
      }
      code.push({ id: item.record.id, files, omitted });
    }
    const issues = entries.some((entry) => entry.status !== "ok");
    return {
      status: code.length === 0 ? "unavailable" : issues ? "partial" : "ok",
      view,
      catalogVersion: repository.catalogVersion,
      items: entries,
      images: [],
      code,
      imageStatus: "none",
      totalBase64Bytes: 0,
    };
  }

  const images: RenderedImageAsset[] = [];
  let totalBase64Bytes = 0;

  if (includeImages) {
    const perImageBudget = Math.floor(maxTotalBudget / renderQueue.length);

    for (const item of renderQueue) {
      let rendered: RenderedImageAsset | null;
      if (view === "context") {
        if (!item.record.contextPath || !item.record.contextRect) {
          throw new Error(`Invariant broken: context missing for ${item.record.id}`);
        }
        rendered = await renderContextView({
          id: item.record.id,
          contextFilePath: repository.resolveAssetPath(item.record.contextPath),
          rect: item.record.contextRect,
          maxBase64Bytes: perImageBudget,
        });
      } else if (view === "motion") {
        if (!item.record.motionPath) {
          throw new Error(`Invariant broken: motion missing for ${item.record.id}`);
        }
        rendered = await renderCropDetail({
          id: item.record.id,
          filePath: repository.resolveAssetPath(item.record.motionPath),
          maxBase64Bytes: perImageBudget,
        });
      } else {
        const y = ((slice ?? 1) - 1) * sliceHeight;
        rendered = await renderCropDetail({
          id: item.record.id,
          filePath: repository.resolveAssetPath(item.record.cropPath),
          ...(slice ? { rect: { x: 0, y, width: item.record.width, height: Math.min(sliceHeight, item.record.height - y) } } : {}),
          maxBase64Bytes: perImageBudget,
        });
      }

      if (!rendered) {
        return {
          status: "request_fewer",
          view,
          catalogVersion: repository.catalogVersion,
          items: entries,
          images: [],
          imageStatus: "request_fewer",
          totalBase64Bytes: 0,
          message:
            "Combined images exceed the 2 MiB payload budget without losing readability. Inspect fewer IDs per call.",
        };
      }

      totalBase64Bytes += rendered.base64Bytes;
      if (totalBase64Bytes > maxTotalBudget) {
        return {
          status: "request_fewer",
          view,
          catalogVersion: repository.catalogVersion,
          items: entries,
          images: [],
          imageStatus: "request_fewer",
          totalBase64Bytes: 0,
          message:
            "Combined images exceed the 2 MiB payload budget. Inspect fewer IDs per call.",
        };
      }

      const targetEntry = entries[item.entryIndex];
      if (targetEntry && targetEntry.status === "ok") {
        targetEntry.renderedWidth = rendered.width;
        targetEntry.renderedHeight = rendered.height;
      }
      images.push(rendered);
    }
  }

  const hasIssues = entries.some((entry) => entry.status !== "ok");
  return {
    status: hasIssues ? "partial" : "ok",
    view,
    catalogVersion: repository.catalogVersion,
    items: entries,
    images,
    imageStatus: includeImages ? "included" : "omitted_by_request",
    totalBase64Bytes,
  };
}
