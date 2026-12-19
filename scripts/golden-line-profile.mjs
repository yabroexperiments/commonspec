#!/usr/bin/env node
/**
 * Golden-file proof: the LINE profile in this package produces the SAME
 * bytes as the gogolinesticker modules it was extracted from.
 *
 * OLD = gogolinesticker `src/lib/{config,transparent-bg,line-sticker-format,
 *       line-spec,line-validator,sticker-zip,live-guard}.ts` taken straight
 *       from `git show <ref>:…` (default origin/main) and compiled with tsc
 *       into a scratch dir — never a hand-edited copy. The only substitutes
 *       are I/O doubles the old code needs to run offline: a
 *       `@/lib/sticker-storage` stub whose `downloadByStoredUrl(url)` reads
 *       a local file, and a fake Supabase client whose `upload()` succeeds
 *       without a network.
 * NEW = this package's built `dist/`.
 *
 * Same inputs through both, then compare:
 *   - each conformed sticker: decoded RGBA pixels (exact) + PNG metadata
 *     (width, height, channels, hasAlpha, density, space)
 *   - main.png / tab.png: same, exact
 *   - the ZIP: entry names + order + per-entry bytes
 *   - validateLineZip reports: deep-equal (validated_at excluded, issues
 *     sorted — the old validator pushes issues in Promise.all completion
 *     order, which is not deterministic)
 *   - a deliberately BAD pack through both validators, so agreement is
 *     proven on failures and codes, not only on an empty issue list
 *
 * Prints per-item PASS/FAIL and a final
 *   attempted=N identical=A differ=B
 * line; exits non-zero on any difference.
 *
 * Usage:
 *   node scripts/golden-line-profile.mjs --inputs <dir-of-pngs> --app <gogolinesticker checkout>
 *        [--ref origin/main] [--work <scratch dir>] [--node-modules <dir>] [--expected-count N]
 *
 * `--node-modules` is where OLD resolves sharp / jszip / @supabase/supabase-js
 * from (default `<app>/node_modules`). NEW resolves them from wherever this
 * script's package sits.
 */
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import sharp from "sharp";
import JSZip from "jszip";

const here = dirname(fileURLToPath(import.meta.url));
const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, arr) => {
    if (a.startsWith("--")) acc.push([a.slice(2), arr[i + 1] ?? "true"]);
    return acc;
  }, []),
);
if (!args.inputs || !args.app) {
  console.error(
    "usage: golden-line-profile.mjs --inputs <dir> --app <gogolinesticker checkout> [--ref origin/main] [--work <dir>] [--node-modules <dir>] [--expected-count N]",
  );
  process.exit(2);
}
const INPUTS = resolve(args.inputs);
const APP = resolve(args.app);
const REF = args.ref ?? "origin/main";
const WORK = resolve(args.work ?? join(tmpdir(), `golden-line-${process.pid}`));
const NODE_MODULES = resolve(args["node-modules"] ?? join(APP, "node_modules"));

// ---------------------------------------------------------------------
// 1. Materialise OLD from git and compile it.
// ---------------------------------------------------------------------
const OLD = join(WORK, "old");
rmSync(OLD, { recursive: true, force: true });
mkdirSync(join(OLD, "lib"), { recursive: true });

const OLD_FILES = [
  "config.ts",
  "transparent-bg.ts",
  "line-sticker-format.ts",
  "line-spec.ts",
  "line-validator.ts",
  "sticker-zip.ts",
  "live-guard.ts",
];
const oldShas = {};
for (const f of OLD_FILES) {
  const src = execFileSync("git", ["-C", APP, "show", `${REF}:src/lib/${f}`], {
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
  });
  writeFileSync(join(OLD, "lib", f), src);
  oldShas[f] = execFileSync("git", ["-C", APP, "rev-parse", `${REF}:src/lib/${f}`], {
    encoding: "utf8",
  }).trim();
}
const refSha = execFileSync("git", ["-C", APP, "rev-parse", REF], { encoding: "utf8" }).trim();

// I/O double: the old line-spec.ts / sticker-zip.ts download by stored URL.
// Here a "URL" is a local file path.
writeFileSync(
  join(OLD, "lib", "sticker-storage.ts"),
  `import { readFileSync } from "node:fs";
import type { SupabaseClient } from "@supabase/supabase-js";
export async function downloadByStoredUrl(storedUrl: string, _sb?: SupabaseClient): Promise<Buffer> {
  return readFileSync(storedUrl);
}
`,
);
writeFileSync(
  join(OLD, "tsconfig.json"),
  JSON.stringify(
    {
      compilerOptions: {
        target: "ES2020",
        module: "CommonJS",
        moduleResolution: "node",
        esModuleInterop: true,
        strict: true,
        skipLibCheck: true,
        outDir: "dist",
        rootDir: ".",
        baseUrl: ".",
        paths: { "@/lib/*": ["lib/*"] },
        types: ["node"],
      },
      include: ["lib/**/*"],
    },
    null,
    2,
  ),
);
// Runtime resolution for the compiled OLD code: a private node_modules of
// symlinks into the app's installed tree, plus `@/lib` → compiled lib.
const onm = join(OLD, "node_modules");
mkdirSync(join(onm, "@supabase"), { recursive: true });
mkdirSync(join(onm, "@"), { recursive: true });
for (const [link, target] of [
  ["sharp", join(NODE_MODULES, "sharp")],
  ["jszip", join(NODE_MODULES, "jszip")],
  ["@types", join(NODE_MODULES, "@types")],
  ["@supabase/supabase-js", join(NODE_MODULES, "@supabase", "supabase-js")],
  ["@/lib", join(OLD, "dist", "lib")],
]) {
  if (!existsSync(target) && link !== "@/lib") {
    console.error(`FATAL: ${target} missing — pass --node-modules <dir> with sharp, jszip, @supabase/supabase-js, @types`);
    process.exit(2);
  }
  symlinkSync(target, join(onm, link), "dir");
}
const tscBin = join(NODE_MODULES, ".bin", "tsc");
try {
  execFileSync(tscBin, ["-p", join(OLD, "tsconfig.json")], { stdio: "pipe", encoding: "utf8" });
} catch (e) {
  console.error("FATAL: OLD compile failed:\n" + (e.stdout || "") + (e.stderr || ""));
  process.exit(2);
}
const requireOld = createRequire(join(OLD, "dist", "lib", "x.js"));
const oldFormat = requireOld("./line-sticker-format.js");
const oldLineSpec = requireOld("./line-spec.js");
const oldValidator = requireOld("./line-validator.js");
const oldZip = requireOld("./sticker-zip.js");

// ---------------------------------------------------------------------
// 2. Load NEW (this package's dist).
// ---------------------------------------------------------------------
const pkg = await import(pathToFileURL(join(here, "..", "dist", "index.js")).href);

// ---------------------------------------------------------------------
// 3. Comparison helpers.
// ---------------------------------------------------------------------
let attempted = 0;
let identical = 0;
let differ = 0;
const failures = [];
function report(label, ok, detail = "") {
  attempted++;
  if (ok) identical++;
  else {
    differ++;
    failures.push(`${label}${detail ? " — " + detail : ""}`);
  }
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? "  " + detail : ""}`);
}

async function decode(png) {
  const meta = await sharp(png).metadata();
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return {
    meta: {
      width: meta.width,
      height: meta.height,
      channels: meta.channels,
      hasAlpha: meta.hasAlpha,
      density: meta.density,
      space: meta.space,
    },
    pixels: data,
    info,
  };
}
async function comparePng(label, a, b) {
  const A = await decode(a);
  const B = await decode(b);
  const metaOk = JSON.stringify(A.meta) === JSON.stringify(B.meta);
  const pixOk = A.pixels.equals(B.pixels);
  let detail = `${A.meta.width}x${A.meta.height} alpha=${A.meta.hasAlpha} dpi=${A.meta.density}`;
  if (!metaOk) detail += ` META old=${JSON.stringify(A.meta)} new=${JSON.stringify(B.meta)}`;
  if (!pixOk) {
    let first = -1;
    let n = 0;
    const len = Math.min(A.pixels.length, B.pixels.length);
    for (let i = 0; i < len; i++) {
      if (A.pixels[i] !== B.pixels[i]) {
        n++;
        if (first < 0) first = i;
      }
    }
    detail += ` PIXELS differ bytes=${n} first@${first} len old=${A.pixels.length} new=${B.pixels.length}`;
  }
  detail += a.equals(b) ? " bytes=identical" : " bytes=differ(encoder)";
  report(label, metaOk && pixOk, detail);
}
function normalizeReport(r) {
  const { validated_at: _drop, ...rest } = r;
  rest.issues = [...rest.issues].sort((x, y) =>
    `${x.file ?? ""}|${x.code}|${x.detail}`.localeCompare(`${y.file ?? ""}|${y.code}|${y.detail}`),
  );
  return rest;
}
async function zipEntries(buf) {
  const z = await JSZip.loadAsync(buf);
  const out = [];
  const names = [];
  z.forEach((p, e) => {
    if (!e.dir) names.push(p);
  });
  for (const n of names) out.push({ name: n, bytes: Buffer.from(await z.file(n).async("nodebuffer")) });
  return out;
}

// ---------------------------------------------------------------------
// 4. Run both pipelines.
// ---------------------------------------------------------------------
const inputFiles = readdirSync(INPUTS)
  .filter((f) => /\.png$/i.test(f))
  .sort();
if (inputFiles.length === 0) {
  console.error(`FATAL: no .png inputs in ${INPUTS}`);
  process.exit(2);
}
const expectedCount = Number(args["expected-count"] ?? inputFiles.length);

console.log(`golden-line-profile  ref=${REF}@${refSha.slice(0, 12)}  inputs=${inputFiles.length}  work=${WORK}`);
for (const f of OLD_FILES) console.log(`  old ${f} blob=${oldShas[f].slice(0, 12)}`);

const stickerDir = join(WORK, "old-stickers");
rmSync(stickerDir, { recursive: true, force: true });
mkdirSync(stickerDir, { recursive: true });

const oldStickers = [];
const newStickers = [];
for (const f of inputFiles) {
  const input = readFileSync(join(INPUTS, f));
  const o = await oldFormat.formatForLine(input);
  const n = await pkg.formatForLine(input);
  await comparePng(`sticker ${f}`, o, n);
  const p = join(stickerDir, f);
  writeFileSync(p, o);
  oldStickers.push({ path: p, buf: o });
  newStickers.push(n);
}

// main / tab from the first sticker (what the app's ZIP builder does).
const oldMain = await oldLineSpec.generateMainImage(oldStickers[0].path);
const oldTab = await oldLineSpec.generateTabImage(oldStickers[0].path);
const newMain = await pkg.generateMainImage(newStickers[0]);
const newTab = await pkg.generateTabImage(newStickers[0]);
await comparePng("main.png", oldMain.buffer, newMain.buffer);
await comparePng("tab.png", oldTab.buffer, newTab.buffer);
report(
  "main/tab reported dims",
  oldMain.width === newMain.width &&
    oldMain.height === newMain.height &&
    oldTab.width === newTab.width &&
    oldTab.height === newTab.height,
  `${oldMain.width}x${oldMain.height} ${oldTab.width}x${oldTab.height}`,
);

// ZIP: old buildAndUploadZip with a fake Supabase client (no network).
const fakeSb = {
  storage: {
    from: () => ({
      upload: async () => ({ error: null }),
      getPublicUrl: (p, o) => ({ data: { publicUrl: `fake://${p}?download=${o?.download ?? ""}` } }),
    }),
  },
};
// Leave one slot null to exercise slot-preserving numbering in both.
const slotUrls = oldStickers.map((s) => s.path);
const nullSlot = slotUrls.length > 2 ? 1 : -1;
if (nullSlot >= 0) slotUrls[nullSlot] = null;
const oldZipRes = await oldZip.buildAndUploadZip({
  stickerUrls: slotUrls,
  prefix: "golden",
  ownerName: "golden",
  dogName: "dog",
  sb: fakeSb,
});
const newArtifacts = newStickers.map((b, i) => (i === nullSlot ? null : b));
const newZipRes = await pkg.lineStickerProfile.package(newArtifacts);

report(
  "zip filename order",
  JSON.stringify(oldZipRes.zipFilenames) === JSON.stringify(newZipRes.zipFilenames),
  `${oldZipRes.zipFilenames.length} entries, null slot=${nullSlot}`,
);
const oe = await zipEntries(oldZipRes.zipBuffer);
const ne = await zipEntries(newZipRes.zipBuffer);
report(
  "zip entry order (central directory)",
  JSON.stringify(oe.map((e) => e.name)) === JSON.stringify(ne.map((e) => e.name)),
  oe.map((e) => e.name).join(","),
);
for (let i = 0; i < Math.max(oe.length, ne.length); i++) {
  const a = oe[i];
  const b = ne[i];
  if (!a || !b) {
    report(`zip entry #${i}`, false, `old=${a?.name} new=${b?.name}`);
    continue;
  }
  if (a.name === "main.png" || a.name === "tab.png") await comparePng(`zip entry ${a.name}`, a.bytes, b.bytes);
  else report(`zip entry ${a.name} bytes`, a.bytes.equals(b.bytes), `${a.bytes.length}B`);
}
// Whole-archive bytes are INFORMATIONAL only: JSZip stamps each entry with
// the wall-clock time at `file()` (DOS time, 2 s resolution), so two runs
// straddling a 2 s boundary differ in header bytes while every entry is
// identical. The counted checks above (names, order, per-entry bytes) are
// what LINE reads.
console.log(
  `INFO  zip buffer bytes ${oldZipRes.zipBuffer.equals(newZipRes.zipBuffer) ? "identical" : "differ (timestamp headers only if entries matched)"}  ${oldZipRes.zipBuffer.length}B vs ${newZipRes.zipBuffer.length}B`,
);

// Validation reports on the built pack (both validators, both ZIPs).
const count = expectedCount;
const ro = normalizeReport(await oldValidator.validateLineZip(oldZipRes.zipBuffer, { expectedCount: count }));
const rn = normalizeReport(await pkg.validateLineZip(newZipRes.zipBuffer, { expectedCount: count }));
report(
  `validate report (pack, expectedCount=${count})`,
  JSON.stringify(ro) === JSON.stringify(rn),
  `status=${ro.status} issues=${ro.issues.length}`,
);
// Default expectedCount path too.
const rod = normalizeReport(await oldValidator.validateLineZip(oldZipRes.zipBuffer));
const rnd = normalizeReport(await pkg.validateLineZip(newZipRes.zipBuffer));
report(
  "validate report (pack, default expectedCount)",
  JSON.stringify(rod) === JSON.stringify(rnd),
  `expected=${rod.expected_sticker_count} status=${rod.status} issues=${rod.issues.length}`,
);

// A deliberately bad pack: both validators must agree on every code.
const bad = new JSZip();
bad.file("01.png", oldStickers[0].buf);
bad.file("02.png", await sharp({ create: { width: 101, height: 100, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).png().toBuffer());
bad.file("03.png", await sharp({ create: { width: 100, height: 100, channels: 3, background: { r: 255, g: 255, b: 255 } } }).png().toBuffer());
bad.file("04.png", await sharp({ create: { width: 100, height: 100, channels: 4, background: { r: 255, g: 0, b: 0, alpha: 1 } } }).png().toBuffer());
bad.file("05.png", await sharp({ create: { width: 372, height: 320, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).png().toBuffer());
bad.file("06.png", Buffer.from("not a png"));
bad.file("main.png", await sharp({ create: { width: 240, height: 238, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).png().toBuffer());
bad.file("extra.txt", "x");
bad.file("nested/07.png", oldStickers[0].buf);
const badBuf = await bad.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
const bo = normalizeReport(await oldValidator.validateLineZip(badBuf, { expectedCount: 7 }));
const bn = normalizeReport(await pkg.validateLineZip(badBuf, { expectedCount: 7 }));
report(
  "validate report (bad pack)",
  JSON.stringify(bo) === JSON.stringify(bn),
  `status=${bo.status} issues=${bo.issues.length} codes=${[...new Set(bo.issues.map((i) => i.code))].sort().join(",")}`,
);
// Unreadable ZIP.
const go = normalizeReport(await oldValidator.validateLineZip(Buffer.from("garbage")));
const gn = normalizeReport(await pkg.validateLineZip(Buffer.from("garbage")));
report("validate report (unreadable zip)", JSON.stringify(go) === JSON.stringify(gn), `status=${go.status}`);

// ---------------------------------------------------------------------
// 5. Verdict.
// ---------------------------------------------------------------------
console.log("");
if (failures.length) {
  console.log("DIFFERENCES:");
  for (const f of failures) console.log("  - " + f);
}
console.log(`attempted=${attempted} identical=${identical} differ=${differ}  inputs=${inputFiles.length} ref=${REF}@${refSha.slice(0, 12)}`);
process.exit(differ === 0 ? 0 : 1);
