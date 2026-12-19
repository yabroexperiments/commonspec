/**
 * LINE sticker — stage 3, validate().
 *
 * LINE Creators Market ZIP validator, moved verbatim from gogolinesticker
 * `line-validator.ts`. Takes a ZIP buffer and runs the synchronous checks
 * from the QA checklist (steps 1-5 + 11). Returns a structured report with
 * STABLE codes the app persists on the application row and renders in its
 * admin dashboard.
 *
 * What this DOES cover:
 *   - File existence: N stickers + main.png + tab.png present, no
 *     duplicates, no missing files
 *   - File format: PNG signature, RGB-A color mode, alpha channel
 *   - Dimensions: stickers ≤370×320, main = 240×240, tab = 96×74,
 *     all even
 *   - File size: each PNG ≤1 MB, ZIP ≤60 MB
 *   - Transparency: 4 corner pixels of each PNG have alpha < 32
 *   - ZIP structure: flat (no nested folders)
 *
 * What this DOES NOT cover (content QA — stays in the app):
 *   - Composition (subject clipped, watermark, blur)
 *   - Safety (NSFW, violence, hate)
 *   - Copyright (logos, anime, IP)
 *   - Text (length, profanity, readability)
 *
 * Pure function — no DB, no network. Safe to call from anywhere.
 */
import sharp from "sharp";
import JSZip from "jszip";
import type {
  ValidateOptions,
  ValidationIssue,
  ValidationReport,
  ValidationStatus,
} from "../../types.js";
import { LINE_STICKER_SPEC, type LineStickerSpec } from "./spec.js";

/** Codes considered blocking. Anything else is a warning. */
const BLOCKING_CODES = new Set<string>([
  "MISSING_REQUIRED_FILE",
  "INVALID_FORMAT",
  "MISSING_ALPHA",
  "INVALID_DIMENSION",
  "ODD_DIMENSION",
  "FILE_TOO_LARGE",
  "ZIP_TOO_LARGE",
  "INVALID_ZIP_STRUCTURE",
  "BACKGROUND_NOT_TRANSPARENT",
  "INVALID_FILENAME",
  "INVALID_COLOR_MODE",
]);

/** Sticker filenames LINE expects: 01.png..N.png where N is the
 *  pack size (8 / 16 / 24). */
function expectedStickerFilenames(count: number): string[] {
  return Array.from({ length: count }, (_, i) =>
    `${String(i + 1).padStart(2, "0")}.png`,
  );
}

/** The full set of required filenames for a valid submission. */
function expectedAllFilenames(count: number): string[] {
  return [...expectedStickerFilenames(count), "main.png", "tab.png"];
}

/** Sample alpha at the 4 corners of a raw RGBA buffer. Returns
 *  true when ALL 4 corners have alpha < 32 — i.e. the image has a
 *  proper transparent background per LINE's spec. */
function hasTransparentCorners(
  rawRgba: Buffer,
  width: number,
  height: number,
): boolean {
  const idx = [
    0,
    (width - 1) * 4,
    (height - 1) * width * 4,
    ((height - 1) * width + (width - 1)) * 4,
  ];
  for (const i of idx) {
    const alpha = rawRgba[i + 3];
    if (typeof alpha !== "number" || alpha >= 32) return false;
  }
  return true;
}

type EntryCheckOpts = {
  /** Expected exact dimensions, or null = use max-dimension semantics. */
  expectExact?: { width: number; height: number };
  /** Max-dimension semantics (≤ both axes). Stickers use this. */
  maxDimension?: { width: number; height: number };
};

/** Check format / dimensions / transparency for one PNG entry.
 *  Appends issues to the issues array. */
async function checkPngEntry(
  filename: string,
  buf: Buffer,
  opts: EntryCheckOpts,
  issues: ValidationIssue[],
  pngMaxBytes: number,
): Promise<void> {
  // PNG signature: 89 50 4E 47 0D 0A 1A 0A
  const sig = buf.subarray(0, 8);
  const isPng =
    sig[0] === 0x89 &&
    sig[1] === 0x50 &&
    sig[2] === 0x4e &&
    sig[3] === 0x47;
  if (!isPng) {
    issues.push({
      code: "INVALID_FORMAT",
      severity: "fail",
      file: filename,
      detail: "File does not have a PNG signature",
    });
    return;
  }

  if (buf.length > pngMaxBytes) {
    issues.push({
      code: "FILE_TOO_LARGE",
      severity: "fail",
      file: filename,
      detail: `${buf.length} bytes (limit ${pngMaxBytes})`,
    });
  }

  let meta: sharp.Metadata;
  try {
    meta = await sharp(buf).metadata();
  } catch (err) {
    issues.push({
      code: "INVALID_FORMAT",
      severity: "fail",
      file: filename,
      detail: `Cannot read PNG metadata: ${err instanceof Error ? err.message : String(err)}`,
    });
    return;
  }

  const width = meta.width ?? 0;
  const height = meta.height ?? 0;

  // Color mode — sharp's `space` is "srgb" for RGB(-A) PNGs.
  // CMYK / grayscale / monochrome → fail.
  if (meta.space && meta.space !== "srgb" && meta.space !== "rgb16") {
    issues.push({
      code: "INVALID_COLOR_MODE",
      severity: "fail",
      file: filename,
      detail: `color space "${meta.space}" — LINE requires RGB`,
    });
  }

  // Alpha channel presence.
  if (!meta.hasAlpha) {
    issues.push({
      code: "MISSING_ALPHA",
      severity: "fail",
      file: filename,
      detail: "PNG has no alpha channel",
    });
  }

  // Dimensions.
  if (opts.expectExact) {
    if (width !== opts.expectExact.width || height !== opts.expectExact.height) {
      issues.push({
        code: "INVALID_DIMENSION",
        severity: "fail",
        file: filename,
        detail: `${width}×${height} (expected exactly ${opts.expectExact.width}×${opts.expectExact.height})`,
      });
    }
  } else if (opts.maxDimension) {
    if (width > opts.maxDimension.width || height > opts.maxDimension.height) {
      issues.push({
        code: "INVALID_DIMENSION",
        severity: "fail",
        file: filename,
        detail: `${width}×${height} (max ${opts.maxDimension.width}×${opts.maxDimension.height})`,
      });
    }
  }

  // Even-dimension rule applies everywhere.
  if (width % 2 !== 0 || height % 2 !== 0) {
    issues.push({
      code: "ODD_DIMENSION",
      severity: "fail",
      file: filename,
      detail: `${width}×${height} — LINE requires even dimensions`,
    });
  }

  // Transparent-corner check: only when alpha is present.
  if (meta.hasAlpha && width > 0 && height > 0) {
    try {
      const raw = await sharp(buf).ensureAlpha().raw().toBuffer();
      if (!hasTransparentCorners(raw, width, height)) {
        issues.push({
          code: "BACKGROUND_NOT_TRANSPARENT",
          severity: "fail",
          file: filename,
          detail:
            "One or more corner pixels are not transparent — background residue detected",
        });
      }
    } catch (err) {
      // Don't fail the whole check on a raw-decode error; surface
      // as a warning so the admin can investigate.
      issues.push({
        code: "INVALID_FORMAT",
        severity: "warn",
        file: filename,
        detail: `Corner-transparency check failed: ${err instanceof Error ? err.message : String(err)}`,
      });
    }
  }
}

/** Validate a ZIP buffer against LINE Creators Market spec.
 *
 * @param zipBuffer  raw ZIP bytes
 * @param opts.expectedCount  pack size to validate against (8 / 16 / 24).
 *                            Defaults to `spec.defaultStickerCount` (16).
 * @param spec  the LINE spec; defaults to the canonical one.
 */
export async function validateLineZip(
  zipBuffer: Buffer,
  opts: ValidateOptions = {},
  spec: LineStickerSpec = LINE_STICKER_SPEC,
): Promise<ValidationReport> {
  const expectedCount = opts.expectedCount ?? spec.defaultStickerCount;
  const issues: ValidationIssue[] = [];
  const entriesInZip: string[] = [];
  const stickerFilenames = expectedStickerFilenames(expectedCount);
  const required = expectedAllFilenames(expectedCount);

  // Step 4 (ZIP-size) + Step 11 (structure) come first since they
  // can short-circuit reading entries.
  if (zipBuffer.length > spec.zipMaxBytes) {
    issues.push({
      code: "ZIP_TOO_LARGE",
      severity: "fail",
      detail: `${zipBuffer.length} bytes (limit ${spec.zipMaxBytes})`,
    });
  }

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(zipBuffer);
  } catch (err) {
    issues.push({
      code: "INVALID_ZIP_STRUCTURE",
      severity: "fail",
      detail: `Cannot read ZIP: ${err instanceof Error ? err.message : String(err)}`,
    });
    return finalizeReport(issues, zipBuffer, entriesInZip, expectedCount);
  }

  const allEntries: { name: string; entry: JSZip.JSZipObject }[] = [];
  zip.forEach((relPath, entry) => {
    if (!entry.dir) {
      allEntries.push({ name: relPath, entry });
      entriesInZip.push(relPath);
    }
  });
  entriesInZip.sort();

  // Step 11: structure. Any entry with a "/" in its path means a
  // nested folder, which LINE rejects.
  for (const { name } of allEntries) {
    if (name.includes("/")) {
      issues.push({
        code: "INVALID_ZIP_STRUCTURE",
        severity: "fail",
        file: name,
        detail: "Entry is inside a nested folder; LINE expects flat structure",
      });
    }
  }

  // Filename validation: every entry should be in the required set;
  // anything else is INVALID_FILENAME (warn — extra files are
  // tolerated by LINE in some cases, but flag them).
  const requiredSet = new Set(required);
  const entryNameSet = new Set(entriesInZip);
  for (const name of entriesInZip) {
    if (!requiredSet.has(name) && !name.includes("/")) {
      issues.push({
        code: "INVALID_FILENAME",
        severity: "warn",
        file: name,
        detail: "Not in the LINE-spec required filename set",
      });
    }
  }

  // Step 1: missing required files.
  for (const reqName of required) {
    if (!entryNameSet.has(reqName)) {
      issues.push({
        code: "MISSING_REQUIRED_FILE",
        severity: "fail",
        file: reqName,
        detail: "Required by LINE submission — absent from ZIP",
      });
    }
  }

  // Steps 2-5 per entry. Run in parallel — each entry is independent.
  await Promise.all(
    allEntries.map(async ({ name, entry }) => {
      const buf = Buffer.from(await entry.async("nodebuffer"));
      if (name === "main.png") {
        await checkPngEntry(
          name,
          buf,
          { expectExact: spec.mainImage },
          issues,
          spec.pngMaxBytes,
        );
      } else if (name === "tab.png") {
        await checkPngEntry(
          name,
          buf,
          { expectExact: spec.tabImage },
          issues,
          spec.pngMaxBytes,
        );
      } else if (stickerFilenames.includes(name)) {
        await checkPngEntry(
          name,
          buf,
          {
            maxDimension: {
              width: spec.sticker.width,
              height: spec.sticker.height,
            },
          },
          issues,
          spec.pngMaxBytes,
        );
      }
      // Files NOT in any expected set already got an INVALID_FILENAME
      // warning above; we skip per-entry checks for them.
    }),
  );

  return finalizeReport(issues, zipBuffer, entriesInZip, expectedCount);
}

function finalizeReport(
  issues: ValidationIssue[],
  zipBuffer: Buffer,
  entriesInZip: string[],
  expectedCount: number,
): ValidationReport {
  // Compute per-category status. A category is "fail" if it has any
  // blocking issue, "warn" if it has only non-blocking issues,
  // "pass" otherwise.
  function statusFor(codes: string[]): ValidationStatus {
    let worst: ValidationStatus = "pass";
    for (const issue of issues) {
      if (!codes.includes(issue.code)) continue;
      if (issue.severity === "fail" && BLOCKING_CODES.has(issue.code)) {
        return "fail";
      }
      if (worst === "pass") worst = "warn";
    }
    return worst;
  }

  const checks = {
    file_existence: statusFor(["MISSING_REQUIRED_FILE", "INVALID_FILENAME"]),
    file_format: statusFor([
      "INVALID_FORMAT",
      "INVALID_COLOR_MODE",
      "MISSING_ALPHA",
    ]),
    dimensions: statusFor(["INVALID_DIMENSION", "ODD_DIMENSION"]),
    file_size: statusFor(["FILE_TOO_LARGE", "ZIP_TOO_LARGE"]),
    transparency: statusFor(["BACKGROUND_NOT_TRANSPARENT"]),
    zip_structure: statusFor(["INVALID_ZIP_STRUCTURE"]),
  };

  // Overall status: fail if any blocker present, warn if any warning,
  // else pass.
  let overall: ValidationStatus = "pass";
  for (const issue of issues) {
    if (issue.severity === "fail" && BLOCKING_CODES.has(issue.code)) {
      overall = "fail";
      break;
    }
    if (overall === "pass") overall = "warn";
  }

  return {
    status: overall,
    zip_size_bytes: zipBuffer.length,
    zip_entry_count: entriesInZip.length,
    expected_sticker_count: expectedCount,
    entries: entriesInZip,
    issues,
    checks,
    validated_at: new Date().toISOString(),
  };
}
