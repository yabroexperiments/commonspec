/**
 * LINE sticker — stage 2, conform().
 *
 * Deterministic post-processing that makes the model's pixels LINE-legal.
 * Moved verbatim from gogolinesticker `transparent-bg.ts` (chroma-key),
 * `line-sticker-format.ts` (`formatForLine` only — `formatForPreview` is
 * anti-piracy, not spec, and stays in the app) and `line-spec.ts`
 * (`generateMainImage` / `generateTabImage` minus their storage download:
 * the package takes a Buffer, the app downloads).
 *
 * Pipeline for one sticker (each step contributes a property validate()
 * checks):
 *   0. ensureTransparentBackground — chroma-key the spec's bg colour to
 *      alpha = 0, unless the input already has substantial transparency.
 *   1. trim()                      — strips the empty alpha border so the
 *      resize sees only the actual content.
 *   2. resize fit:inside content   — preserves aspect; content lands at
 *      most contentWidth × contentHeight.
 *   3. composite onto the canvas   — guarantees output dimensions and the
 *      transparent margin; stamps the spec density.
 *
 * Pure functions — no DB, no network, no logging.
 */
import sharp from "sharp";
import { LINE_STICKER_SPEC, type LineStickerSpec } from "./spec.js";

/** Sample alpha at 8 edge points. If half or more are already
 *  transparent (alpha < 200), assume the input already has a
 *  proper alpha channel and skip the chroma-key entirely. */
function alreadyHasTransparency(
  data: Buffer,
  width: number,
  height: number,
): boolean {
  const halfW = Math.floor(width / 2);
  const halfH = Math.floor(height / 2);
  const samples = [
    0,
    width - 1,
    (height - 1) * width,
    (height - 1) * width + (width - 1),
    halfW,
    (height - 1) * width + halfW,
    halfH * width,
    halfH * width + (width - 1),
  ];
  let transparent = 0;
  for (const p of samples) {
    if (data[p * 4 + 3]! < 200) transparent++;
  }
  return transparent >= 4;
}

/** In-place per-pixel chroma-key on a raw RGBA buffer: any pixel within
 *  `spec.chromaKey.full` of `spec.bgColor` becomes fully transparent;
 *  pixels in the soft band get a smooth alpha ramp so the cutout doesn't
 *  show a pixelated edge.
 *
 *  Exported so the ONE implementation serves every caller — including
 *  gogolinesticker's legacy master-sheet processor, which used to carry
 *  its own copy with hand-synced thresholds. */
export function chromaKeyInPlace(
  data: Buffer,
  width: number,
  height: number,
  spec: LineStickerSpec = LINE_STICKER_SPEC,
): void {
  const pixels = width * height;
  const tr = spec.bgColor.r;
  const tg = spec.bgColor.g;
  const tb = spec.bgColor.b;
  const full = spec.chromaKey.full;
  const soft = spec.chromaKey.soft;
  const fullSq = full * full;
  const softSq = soft * soft;
  const rampSpan = soft - full;
  for (let p = 0; p < pixels; p++) {
    const i = p * 4;
    const dr = data[i]! - tr;
    const dg = data[i + 1]! - tg;
    const db = data[i + 2]! - tb;
    const distSq = dr * dr + dg * dg + db * db;

    if (distSq <= fullSq) {
      data[i + 3] = 0;
    } else if (distSq < softSq) {
      const dist = Math.sqrt(distSq);
      const t = (dist - full) / rampSpan;
      const currentAlpha = data[i + 3]!;
      data[i + 3] = Math.round(currentAlpha * t);
    }
  }
}

/** Take a sticker PNG buffer. If it already has substantial
 *  transparency, return as-is. Otherwise chroma-key the spec's
 *  background colour to alpha=0 and re-encode. */
export async function ensureTransparentBackground(
  inputBuf: Buffer,
  spec: LineStickerSpec = LINE_STICKER_SPEC,
): Promise<Buffer> {
  const { data, info } = await sharp(inputBuf)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  if (alreadyHasTransparency(data, info.width, info.height)) {
    return inputBuf;
  }

  chromaKeyInPlace(data, info.width, info.height, spec);

  return sharp(data, {
    raw: { width: info.width, height: info.height, channels: 4 },
  })
    .png()
    .toBuffer();
}

/** A fitted-and-padded PNG with its canvas dimensions. */
export type LineSpecResult = {
  /** PNG buffer encoded with alpha + the spec's DPI metadata. */
  buffer: Buffer;
  width: number;
  height: number;
};

type CanvasSpec = {
  width: number;
  height: number;
  contentWidth: number;
  contentHeight: number;
};

/** The shared trim → fit:inside → centre-on-transparent-canvas step used
 *  by stickers, main.png and tab.png alike. */
async function fitToCanvas(
  transparent: Buffer,
  canvas: CanvasSpec,
  density: number,
): Promise<Buffer> {
  const trimmed = await sharp(transparent)
    .ensureAlpha()
    .trim({ background: { r: 0, g: 0, b: 0, alpha: 0 }, threshold: 1 })
    .png()
    .toBuffer();

  const fitted = await sharp(trimmed)
    .resize({
      width: canvas.contentWidth,
      height: canvas.contentHeight,
      fit: "inside",
      withoutEnlargement: false,
    })
    .png()
    .toBuffer();

  return sharp({
    create: {
      width: canvas.width,
      height: canvas.height,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite([{ input: fitted, gravity: "center" }])
    .withMetadata({ density })
    .png({ compressionLevel: 9 })
    .toBuffer();
}

/** Resize a single generated sticker PNG to LINE submission spec:
 *  370×320 px, 150 DPI, transparent background, ≥10 px transparent
 *  margin on every side. */
export async function formatForLine(
  stickerBuf: Buffer,
  spec: LineStickerSpec = LINE_STICKER_SPEC,
): Promise<Buffer> {
  const transparent = await ensureTransparentBackground(stickerBuf, spec);
  return fitToCanvas(transparent, spec.sticker, spec.density);
}

/** Produce the LINE `main.png` (240×240 transparent thumbnail) from one
 *  source sticker PNG. The source is trimmed + fit:inside the safe-area
 *  content box + centred on the spec canvas. */
export async function generateMainImage(
  source: Buffer,
  spec: LineStickerSpec = LINE_STICKER_SPEC,
): Promise<LineSpecResult> {
  return resizeToLineSpec(source, spec.mainImage, spec);
}

/** Produce the LINE `tab.png` (96×74 transparent icon) from one source
 *  sticker PNG. Same shape as generateMainImage. */
export async function generateTabImage(
  source: Buffer,
  spec: LineStickerSpec = LINE_STICKER_SPEC,
): Promise<LineSpecResult> {
  return resizeToLineSpec(source, spec.tabImage, spec);
}

async function resizeToLineSpec(
  source: Buffer,
  canvas: CanvasSpec,
  spec: LineStickerSpec,
): Promise<LineSpecResult> {
  // Defensive transparent-bg + content-bounding-box trim before resize —
  // same pipeline as formatForLine.
  const transparent = await ensureTransparentBackground(source, spec);
  const buffer = await fitToCanvas(transparent, canvas, spec.density);
  return { buffer, width: canvas.width, height: canvas.height };
}
