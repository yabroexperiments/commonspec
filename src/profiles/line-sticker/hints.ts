/**
 * LINE sticker — stage 1, hints().
 *
 * Spec → what the image generator should be asked for. LINE hints are
 * deliberately light: a known chroma-key background, a square output, a
 * white sticker outline. Everything is DERIVED from `LINE_STICKER_SPEC`;
 * no number is retyped here.
 *
 * `variables` reproduces the `{bg_color_hex}` / `{bg_color_rgb}` values
 * gogolinesticker's config documents for its prompt table, so an app that
 * renders placeholder templates can spread them in unchanged. The outline
 * fragment is the wording of DEFAULT_STICKER_STYLE's outline line with the
 * px range taken from the spec.
 */
import type { GenerationHints } from "../../types.js";
import { LINE_STICKER_SPEC, type LineStickerSpec } from "./spec.js";

export function lineStickerHints(
  spec: LineStickerSpec = LINE_STICKER_SPEC,
): GenerationHints {
  const { bgColor, generation } = spec;
  return {
    promptFragments: [
      // Chroma-key background — the model gets the exact target colour,
      // not an approximation; conform() keys this colour out.
      `背景必須是單一純色 ${bgColor.hex}（${bgColor.rgb}），填滿整張圖，無漸層、無陰影、無圖案。`,
      // Square 1:1 — 370×320 is close to 1:1; conform() resizes + pads.
      `畫面為正方形 1:1 構圖，主體置中，四周留白。`,
      // DEFAULT_STICKER_STYLE's outline line, px range from the spec.
      `每張貼圖需有「白色描邊貼紙感」（沿著主體與文字外緣 ${generation.outlineMinPx}-${generation.outlineMaxPx}px 的白邊）`,
    ],
    variables: {
      bg_color_hex: bgColor.hex,
      bg_color_rgb: bgColor.rgb,
    },
    engine: {
      size: generation.engineSize,
    },
  };
}
