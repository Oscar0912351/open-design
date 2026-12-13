import {
  inspectInputSchema,
  type CatalogElementRecord,
  type CatalogRepository,
  type FieldError,
  type InspectedElementEntry,
  type InspectedElementOk,
  type InspectResult,
  type RenderedImageAsset,
} from "./contract.js";
import { renderContextView } from "../media/context.js";
import { MAX_CALL_BASE64_BYTES, renderCropDetail } from "../media/crop.js";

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

  const { ids, view, slice } = parsed.data;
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
      ...(page ? { page: { id: page.id, title: page.title } } : {}),
      ...(website ? {
        sliceCount,
        ...(slice ? { slice } : {}),
        details: repository.listAllowedElements()
          .filter(item => item.pageId === id)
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
