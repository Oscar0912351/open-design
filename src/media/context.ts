import sharp from "sharp";
import type { PixelRect, RenderedImageAsset } from "../catalog/contract.js";
import { cachedRender, renderKey } from "./cache.js";
import {
  encodeRenderedPixels,
  MAX_CALL_BASE64_BYTES,
  MAX_DETAIL_LONG_SIDE,
  validateRectInBounds,
} from "./crop.js";

const OUTER_PAD = 18;
const STROKE_WIDTH = 4;

/**
 * Renders the full-page context image with a crisp, non-occluding petrol outline
 * drawn strictly OUTSIDE the element rectangle. Padding the canvas ensures elements
 * flush with page edges (x=0 or y=0) are still outlined cleanly without covering pixels.
 */
export async function renderContextView(options: {
  id: string;
  contextFilePath: string;
  rect: PixelRect;
  maxLongSide?: number | undefined;
  maxBase64Bytes?: number | undefined;
}): Promise<RenderedImageAsset | null> {
  const maxLongSide = options.maxLongSide ?? MAX_DETAIL_LONG_SIDE;
  const maxBase64Bytes = options.maxBase64Bytes ?? MAX_CALL_BASE64_BYTES;

  const render = async (): Promise<RenderedImageAsset | null> => {
    const oriented = await sharp(options.contextFilePath)
      .rotate()
      .png()
      .toBuffer({ resolveWithObject: true });
    const pageW = oriented.info.width;
    const pageH = oriented.info.height;

    validateRectInBounds(options.rect, pageW, pageH);

    const canvasW = pageW + OUTER_PAD * 2;
    const canvasH = pageH + OUTER_PAD * 2;

    // Outline sits completely outside the element box so zero element pixels are covered
    const halfStroke = STROKE_WIDTH / 2;
    const outlineX = OUTER_PAD + options.rect.x - halfStroke - 2;
    const outlineY = OUTER_PAD + options.rect.y - halfStroke - 2;
    const outlineW = options.rect.width + STROKE_WIDTH + 4;
    const outlineH = options.rect.height + STROKE_WIDTH + 4;

    const overlaySvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${canvasW}" height="${canvasH}" viewBox="0 0 ${canvasW} ${canvasH}">
    <rect x="${OUTER_PAD - 1}" y="${OUTER_PAD - 1}" width="${pageW + 2}" height="${pageH + 2}" fill="none" stroke="#C7CCC6" stroke-width="1"/>
    <rect x="${outlineX}" y="${outlineY}" width="${outlineW}" height="${outlineH}" fill="none" stroke="#FFFFFF" stroke-width="${STROKE_WIDTH + 2}" rx="3"/>
    <rect x="${outlineX}" y="${outlineY}" width="${outlineW}" height="${outlineH}" fill="none" stroke="#075E58" stroke-width="${STROKE_WIDTH}" rx="3"/>
  </svg>`;

    const composited = await sharp({
      create: {
        width: canvasW,
        height: canvasH,
        channels: 4,
        background: "#F6F5F1",
      },
    })
      .composite([
        { input: oriented.data, left: OUTER_PAD, top: OUTER_PAD },
        { input: Buffer.from(overlaySvg), left: 0, top: 0 },
      ])
      .raw()
      .toBuffer({ resolveWithObject: true });

    return encodeRenderedPixels(
      composited.data,
      composited.info.width,
      composited.info.height,
      composited.info.channels,
      options.id,
      maxBase64Bytes,
      maxLongSide,
    );
  };

  return cachedRender(
    renderKey([
      "context",
      options.contextFilePath,
      options.rect,
      maxLongSide,
      maxBase64Bytes,
    ]),
    render,
    [options.contextFilePath],
  );
}
