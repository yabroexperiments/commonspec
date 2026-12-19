/**
 * LINE sticker — stage 4, package().
 *
 * The pure ZIP assembly from gogolinesticker `sticker-zip.ts`: flat
 * archive, `01.png` … `NN.png` numbered by SLOT (so a missing `07.png`
 * still means "slot 7 failed"), then `main.png`, then `tab.png`, DEFLATE
 * level 1. The Supabase upload half of that module stays in the app.
 */
import JSZip from "jszip";
import { LINE_STICKER_SPEC, type LineStickerSpec } from "./spec.js";

export type LineZipInput = {
  /** Conformed 370×320 sticker PNGs with the slot they came from. */
  stickers: ReadonlyArray<{ slotIndex: number; png: Buffer }>;
  main: Buffer;
  tab: Buffer;
};

export type LineZipDeliverable = {
  zipBuffer: Buffer;
  /** Names inside the archive, in archive order. */
  zipFilenames: string[];
};

/** LINE's required sticker filename for a 0-based slot: "01.png". */
export function lineStickerFilename(slotIndex: number): string {
  return `${String(slotIndex + 1).padStart(2, "0")}.png`;
}

export async function buildLineZip(
  input: LineZipInput,
  spec: LineStickerSpec = LINE_STICKER_SPEC,
): Promise<LineZipDeliverable> {
  if (input.stickers.length === 0) {
    throw new Error("buildLineZip: no stickers to package");
  }
  const zip = new JSZip();
  const zipFilenames: string[] = [];
  for (const s of input.stickers) {
    const name = lineStickerFilename(s.slotIndex);
    zip.file(name, s.png);
    zipFilenames.push(name);
  }
  zip.file("main.png", input.main);
  zipFilenames.push("main.png");
  zip.file("tab.png", input.tab);
  zipFilenames.push("tab.png");
  const zipBuffer = await zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 1 },
  });
  if (zipBuffer.length > spec.zipMaxBytes) {
    // Shouldn't ever happen at a typical 1-5 MB pack size, but guard so
    // a ZIP LINE will reject is never handed on silently.
    throw new Error(
      `ZIP exceeds LINE max size: ${zipBuffer.length} > ${spec.zipMaxBytes}`,
    );
  }
  return { zipBuffer, zipFilenames };
}
