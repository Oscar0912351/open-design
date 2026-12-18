import sharp, { type OverlayOptions } from "sharp";
import type { RenderedImageAsset } from "../catalog/contract.js";
import { cachedRender, renderKey } from "./cache.js";
import { encodeRenderedPixels, MAX_CALL_BASE64_BYTES } from "./crop.js";

export const MAX_SHEET_SIZE = 1536;

export interface ContactSheetEntry {
  number: number;
  /** Optional explicit row for directions with no second example. */
  row?: number;
  id: string;
  label: string;
  sublabel: string;
  filePath: string;
  top?: { width: number; height: number };
}

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function truncateText(value: string, maxChars: number): string {
  if (value.length <= maxChars) return value;
  return `${value.slice(0, Math.max(1, maxChars - 3))}...`;
}

interface CellRender {
  fitted: { data: Buffer; info: { width: number; height: number } };
  entry: ContactSheetEntry;
  cellX: number;
  cellY: number;
  imageLeft: number;
  imageTop: number;
}

/**
 * Renders a numbered visual contact sheet (max 1536x1536, up to 2 columns x 3 rows).
 * Numbers and short ID labels live strictly in a dedicated top margin per cell so
 * no badge ever occludes the UI element, and elements preserve exact aspect ratio
 * using `fit: "inside"` without enlargement or silent cropping.
 */
export async function renderContactSheet(options: {
  entries: ContactSheetEntry[];
  sheetId?: string | undefined;
  maxBase64Bytes?: number | undefined;
}): Promise<RenderedImageAsset | null> {
  const { entries } = options;
  if (entries.length === 0) {
    throw new Error("Cannot render a contact sheet with zero entries.");
  }
  if (entries.length > 6) {
    throw new Error(`Contact sheet supports at most 6 entries; received ${entries.length}.`);
  }

  const maxBase64Bytes = options.maxBase64Bytes ?? MAX_CALL_BASE64_BYTES;

  const render = async (): Promise<RenderedImageAsset | null> => {
    const singleColumn = entries.every((entry, index) => entry.row === index);
    const cols = entries.length === 1 || singleColumn ? 1 : 2;
    const rows = Math.max(...entries.map((entry, i) => entry.row ?? Math.floor(i / cols))) + 1;

    const outerPad = 24;
    const gap = 20;
    const headerHeight = 40;
    const innerPad = 14;

    const sheetWidth = cols === 1 ? 960 : MAX_SHEET_SIZE;
    const cellWidth = Math.floor((sheetWidth - outerPad * 2 - gap * (cols - 1)) / cols);
    const maxCellHeight = Math.floor((MAX_SHEET_SIZE - outerPad * 2 - gap * (rows - 1)) / rows);
    const cellHeight = Math.min(480, maxCellHeight);
    const sheetHeight = outerPad * 2 + rows * cellHeight + (rows - 1) * gap;

    const imageBoxWidth = cellWidth - innerPad * 2;
    const imageBoxHeight = cellHeight - headerHeight - innerPad * 2;

    // Each entry decodes its own source; run them together so libvips can use
    // several threads instead of one after another.
    const cells: CellRender[] = await Promise.all(
      entries.map(async (entry, idx) => {
        const col = entry.row === undefined ? idx % cols : Number(entries[idx - 1]?.row === entry.row);
        const row = entry.row ?? Math.floor(idx / cols);
        const cellX = outerPad + col * (cellWidth + gap);
        const cellY = outerPad + row * (cellHeight + gap);

        // Orient & fit inside the dedicated image area without upscaling or cropping
        const oriented = sharp(entry.filePath).autoOrient();
        if (entry.top) oriented.extract({ left: 0, top: 0, ...entry.top });
        const fitted = await oriented
          .resize({
            width: imageBoxWidth,
            height: imageBoxHeight,
            fit: "inside",
            withoutEnlargement: true,
          })
          .png()
          .toBuffer({ resolveWithObject: true });

        return {
          entry,
          fitted,
          cellX,
          cellY,
          imageLeft: cellX + innerPad + Math.floor((imageBoxWidth - fitted.info.width) / 2),
          imageTop:
            cellY + headerHeight + innerPad + Math.floor((imageBoxHeight - fitted.info.height) / 2),
        };
      }),
    );

    const composites: OverlayOptions[] = [];
    const svgCells: string[] = [];

    for (let idx = 0; idx < cells.length; idx += 1) {
      const cell = cells[idx];
      if (!cell) continue;
      const { entry, fitted, cellX, cellY } = cell;

      const safeLabel = escapeXml(truncateText(entry.label, 34));
      const safeSub = escapeXml(truncateText(entry.sublabel, 28));

      svgCells.push(`
      <rect x="${cellX}" y="${cellY}" width="${cellWidth}" height="${cellHeight}" rx="6" fill="#FFFFFF" stroke="#D5D8D2" stroke-width="1.5"/>
      <rect x="${cellX}" y="${cellY}" width="${cellWidth}" height="${headerHeight}" rx="6" fill="#ECECE6"/>
      <rect x="${cellX}" y="${cellY + headerHeight - 6}" width="${cellWidth}" height="6" fill="#ECECE6"/>
      <line x1="${cellX}" y1="${cellY + headerHeight}" x2="${cellX + cellWidth}" y2="${cellY + headerHeight}" stroke="#D5D8D2" stroke-width="1"/>
      <rect x="${cellX + 10}" y="${cellY + 7}" width="26" height="26" rx="5" fill="#075E58"/>
      <text x="${cellX + 23}" y="${cellY + 25}" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="14" font-weight="700" fill="#FFFFFF">${entry.number}</text>
      <text x="${cellX + 46}" y="${cellY + 25}" font-family="DejaVu Sans, Arial, sans-serif" font-size="14" font-weight="700" fill="#192522">${safeLabel}</text>
      <text x="${cellX + cellWidth - 12}" y="${cellY + 25}" text-anchor="end" font-family="DejaVu Sans, Arial, sans-serif" font-size="12" fill="#52605C">${safeSub}</text>
      <rect x="${cell.imageLeft - 1}" y="${cell.imageTop - 1}" width="${fitted.info.width + 2}" height="${fitted.info.height + 2}" fill="none" stroke="#E2E4DF" stroke-width="1"/>
    `);

      composites.push({
        input: fitted.data,
        left: cell.imageLeft,
        top: cell.imageTop,
      });
    }

    const baseSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${sheetWidth}" height="${sheetHeight}" viewBox="0 0 ${sheetWidth} ${sheetHeight}">
    <rect width="${sheetWidth}" height="${sheetHeight}" fill="#F6F5F1"/>
    ${svgCells.join("")}
  </svg>`;

    // The sheet goes straight to the encoder as pixels: an intermediate PNG would
    // cost about 45 ms and would only be decoded again.
    const rawSheet = await sharp(Buffer.from(baseSvg))
      .composite(composites)
      .raw()
      .toBuffer({ resolveWithObject: true });
    const id = options.sheetId ?? "contact-sheet";

    return encodeRenderedPixels(
      rawSheet.data,
      rawSheet.info.width,
      rawSheet.info.height,
      rawSheet.info.channels,
      id,
      maxBase64Bytes,
      MAX_SHEET_SIZE,
    );
  };

  return cachedRender(
    renderKey([
      "sheet",
      options.sheetId ?? null,
      maxBase64Bytes,
      entries.map((entry) => [
        entry.number,
        entry.row ?? null,
        entry.id,
        entry.label,
        entry.sublabel,
        entry.top ?? null,
        entry.filePath,
      ]),
    ]),
    render,
    entries.map((entry) => entry.filePath),
  );
}
