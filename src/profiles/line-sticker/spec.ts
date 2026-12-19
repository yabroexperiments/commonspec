/**
 * LINE Creators Market sticker spec — DATA, not logic.
 *
 * Every number here was moved verbatim from gogolinesticker
 * `src/lib/config.ts` (STICKER_OUTPUT, STICKER_BG_COLOR, LINE_MAIN_IMAGE,
 * LINE_TAB_IMAGE, LINE_PNG_MAX_BYTES, LINE_ZIP_MAX_BYTES), the chroma-key
 * thresholds from `transparent-bg.ts`, the 150 DPI stamp from
 * `line-sticker-format.ts`, and the engine size from `sticker-generator.ts`.
 * Extraction proven byte-identical by `scripts/golden-line-profile.mjs`.
 *
 * Change a number here and conform(), validate() and hints() all follow —
 * that is the point of the spec being one object.
 */
import type { TargetSpec } from "../../types.js";

export interface LineStickerSpec extends TargetSpec {
  readonly id: "line-sticker";
  /** Per-sticker PNG.
   *  width / height: final PNG dimensions (LINE's documented max is
   *    370×320; we hit that exactly so LINE doesn't have to auto-shrink).
   *  margin: transparent gap on each side of the content area. LINE asks
   *    for even dimensions, and a margin gives the content room without
   *    touching the literal edge of the PNG.
   *  contentWidth / contentHeight: the actual sticker artwork area
   *    inside the margin (= output − 2 × margin). */
  readonly sticker: {
    readonly width: number;
    readonly height: number;
    readonly margin: number;
    readonly contentWidth: number;
    readonly contentHeight: number;
  };
  /** `main.png` — the pack thumbnail shown in LINE store listings.
   *  contentWidth/Height is the ~85% safe area (200 / 240 ≈ 83%). */
  readonly mainImage: {
    readonly width: number;
    readonly height: number;
    readonly contentWidth: number;
    readonly contentHeight: number;
  };
  /** `tab.png` — the tiny icon in the user's LINE sticker keyboard.
   *  80×62 ≈ 83% of 96×74 (both even). */
  readonly tabImage: {
    readonly width: number;
    readonly height: number;
    readonly contentWidth: number;
    readonly contentHeight: number;
  };
  /** Per-PNG file-size cap from LINE's guidelines. */
  readonly pngMaxBytes: number;
  /** ZIP-level cap from LINE's guidelines. */
  readonly zipMaxBytes: number;
  /** pHYs density stamped on every conformed PNG. LINE does not read it
   *  strictly; it is what the live pipeline has always written. */
  readonly density: number;
  /** Default sticker count when a caller does not pass one (the legacy
   *  16-cell pack). Validation uses it as `expectedCount`. */
  readonly defaultStickerCount: number;
  /** The "chroma-key" background colour the prompt asks the model to put
   *  behind every sticker; conform() keys it out to alpha = 0.
   *  Why a known colour instead of asking for transparency: gpt-image-2
   *  inconsistently honours "transparent background" (5–30 % of outputs
   *  come back opaque white), produces a known solid colour reliably, and
   *  keying a known colour is far more robust than flood-filling. */
  readonly bgColor: {
    readonly r: number;
    readonly g: number;
    readonly b: number;
    readonly hex: string;
    readonly rgb: string;
  };
  /** Euclidean-distance thresholds in RGB space against `bgColor`.
   *  distance ≤ full → alpha 0; full < d < soft → alpha ramped; ≥ soft →
   *  untouched. Tuning notes for #8DABD9: white is ~146 away, black ~310,
   *  pale grey #C8C8C8 ~68 (kept, just past soft), pale-blue eye
   *  highlight #AAC8E5 ~36 (ramped — acceptable rim). Re-tune if the bg
   *  colour changes. */
  readonly chromaKey: {
    readonly full: number;
    readonly soft: number;
  };
  /** Generation-side data that `hints()` turns into prompt fragments and
   *  engine params. Kept here so the hint stage never retypes a number. */
  readonly generation: {
    /** Engine output size. Square 1:1 — 370×320 is close to 1:1; the
     *  model output is resized + padded by conform(). */
    readonly engineSize: string;
    /** White "sticker outline" the prompt asks for, in px at engine size. */
    readonly outlineMinPx: number;
    readonly outlineMaxPx: number;
  };
}

export const LINE_STICKER_SPEC = {
  id: "line-sticker",
  label: "LINE Creators Market sticker",
  sticker: {
    width: 370,
    height: 320,
    margin: 10,
    contentWidth: 350, // 370 - 2*10
    contentHeight: 300, // 320 - 2*10
  },
  mainImage: {
    width: 240,
    height: 240,
    contentWidth: 200,
    contentHeight: 200,
  },
  tabImage: {
    width: 96,
    height: 74,
    contentWidth: 80,
    contentHeight: 62,
  },
  pngMaxBytes: 1_000_000, // 1 MB
  zipMaxBytes: 60_000_000, // 60 MB
  density: 150,
  defaultStickerCount: 16,
  bgColor: {
    r: 141,
    g: 171,
    b: 217,
    hex: "#8DABD9",
    rgb: "rgb(141, 171, 217)",
  },
  chromaKey: {
    full: 35,
    soft: 70,
  },
  generation: {
    engineSize: "1024*1024",
    outlineMinPx: 4,
    outlineMaxPx: 6,
  },
} as const satisfies LineStickerSpec;

// ---------------------------------------------------------------------
// Compatibility constants — the names gogolinesticker's `config.ts`
// exported before the extraction, so the app can `export { … } from
// "commontarget"` and every import site compiles unchanged.
// ---------------------------------------------------------------------
export const STICKER_OUTPUT = LINE_STICKER_SPEC.sticker;
export const STICKER_BG_COLOR = LINE_STICKER_SPEC.bgColor;
export const LINE_MAIN_IMAGE = LINE_STICKER_SPEC.mainImage;
export const LINE_TAB_IMAGE = LINE_STICKER_SPEC.tabImage;
export const LINE_PNG_MAX_BYTES = LINE_STICKER_SPEC.pngMaxBytes;
export const LINE_ZIP_MAX_BYTES = LINE_STICKER_SPEC.zipMaxBytes;
