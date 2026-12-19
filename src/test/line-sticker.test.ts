/**
 * LINE sticker profile — unit tests on synthetic inputs.
 *
 * These prove the PROPERTIES of each stage (dimensions, alpha, density,
 * stable codes, ZIP order) and that hints derive from the spec. Byte-
 * identity against the gogolinesticker implementation this was extracted
 * from is proven separately by `scripts/golden-line-profile.mjs`.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import JSZip from "jszip";
import {
  LINE_STICKER_SPEC,
  lineStickerProfile,
  lineStickerHints,
  formatForLine,
  generateMainImage,
  generateTabImage,
  buildLineZip,
  validateLineZip,
  chromaKeyInPlace,
  ensureTransparentBackground,
  type LineStickerSpec,
} from "../index.js";

const spec = LINE_STICKER_SPEC;

/** A 1024×1024 "model output": solid chroma-key bg with a soft-edged
 *  coloured disc, like a generated sticker before conform(). */
async function syntheticModelOutput(
  fill = { r: 220, g: 90, b: 60 },
  size = 1024,
): Promise<Buffer> {
  const r = Math.floor(size * 0.3);
  const cx = size / 2;
  const cy = size / 2;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">
    <rect width="100%" height="100%" fill="${spec.bgColor.hex}"/>
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="rgb(${fill.r},${fill.g},${fill.b})" stroke="white" stroke-width="12"/>
  </svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

async function corners(png: Buffer): Promise<number[]> {
  const { data, info } = await sharp(png)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const w = info.width;
  const h = info.height;
  const idx = [0, (w - 1) * 4, (h - 1) * w * 4, ((h - 1) * w + (w - 1)) * 4];
  return idx.map((i) => data[i + 3]!);
}

test("hints derive every number from the spec", () => {
  const h = lineStickerHints();
  assert.equal(h.engine.size, spec.generation.engineSize);
  assert.equal(h.variables["bg_color_hex"], spec.bgColor.hex);
  assert.equal(h.variables["bg_color_rgb"], spec.bgColor.rgb);
  assert.ok(h.promptFragments.some((f) => f.includes(spec.bgColor.hex)));
  assert.ok(
    h.promptFragments.some((f) =>
      f.includes(
        `${spec.generation.outlineMinPx}-${spec.generation.outlineMaxPx}px`,
      ),
    ),
  );
  // The values the app documents for its prompt table today.
  assert.equal(h.variables["bg_color_hex"], "#8DABD9");
  assert.equal(h.variables["bg_color_rgb"], "rgb(141, 171, 217)");
  assert.equal(h.engine.size, "1024*1024");

  // A perturbed spec changes the hints — proves derivation, not retyping.
  const perturbed: LineStickerSpec = {
    ...spec,
    bgColor: { ...spec.bgColor, hex: "#00FF00" },
  };
  assert.ok(
    lineStickerHints(perturbed).promptFragments.some((f) =>
      f.includes("#00FF00"),
    ),
  );
});

test("chromaKeyInPlace: bg → alpha 0, far colours untouched, soft band ramps", () => {
  // Three pixels: exact bg, white, and a colour ~50 away from bg.
  const data = Buffer.from([
    spec.bgColor.r, spec.bgColor.g, spec.bgColor.b, 255,
    255, 255, 255, 255,
    spec.bgColor.r + 50, spec.bgColor.g, spec.bgColor.b, 255,
  ]);
  chromaKeyInPlace(data, 3, 1);
  assert.equal(data[3], 0);
  assert.equal(data[7], 255);
  const a = data[11]!;
  assert.ok(a > 0 && a < 255, `soft-band alpha ramped, got ${a}`);
  // distance 50 → t = (50-35)/35 → alpha ≈ round(255 * 0.4286) = 109
  assert.equal(a, 109);
});

test("ensureTransparentBackground is a passthrough for already-transparent input", async () => {
  const transparent = await sharp({
    create: {
      width: 64,
      height: 64,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .png()
    .toBuffer();
  const out = await ensureTransparentBackground(transparent);
  assert.ok(out.equals(transparent), "same buffer bytes returned");
});

test("conform: 370×320, alpha, 150 DPI, transparent corners, content inside margin", async () => {
  const input = await syntheticModelOutput();
  const out = await formatForLine(input);
  const meta = await sharp(out).metadata();
  assert.equal(meta.width, spec.sticker.width);
  assert.equal(meta.height, spec.sticker.height);
  assert.equal(meta.hasAlpha, true);
  assert.equal(meta.density, spec.density);
  assert.deepEqual(await corners(out), [0, 0, 0, 0]);

  // Content must not touch the margin: every pixel in the outer 10 px
  // ring is fully transparent.
  const { data, info } = await sharp(out)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const m = spec.sticker.margin;
  let ringAlpha = 0;
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      const inRing = x < m || y < m || x >= info.width - m || y >= info.height - m;
      if (inRing) ringAlpha += data[(y * info.width + x) * 4 + 3]!;
    }
  }
  assert.equal(ringAlpha, 0);
});

test("conform: opaque-white background input still yields transparent corners? (documented behaviour: it does NOT key white)", async () => {
  // White is ~146 away from the bg colour, so a white background is
  // KEPT by design — the validator must then report it. This pins the
  // behaviour rather than asserting a wish.
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512">
    <rect width="100%" height="100%" fill="#FFFFFF"/>
    <circle cx="256" cy="256" r="120" fill="#333"/></svg>`;
  const input = await sharp(Buffer.from(svg)).png().toBuffer();
  const out = await formatForLine(input);
  const c = await corners(out);
  // Trim strips nothing (white is opaque), fit scales the whole square
  // into 300×300, so the corners of the 370×320 canvas stay transparent
  // but the content box is an opaque white square.
  assert.deepEqual(c, [0, 0, 0, 0]);
  const { data, info } = await sharp(out).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const centreTop = ((spec.sticker.margin + 1) * info.width + Math.floor(info.width / 2)) * 4 + 3;
  assert.equal(data[centreTop], 255, "white bg survives conform (kept by design)");
});

test("main.png / tab.png: exact spec dimensions, alpha, density", async () => {
  const input = await syntheticModelOutput();
  const sticker = await formatForLine(input);
  const main = await generateMainImage(sticker);
  const tab = await generateTabImage(sticker);
  assert.equal(main.width, spec.mainImage.width);
  assert.equal(main.height, spec.mainImage.height);
  assert.equal(tab.width, spec.tabImage.width);
  assert.equal(tab.height, spec.tabImage.height);
  for (const r of [main, tab]) {
    const meta = await sharp(r.buffer).metadata();
    assert.equal(meta.width, r.width);
    assert.equal(meta.height, r.height);
    assert.equal(meta.hasAlpha, true);
    assert.equal(meta.density, spec.density);
    assert.deepEqual(await corners(r.buffer), [0, 0, 0, 0]);
  }
});

test("package: flat ZIP, slot-numbered names, main/tab last, nulls skipped", async () => {
  const input = await syntheticModelOutput();
  const sticker = await formatForLine(input);
  const artifacts: (Buffer | null)[] = [sticker, null, sticker];
  const z = await lineStickerProfile.package(artifacts);
  assert.deepEqual(z.zipFilenames, ["01.png", "03.png", "main.png", "tab.png"]);
  const zip = await JSZip.loadAsync(z.zipBuffer);
  const names: string[] = [];
  zip.forEach((p, e) => {
    if (!e.dir) names.push(p);
  });
  assert.deepEqual(names.sort(), [...z.zipFilenames].sort());
  assert.ok(names.every((n) => !n.includes("/")), "flat archive");
  const back = Buffer.from(await zip.file("01.png")!.async("nodebuffer"));
  assert.ok(back.equals(sticker), "sticker bytes pass through untouched");
});

test("validate: a full conformed pack passes with zero issues", async () => {
  const input = await syntheticModelOutput();
  const sticker = await formatForLine(input);
  const artifacts = Array.from({ length: 8 }, () => sticker);
  const z = await lineStickerProfile.package(artifacts);
  const report = await lineStickerProfile.validate(z, undefined, { expectedCount: 8 });
  assert.equal(report.status, "pass");
  assert.deepEqual(report.issues, []);
  assert.equal(report.zip_entry_count, 10);
  assert.equal(report.expected_sticker_count, 8);
  assert.deepEqual(report.checks, {
    file_existence: "pass",
    file_format: "pass",
    dimensions: "pass",
    file_size: "pass",
    transparency: "pass",
    zip_structure: "pass",
  });
});

test("validate: default expectedCount is the spec default (16)", async () => {
  const z = new JSZip();
  const buf = await z.generateAsync({ type: "nodebuffer" });
  const report = await validateLineZip(buf);
  assert.equal(report.expected_sticker_count, spec.defaultStickerCount);
  assert.equal(report.status, "fail");
  const missing = report.issues.filter((i) => i.code === "MISSING_REQUIRED_FILE");
  assert.equal(missing.length, spec.defaultStickerCount + 2);
});

test("validate: stable codes fire — missing main, odd dims, no alpha, residue, nested, extra file", async () => {
  const input = await syntheticModelOutput();
  const sticker = await formatForLine(input);
  const odd = await sharp({
    create: { width: 101, height: 100, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  }).png().toBuffer();
  const noAlpha = await sharp({
    create: { width: 100, height: 100, channels: 3, background: { r: 255, g: 255, b: 255 } },
  }).png().toBuffer();
  const residue = await sharp({
    create: { width: 100, height: 100, channels: 4, background: { r: 255, g: 0, b: 0, alpha: 1 } },
  }).png().toBuffer();

  const zip = new JSZip();
  zip.file("01.png", sticker);
  zip.file("02.png", odd);
  zip.file("03.png", noAlpha);
  zip.file("04.png", residue);
  zip.file("tab.png", (await generateTabImage(sticker)).buffer);
  zip.file("extra.txt", "x");
  zip.file("nested/05.png", sticker);
  const buf = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
  const report = await validateLineZip(buf, { expectedCount: 4 });

  const codesFor = (file: string) =>
    report.issues.filter((i) => i.file === file).map((i) => i.code).sort();
  assert.deepEqual(codesFor("main.png"), ["MISSING_REQUIRED_FILE"]);
  assert.deepEqual(codesFor("02.png"), ["ODD_DIMENSION"]);
  assert.deepEqual(codesFor("03.png"), ["MISSING_ALPHA"]);
  assert.deepEqual(codesFor("04.png"), ["BACKGROUND_NOT_TRANSPARENT"]);
  assert.deepEqual(codesFor("extra.txt"), ["INVALID_FILENAME"]);
  assert.deepEqual(codesFor("nested/05.png"), ["INVALID_ZIP_STRUCTURE"]);
  assert.equal(report.status, "fail");
  assert.equal(report.checks.zip_structure, "fail");
  assert.equal(report.checks.file_existence, "fail");
});

test("validate: a sticker over the max dimension and a wrong-size main fail", async () => {
  const big = await sharp({
    create: { width: 372, height: 320, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  }).png().toBuffer();
  const wrongMain = await sharp({
    create: { width: 240, height: 238, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  }).png().toBuffer();
  const okTab = await sharp({
    create: { width: 96, height: 74, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  }).png().toBuffer();
  const z = await buildLineZip({
    stickers: [{ slotIndex: 0, png: big }],
    main: wrongMain,
    tab: okTab,
  });
  const report = await validateLineZip(z.zipBuffer, { expectedCount: 1 });
  const codes = report.issues.map((i) => `${i.file}:${i.code}`).sort();
  assert.deepEqual(codes, ["01.png:INVALID_DIMENSION", "main.png:INVALID_DIMENSION"]);
  assert.equal(report.checks.dimensions, "fail");
});

test("package refuses an empty pack and a ZIP over the cap", async () => {
  await assert.rejects(() => lineStickerProfile.package([null, null]));
  const tiny: LineStickerSpec = { ...spec, zipMaxBytes: 10 };
  const png = await sharp({
    create: { width: 2, height: 2, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  }).png().toBuffer();
  await assert.rejects(
    () => buildLineZip({ stickers: [{ slotIndex: 0, png }], main: png, tab: png }, tiny),
    /exceeds LINE max size/,
  );
});
