import sharp from "sharp";
import type { PixelRect, RenderedImageAsset } from "../catalog/contract.js";

export const MAX_DETAIL_LONG_SIDE = 1600;
export const MAX_CALL_BASE64_BYTES = 2 * 1024 * 1024;
export const MIN_READABLE_LONG_SIDE = 320;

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

export async function encodeWithinBudget(
  sourcePng: Buffer,
  id: string,
  maxBase64Bytes: number,
  maxLongSide: number = MAX_DETAIL_LONG_SIDE,
): Promise<RenderedImageAsset | null> {
  const baseMeta = await sharp(sourcePng).metadata();
  const origW = baseMeta.width;
  const origH = baseMeta.height;
  if (!origW || !origH) {
    throw new Error(`Unable to read decoded image dimensions for ${id}`);
  }

  const longSide = Math.max(origW, origH);
  const initialMax = Math.min(longSide, maxLongSide);
  const scaleSteps = [1, 0.85, 0.7, 0.55];

  for (const scale of scaleSteps) {
    const targetLong = Math.round(initialMax * scale);
    if (scale < 1 && targetLong < MIN_READABLE_LONG_SIDE && longSide >= MIN_READABLE_LONG_SIDE) {
      break;
    }

    const resizedPipeline = sharp(sourcePng).resize({
      width: targetLong,
      height: targetLong,
      fit: "inside",
      withoutEnlargement: true,
    });

    // Try lossless PNG first (strips metadata by default)
    const pngRes = await resizedPipeline
      .clone()
      .png({ compressionLevel: 9, palette: false })
      .toBuffer({ resolveWithObject: true });
    const pngB64 = base64ByteLength(pngRes.data);
    if (pngB64 <= maxBase64Bytes) {
      return {
        id,
        mimeType: "image/png",
        data: pngRes.data,
        width: pngRes.info.width,
        height: pngRes.info.height,
        base64Bytes: pngB64,
      };
    }

    // Fallback to high-clarity JPEG on flat background if PNG exceeds byte budget
    for (const quality of [86, 76]) {
      const jpgRes = await resizedPipeline
        .clone()
        .flatten({ background: "#F6F5F1" })
        .jpeg({ quality, mozjpeg: true })
        .toBuffer({ resolveWithObject: true });
      const jpgB64 = base64ByteLength(jpgRes.data);
      if (jpgB64 <= maxBase64Bytes) {
        return {
          id,
          mimeType: "image/jpeg",
          data: jpgRes.data,
          width: jpgRes.info.width,
          height: jpgRes.info.height,
          base64Bytes: jpgB64,
        };
      }
    }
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
  const workingBuffer = await oriented.resize({ width: maxLongSide, height: maxLongSide, fit: "inside", withoutEnlargement: true }).png().toBuffer();
  return encodeWithinBudget(workingBuffer, options.id, maxBase64Bytes, maxLongSide);
}
