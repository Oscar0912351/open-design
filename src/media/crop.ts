import sharp, { type Channels, type Sharp } from "sharp";
import type { PixelRect, RenderedImageAsset } from "../catalog/contract.js";
import { cachedRender, renderKey } from "./cache.js";

export const MAX_DETAIL_LONG_SIDE = 1600;
export const MAX_CALL_BASE64_BYTES = 2 * 1024 * 1024;
export const MIN_READABLE_LONG_SIDE = 320;

const SCALE_STEPS = [1, 0.85, 0.7, 0.55];
// One JPEG pass per size. Small crops keep quality 92; sheets and full pages above
// a megapixel use 86. mozjpeg's trellis search and scan optimisation cost 85 ms on
// a 1536x1528 sheet for 10% fewer bytes, so they stay off: the encode then takes
// 32 ms where the old build spent 50 ms on a PNG that was four times larger.
const JPEG_OPTIONS = {
  mozjpeg: true,
  trellisQuantisation: false,
  overshootDeringing: false,
  optimiseScans: false,
} as const;
const JPEG_QUALITY_SMALL = 92;
const JPEG_QUALITY_LARGE = 86;
const LARGE_PIXELS = 1_000_000;
// PNG is lossless, but across 86 catalog images it never produced fewer bytes than
// quality-90 JPEG, not even for flat mockups (9 KB against 3 KB at the flattest).
// It is therefore only encoded when it costs nothing (a composite the caller has
// already rendered) or when the pixels score below this limit - nearly flat art.
const PNG_FLATNESS_LIMIT = 1;
const PNG_PREFERENCE_RATIO = 1.15;
// PNG cover-compression. Level 9 buys about 5% fewer bytes for three times the CPU.
const PNG_LEVEL = 6;

type Candidate = {
  mimeType: "image/png" | "image/jpeg";
  data: Buffer;
  width: number;
  height: number;
  base64Bytes: number;
};

function candidate(
  mimeType: Candidate["mimeType"],
  data: Buffer,
  width: number,
  height: number,
): Candidate {
  return { mimeType, data, width, height, base64Bytes: base64ByteLength(data) };
}

export function base64ByteLength(buffer: Buffer): number {
  return Math.ceil(buffer.length / 3) * 4;
}

export function validateRectInBounds(
  rect: PixelRect,
  imageWidth: number,
  imageHeight: number,
): void {
  if (
    !Number.isInteger(rect.x) ||
    !Number.isInteger(rect.y) ||
    !Number.isInteger(rect.width) ||
    !Number.isInteger(rect.height)
  ) {
    throw new Error("Crop rectangle must use integer pixel coordinates.");
  }
  if (rect.x < 0 || rect.y < 0 || rect.width < 1 || rect.height < 1) {
    throw new Error("Crop rectangle must have non-negative origin and positive size.");
  }
  if (rect.x + rect.width > imageWidth || rect.y + rect.height > imageHeight) {
    throw new Error(
      `Crop rectangle (${rect.x},${rect.y},${rect.width}x${rect.height}) exceeds image bounds (${imageWidth}x${imageHeight}).`,
    );
  }
}

async function encodePng(fitted: () => Sharp): Promise<Candidate> {
  const png = await fitted().png({ compressionLevel: PNG_LEVEL, palette: false }).toBuffer({ resolveWithObject: true });
  return candidate("image/png", png.data, png.info.width, png.info.height);
}

async function encodeJpeg(fitted: () => Sharp, quality: number): Promise<Candidate> {
  const jpg = await fitted()
    .flatten({ background: "#F6F5F1" })
    .jpeg({ ...JPEG_OPTIONS, quality })
    .toBuffer({ resolveWithObject: true });
  return candidate("image/jpeg", jpg.data, jpg.info.width, jpg.info.height);
}

/**
 * Mean absolute difference between sampled neighbouring pixels, 0-255. Flat art
 * (solid fills, one colour family) scores near zero; photos and page screenshots
 * score well above it. Used to decide whether a PNG encode could pay off.
 */
export function flatnessScore(data: Buffer, width: number, height: number, channels: number): number {
  const pixels = width * height;
  const step = Math.max(1, Math.floor(pixels / 40_000));
  let previous = data[0] ?? 0;
  let total = 0;
  let count = 0;
  for (let pixel = step; pixel < pixels; pixel += step) {
    const value = data[pixel * channels] ?? 0;
    total += Math.abs(value - previous);
    previous = value;
    count += 1;
  }
  return count === 0 ? 0 : total / count;
}

/** Smallest candidate that fits the budget, with PNG kept when it is not much larger. */
function pick(png: Candidate | null, jpeg: Candidate, maxBase64Bytes: number): Candidate | null {
  const jpegFits = jpeg.base64Bytes <= maxBase64Bytes;
  const pngFits = png !== null && png.base64Bytes <= maxBase64Bytes;
  if (png && pngFits && (!jpegFits || png.base64Bytes <= jpeg.base64Bytes * PNG_PREFERENCE_RATIO)) return png;
  if (jpegFits) return jpeg;
  if (png && pngFits) return png;
  return null;
}

/**
 * Encodes rendered pixels (crop, contact sheet or context view) to the largest
 * readable image that fits `maxBase64Bytes`. JPEG is encoded once per size; PNG is
 * only tried for pixels that score as nearly flat, where it can still win.
 */
export async function encodeRenderedPixels(
  raw: Buffer,
  width: number,
  height: number,
  channels: Channels,
  id: string,
  maxBase64Bytes: number,
  maxLongSide: number = MAX_DETAIL_LONG_SIDE,
): Promise<RenderedImageAsset | null> {
  const checkPng = flatnessScore(raw, width, height, channels) < PNG_FLATNESS_LIMIT;
  return encodeRawWithinBudget(
    () => sharp(raw, { raw: { width, height, channels } }),
    width,
    height,
    id,
    maxBase64Bytes,
    maxLongSide,
    checkPng,
  );
}

/**
 * Shared budget loop. `pipeline` returns a fresh sharp instance each call;
 * `checkPng` asks for a PNG encode that is otherwise skipped.
 */
async function encodeRawWithinBudget(
  pipeline: () => Sharp,
  width: number,
  height: number,
  id: string,
  maxBase64Bytes: number,
  maxLongSide: number,
  checkPng = false,
): Promise<RenderedImageAsset | null> {
  const longSide = Math.max(width, height);
  const initialMax = Math.min(longSide, maxLongSide);

  for (const scale of SCALE_STEPS) {
    const targetLong = Math.round(initialMax * scale);
    if (scale < 1 && targetLong < MIN_READABLE_LONG_SIDE && longSide >= MIN_READABLE_LONG_SIDE) {
      break;
    }
    const fitted = () =>
      pipeline().resize({
        width: targetLong,
        height: targetLong,
        fit: "inside",
        withoutEnlargement: true,
      });

    const quality = (width * height * scale * scale) >= LARGE_PIXELS ? JPEG_QUALITY_LARGE : JPEG_QUALITY_SMALL;
    const [png, jpeg] = await Promise.all([
      checkPng ? encodePng(fitted) : Promise.resolve(null),
      encodeJpeg(fitted, quality),
    ]);

    const chosen = pick(png, jpeg, maxBase64Bytes);
    if (chosen) return { id, ...chosen };
  }

  return null;
}

export async function renderCropDetail(options: {
  id: string;
  filePath: string;
  rect?: PixelRect | undefined;
  maxLongSide?: number | undefined;
  maxBase64Bytes?: number | undefined;
}): Promise<RenderedImageAsset | null> {
  const maxLongSide = options.maxLongSide ?? MAX_DETAIL_LONG_SIDE;
  const maxBase64Bytes = options.maxBase64Bytes ?? MAX_CALL_BASE64_BYTES;

  const render = async (): Promise<RenderedImageAsset | null> => {
    // Apply EXIF orientation first so pixel coordinates always align with visual pixels
    const oriented = sharp(options.filePath).autoOrient();
    if (options.rect) {
      const info = await oriented.metadata();
      validateRectInBounds(options.rect, info.autoOrient.width, info.autoOrient.height);
      oriented.extract({
        left: options.rect.x,
        top: options.rect.y,
        width: options.rect.width,
        height: options.rect.height,
      });
    }
    // One decode of the source, cropped and fitted; the budget loop then encodes
    // from raw pixels instead of re-decoding (or re-encoding) the fitted image.
    const fitted = await oriented
      .resize({
        width: maxLongSide,
        height: maxLongSide,
        fit: "inside",
        withoutEnlargement: true,
      })
      .raw()
      .toBuffer({ resolveWithObject: true });

    return encodeRenderedPixels(
      fitted.data,
      fitted.info.width,
      fitted.info.height,
      fitted.info.channels,
      options.id,
      maxBase64Bytes,
      maxLongSide,
    );
  };

  return cachedRender(
    renderKey([
      "crop",
      options.filePath,
      options.rect ?? null,
      maxLongSide,
      maxBase64Bytes,
    ]),
    render,
    [options.filePath],
  );
}
