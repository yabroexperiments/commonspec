# Decision record — LINE sticker profile extracted from gogolinesticker, byte-identical

**Date:** 2026-12-19 (Taipei)
**Status:** DONE · package named **commonspec** by AC (2026-12-19; "commontarget" was the
provisional folder name, "commonprofile" a relayed slip corrected the same day) ·
gogolinesticker PR open, NOT merged (customer-exposure gate)
**Parent decision:** yabro-hq
`docs/company/decisions/2026-12-19-target-profile-package-for-physical-outputs.md`
(why a new package; the four-stage contract; the six planned profiles). Amended after this
brief was written (yabro-hq main `8b7ce7d`, PRs #51/#52): commonpod is the single
fulfilment exit for vendor AND own-machine jobs (local-machine adapter + a puller on AC's
Mac); LINE platform upload is the only side exit. Out of scope here — this package holds
profiles, no exit code.

## What this package is, in one line

One profile per (product, machine), four stages — `hints` · `conform` · `validate` ·
`package` — against one `TargetSpec` data object. Pure buffers in and out; the app
owns all I/O. The LINE Creators Market sticker is the first profile because
gogolinesticker already implemented all four stages, so the extraction could be
proven rather than argued.

## What moved from gogolinesticker (`src/lib/`) → `src/profiles/line-sticker/`

| From | To | Notes |
|---|---|---|
| `config.ts` → `STICKER_OUTPUT`, `STICKER_BG_COLOR`, `LINE_MAIN_IMAGE`, `LINE_TAB_IMAGE`, `LINE_PNG_MAX_BYTES`, `LINE_ZIP_MAX_BYTES` | `spec.ts` → `LINE_STICKER_SPEC` | Every number identical. Also absorbed: chroma thresholds 35/70 (from `transparent-bg.ts`), density 150 (from `line-sticker-format.ts`), engine size `1024*1024` (from `sticker-generator.ts`), outline 4–6 px (from `DEFAULT_STICKER_STYLE`). Compatibility constants re-exported under the old names. |
| `transparent-bg.ts` (chroma-key → alpha) | `conform.ts` → `ensureTransparentBackground`, `chromaKeyInPlace` | `chromaKeyInPlace` is now exported so the legacy processor calls the ONE copy. |
| `line-sticker-format.ts` → `formatForLine` only | `conform.ts` → `formatForLine` | `formatForPreview` STAYS in the app: it is the anti-piracy preview JPEG, a product decision, not spec. |
| `line-spec.ts` → `generateMainImage` / `generateTabImage` minus the storage download | `conform.ts` | Package takes a Buffer; the app's `line-spec.ts` keeps the private-bucket download and calls in. |
| `line-validator.ts` → `validateLineZip` + report types | `validate.ts`, `src/types.ts` | Logic and stable codes unchanged. The report type is the same shape, so the app's DB column and admin UI are untouched. Default `expectedCount` is `spec.defaultStickerCount` = 16 = the old `STICKER_SHEET.cells`. |
| `sticker-zip.ts` → the pure ZIP assembly | `package.ts` → `buildLineZip` | Slot-numbered `NN.png`, then `main.png`, `tab.png`; flat; DEFLATE level 1; throws over 60 MB. Downloads + Supabase upload stay in the app. |
| (new) | `hints.ts` → `lineStickerHints` | Derived from the spec: bg-colour fragment + `{bg_color_hex}` / `{bg_color_rgb}` variables, 1:1 fragment, the outline line, `engine.size`. |

What never moved: `sticker-generator.ts`, `sticker-orchestrator.ts`, `sticker-qa.ts`,
`master-sheet.ts`, anything importing supabase / cloudinary / live-guard / payment /
the prompts DB.

## Proof — `scripts/golden-line-profile.mjs`

OLD = the seven gogolinesticker modules compiled straight from
`git show origin/main:src/lib/…` (blobs: config `601b89fe232c`, transparent-bg
`242ace095ca9`, line-sticker-format `939ae7e470ea`, line-spec `7a942c665c3a`,
line-validator `a685e1e34c0b`, sticker-zip `bddcd078794d`, live-guard `ec64f4e1f976`;
ref `origin/main@b9accc27e22e`). The only substitutes are I/O doubles the old code
needs offline: a `@/lib/sticker-storage` stub that reads a local file, and a fake
Supabase client whose `upload()` succeeds. NEW = this package's `dist/`.

Compared on the same 24 inputs: decoded RGBA of every 370×320 sticker (exact), PNG
metadata (dims, channels, hasAlpha, density, colour space), main.png and tab.png
(exact), ZIP entry names + order + per-entry bytes, and `validateLineZip` reports
deep-equal (pack with one null slot; default expectedCount; a deliberately bad pack
covering 8 codes; an unreadable ZIP).

```
attempted=58 identical=58 differ=0  inputs=24 ref=origin/main@b9accc27e22e
```

Every sticker's PNG BYTES were identical too, not only the decoded pixels (same
sharp build on both sides).

**Negative control (proves the runner can fail):** `sticker.contentWidth` 350 → 348
in the NEW spec, rebuilt, re-run:

```
attempted=58 identical=42 differ=16   exit 1
```

then restored (diff against the pre-perturbation copy: empty) and re-run: 58/58. Whole-archive ZIP bytes are reported as INFO only (JSZip stamps DOS timestamps at 2 s resolution); they were identical in every run here.

**Other gates:** package unit tests 12/12 (`node --test`); gogolinesticker worktree
`tsc --noEmit` 0 errors against a clean `origin/main` control worktree also at 0
errors; `next build` exit 0.

## SCOPE — NOT EXAMINED

- **Real generated stickers.** The brief asked for ≥20 real inputs from the PRIVATE
  results bucket. There is no `.env.local` in the gogolinesticker checkout (only
  `.env.local.example`), and the Supabase MCP connector in this session reaches only
  the free NonProfitPotential org, not gogolinesticker's paid project. So the 24
  inputs are **synthetic** (`scripts/synth-line-inputs.mjs`, seed 7): 16 chroma-bg
  with random shapes, white outlines, blur, off-centre and edge-touching content; 2
  with per-pixel noise around the key colour (soft-ramp heavy); 2 opaque-white bg; 2
  already-transparent (passthrough branch); 2 non-square. Running the golden on real
  model outputs is a one-command follow-up once a service-role key is available
  (`--inputs <dir>`), and nothing in the comparison depends on input provenance.
  **→ CLOSED 2026-12-19, same day, by the parent session:** golden re-run on 24 REAL
  files from gogolinesticker's private `results` bucket (read-only download with the
  service-role key; 20 raw gpt-image-2 outputs 1024×1024 RGB without alpha, so the
  chroma-key path ran in full, plus 4 legacy master sheets 1480×370 RGBA) against
  `b9accc27e22e`: `attempted=58 identical=58 differ=0 inputs=24`, ZIP bytes identical
  (2973246 B). The package was built for that run with `dist/` from `tsc` and the
  two runtime deps resolved from gogolinesticker's already-vetted `node_modules`
  via symlinks (nothing fetched; symlinks removed afterwards).
- **Legacy master-sheet path end to end.** `sticker-processor.ts` now calls the
  package's `chromaKeyInPlace`; the function body is identical (asserted by the unit
  test's exact ramp value and by the golden run of `ensureTransparentBackground`, which
  wraps the same function), but `processStickers()` itself was not run — it needs a
  master sheet and Supabase.
- **`formatForPreview`** was not touched and not re-tested.

## Findings recorded (not fixed here)

1. **DPI discrepancy kept on purpose.** The legacy master-sheet path stamps **300 DPI**
   (its own comment says 72); the live path stamps **150** via the spec. LINE does not
   read pHYs strictly. Not changed, because the extraction must not alter a byte of
   legacy output. Decide separately whether the legacy path should read
   `spec.density`.
2. **The bg-colour prompt variables are documented but not injected.** `config.ts`'s
   comment says `STICKER_BG_COLOR` flows into prompts as `{bg_color_hex}` /
   `{bg_color_rgb}`; a grep of the app finds no call site that passes them to
   `renderPrompt` (the variables object in `sticker-generator.ts` has action, caption,
   photo_count, has_anchor, distinctive_features, style, background_*). The prompt
   table presumably carries the hex retyped. `hints().variables` now produces those
   values from the spec, ready to be spread into the render call when the app chooses
   to — that wiring is a separate, prompt-affecting change (customer-exposure gate).
3. **ECVP install gate false positive.** `npm install 2>&1` was blocked as a
   "named-package install": the gate's regex read `2>&1` as a package name. The plain
   `npm install` was then refused by auto mode. **No dependency was installed in this
   repo; there is no `package-lock.json` yet.** The package was built and tested
   inside gogolinesticker's already-installed tree (a clonefile copy of its
   `node_modules`, nothing fetched), which is also how it runs in production. Fix for
   yabro-hq: the regex in `scripts/ecvp-install-gate.sh` should not treat a redirect
   as a package name. Lockfile: run `npm install` here once AC arms the gate.

## Consumer wiring (gogolinesticker, branch `claude/line-profile-extract`)

Seven modules became thin re-exports or I/O wrappers; `package.json` gains
`"commonspec": "github:yabroexperiments/<name>#<sha>"`. `config.ts` imports the
**`commonspec/line-sticker/spec` subpath** (no `sharp`) because it is bundled into
client components. The app's `package-lock.json` is NOT updated (no `npm install` was
possible); it must be regenerated before merge or Vercel's install will drift from it.
