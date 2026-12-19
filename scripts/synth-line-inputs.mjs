#!/usr/bin/env node
/**
 * Synthesize "model output" PNGs for the LINE golden runner.
 *
 * Used when the real generated stickers (gogolinesticker's PRIVATE
 * results bucket) cannot be read. Produces a deterministic, seeded set
 * covering the cases the conform() pipeline branches on:
 *
 *   chroma   solid #8DABD9 bg + random shapes, white outlines, soft
 *            (blurred) edges, some off-centre / edge-touching, some with
 *            near-bg pale-blue highlights that land in the soft ramp
 *   noisy    chroma bg with per-pixel noise around the key colour
 *   white    opaque white bg (kept by design — exercises the validator)
 *   alpha    already-transparent input (passthrough branch)
 *   nonsq    non-square chroma inputs (trim + fit:inside aspect handling)
 *
 * Usage: node scripts/synth-line-inputs.mjs --out <dir> [--count 24] [--seed 7]
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { LINE_STICKER_SPEC } from "../dist/profiles/line-sticker/spec.js";

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, arr) => {
    if (a.startsWith("--")) acc.push([a.slice(2), arr[i + 1] ?? "true"]);
    return acc;
  }, []),
);
const out = args.out;
if (!out) {
  console.error("usage: synth-line-inputs.mjs --out <dir> [--count N] [--seed S]");
  process.exit(2);
}
const count = Number(args.count ?? 24);
let seed = Number(args.seed ?? 7) >>> 0;

// mulberry32 — small seeded PRNG so the set is reproducible.
function rand() {
  seed = (seed + 0x6d2b79f5) >>> 0;
  let t = seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const ri = (a, b) => a + Math.floor(rand() * (b - a + 1));
const pick = (xs) => xs[ri(0, xs.length - 1)];

const BG = LINE_STICKER_SPEC.bgColor.hex;
const PALETTE = ["#E85D3A", "#F2C14E", "#3AA17E", "#7B4FD6", "#222222", "#FF9FC2", "#5AC8FA", "#AAC8E5", "#C8C8C8", "#FFFFFF"];

function shapesSvg(w, h, { bg, outline = true, n = ri(2, 5), offcentre = false, touchEdge = false }) {
  const parts = [];
  if (bg) parts.push(`<rect width="100%" height="100%" fill="${bg}"/>`);
  const cx0 = offcentre ? w * (0.25 + rand() * 0.2) : w / 2;
  const cy0 = offcentre ? h * (0.3 + rand() * 0.2) : h / 2;
  for (let i = 0; i < n; i++) {
    const fill = pick(PALETTE);
    const sw = outline ? ri(8, 20) : 0;
    const stroke = outline ? ` stroke="white" stroke-width="${sw}"` : "";
    const kind = pick(["circle", "ellipse", "rect", "poly"]);
    const cx = cx0 + ri(-w * 0.15, w * 0.15);
    const cy = cy0 + ri(-h * 0.15, h * 0.15);
    const r = ri(Math.floor(Math.min(w, h) * 0.08), Math.floor(Math.min(w, h) * 0.28));
    if (kind === "circle") parts.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"${stroke}/>`);
    else if (kind === "ellipse") parts.push(`<ellipse cx="${cx}" cy="${cy}" rx="${r}" ry="${Math.floor(r * (0.5 + rand()))}" fill="${fill}"${stroke}/>`);
    else if (kind === "rect") parts.push(`<rect x="${cx - r}" y="${cy - r / 2}" width="${2 * r}" height="${r}" rx="${ri(0, r / 2)}" fill="${fill}"${stroke}/>`);
    else {
      const pts = Array.from({ length: ri(3, 7) }, () => `${cx + ri(-r, r)},${cy + ri(-r, r)}`).join(" ");
      parts.push(`<polygon points="${pts}" fill="${fill}"${stroke}/>`);
    }
  }
  if (touchEdge) {
    // Content bleeding to the canvas edge, like a pet whose ear left the frame.
    parts.push(`<rect x="0" y="${h * 0.4}" width="${w * 0.3}" height="${h * 0.2}" fill="${pick(PALETTE)}"/>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${parts.join("")}</svg>`;
}

async function render(svg, { blur = 0 } = {}) {
  let img = sharp(Buffer.from(svg));
  if (blur > 0) img = img.blur(blur);
  return img.png().toBuffer();
}

async function noisyChroma(w, h) {
  // Per-pixel noise around the key colour (±12 per channel) under the shapes,
  // so many bg pixels land in the soft ramp instead of the hard cut.
  const { r, g, b } = LINE_STICKER_SPEC.bgColor;
  const raw = Buffer.alloc(w * h * 4);
  for (let p = 0; p < w * h; p++) {
    raw[p * 4] = Math.max(0, Math.min(255, r + ri(-12, 12)));
    raw[p * 4 + 1] = Math.max(0, Math.min(255, g + ri(-12, 12)));
    raw[p * 4 + 2] = Math.max(0, Math.min(255, b + ri(-12, 12)));
    raw[p * 4 + 3] = 255;
  }
  const fg = await render(shapesSvg(w, h, { bg: null }));
  return sharp(raw, { raw: { width: w, height: h, channels: 4 } })
    .composite([{ input: fg }])
    .png()
    .toBuffer();
}

mkdirSync(out, { recursive: true });
const plan = [];
for (let i = 0; i < count; i++) {
  const k = i % 12;
  if (k === 9) plan.push("white");
  else if (k === 10) plan.push("alpha");
  else if (k === 11) plan.push("nonsq");
  else if (k === 7) plan.push("noisy");
  else plan.push("chroma");
}

let i = 0;
for (const kind of plan) {
  i++;
  const name = `${String(i).padStart(2, "0")}-${kind}.png`;
  let png;
  if (kind === "chroma") {
    png = await render(
      shapesSvg(1024, 1024, {
        bg: BG,
        offcentre: rand() < 0.4,
        touchEdge: rand() < 0.25,
      }),
      { blur: rand() < 0.5 ? 0.6 + rand() * 2 : 0 },
    );
  } else if (kind === "noisy") {
    png = await noisyChroma(1024, 1024);
  } else if (kind === "white") {
    png = await render(shapesSvg(1024, 1024, { bg: "#FFFFFF" }));
  } else if (kind === "alpha") {
    png = await render(shapesSvg(1024, 1024, { bg: null }), { blur: 1 });
  } else {
    const [w, h] = pick([[1024, 768], [640, 1024], [1536, 1024]]);
    png = await render(shapesSvg(w, h, { bg: BG, offcentre: true }));
  }
  writeFileSync(join(out, name), png);
  console.log("wrote", name, png.length, "bytes");
}
console.log(`synthesized=${plan.length} dir=${out}`);
