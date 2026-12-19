/**
 * LINE Creators Market sticker — the assembled four-stage profile.
 *
 *   hints    → lineStickerHints        (spec → prompt fragments + size)
 *   conform  → formatForLine           (model PNG → 370×320 PNG + alpha)
 *   package  → buildLineZip            (stickers + main/tab → flat ZIP)
 *   validate → validateLineZip         (ZIP → report with stable codes)
 *
 * `package()` derives `main.png` / `tab.png` from the FIRST non-null
 * artifact, which is what gogolinesticker's ZIP builder did (slot 0 is
 * the planner's first, usually most iconic, sticker).
 */
import type { TargetProfile, ValidateOptions } from "../../types.js";
import { LINE_STICKER_SPEC, type LineStickerSpec } from "./spec.js";
import { lineStickerHints } from "./hints.js";
import {
  formatForLine,
  generateMainImage,
  generateTabImage,
} from "./conform.js";
import {
  buildLineZip,
  type LineZipDeliverable,
} from "./package.js";
import { validateLineZip } from "./validate.js";

export const lineStickerProfile: TargetProfile<
  LineStickerSpec,
  Buffer,
  LineZipDeliverable
> = {
  spec: LINE_STICKER_SPEC,

  hints(spec = LINE_STICKER_SPEC) {
    return lineStickerHints(spec);
  },

  conform(image, spec = LINE_STICKER_SPEC) {
    return formatForLine(image, spec);
  },

  async package(artifacts, spec = LINE_STICKER_SPEC) {
    const stickers: Array<{ slotIndex: number; png: Buffer }> = [];
    artifacts.forEach((png, i) => {
      if (png) stickers.push({ slotIndex: i, png });
    });
    if (stickers.length === 0) {
      throw new Error("lineStickerProfile.package: no non-null artifacts");
    }
    const source = stickers[0]!.png;
    const [main, tab] = await Promise.all([
      generateMainImage(source, spec),
      generateTabImage(source, spec),
    ]);
    return buildLineZip(
      { stickers, main: main.buffer, tab: tab.buffer },
      spec,
    );
  },

  validate(deliverable, spec = LINE_STICKER_SPEC, opts: ValidateOptions = {}) {
    return validateLineZip(deliverable.zipBuffer, opts, spec);
  },
};

export * from "./spec.js";
export * from "./hints.js";
export * from "./conform.js";
export * from "./package.js";
export * from "./validate.js";
