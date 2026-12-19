# commontarget

Target profiles for physical and platform outputs. One profile per
(product, machine), four stages each:

```
hints(spec)      → prompt fragments + engine params   (the only link to generation)
conform(image)   → machine-ready artifact              (deterministic)
package(items)   → the hand-off form (ZIP, print file, stitch file)
validate(zip)    → report with stable codes            (pure)
```

Pure buffers in, pure buffers out. No storage, DB, network or logging — the
consuming app owns all I/O.

## Profiles

| id | Artifact | Deliverable | Status |
|---|---|---|---|
| `line-sticker` | 370×320 PNG + alpha | flat ZIP (`01.png`…, `main.png`, `tab.png`) | extracted from gogolinesticker, byte-identical |

## Install

```
npm install github:yabroexperiments/commontarget#<sha>
```

Runtime dependencies: `sharp`, `jszip`.

Subpath exports: `commontarget/line-sticker/spec` (the spec object and the
compatibility constants only — no `sharp`, safe to import from browser
bundles) and `commontarget/types` (the contract types).

## Usage (LINE sticker)

```ts
import { lineStickerProfile } from "commontarget";

const h = lineStickerProfile.hints();            // { promptFragments, variables, engine: { size } }
const png = await lineStickerProfile.conform(modelOutputPng);
const zip = await lineStickerProfile.package([png, null, png2]);   // nulls keep slot numbering
const report = await lineStickerProfile.validate(zip, undefined, { expectedCount: 3 });
```

The stage functions are also exported standalone (`formatForLine`,
`generateMainImage`, `generateTabImage`, `buildLineZip`, `validateLineZip`,
`chromaKeyInPlace`, `ensureTransparentBackground`) together with the spec object
`LINE_STICKER_SPEC` and the compatibility constants gogolinesticker used to export
(`STICKER_OUTPUT`, `STICKER_BG_COLOR`, `LINE_MAIN_IMAGE`, `LINE_TAB_IMAGE`,
`LINE_PNG_MAX_BYTES`, `LINE_ZIP_MAX_BYTES`).

## Develop

```
npm install
npm test                 # tsc + node --test
npm run golden:line -- --inputs <dir-of-pngs> --app <gogolinesticker checkout>
```

The golden runner compiles the pre-extraction gogolinesticker modules straight
from `git show origin/main:src/lib/...` and compares them with this package on
the same inputs: decoded RGBA pixels, main/tab PNGs, PNG metadata, ZIP entry
order and validation reports. It exits non-zero on any difference.
