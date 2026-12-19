# Vetted External Code Registry

The whitelist for THIS project. Every external artifact admitted gets a
row AFTER passing the External Code Vetting Protocol (run via `/vet`).
**In the environment but not listed here = unvetted → vet or remove.**

Verdicts: 🟢 approved · 🟡 approved-with-conditions · 🔴 rejected (do-not-retry record).

| Date | Artifact | Source (canonical) | Pinned version/SHA | Tier | Scanners run | Verdict | Conditions / notes |
|---|---|---|---|---|---|---|---|
| 2026-07-22 | Anthropic `frontend-design` skill v1.1.0 (vendored at `.claude/skills/frontend-design/`) | https://github.com/anthropics/claude-code/tree/main/plugins/frontend-design | repo `ac062f33ab0c` · see `.claude/skills/frontend-design/PROVENANCE.md` | T1 (verified anthropics org) | SkillSpector `--with-llm` + full-file read + quarantine dry-run — **performed once in `yabro-hq`, not re-run here** | GREEN (inherited) | Pure instruction layer, zero code, requests no tools/permissions. Vendored byte-identical rather than marketplace-installed, so upstream cannot auto-update past the pin. **Master row + full evidence: `yabro-hq/docs/vetted-external-code.md`** — this row exists so the skill is not "present but unlisted" here. Updates only via re-vet. |
| 2026-12-19 | `sharp` (runtime dep, image decode/encode/resize) | https://github.com/lovell/sharp | `^0.34.5` (same range gogolinesticker pins; 0.34.5 installed there) | T1 (lovell, 10+ yr maintained, npm-provenance) | None run in THIS repo. **Inherited: in production in gogolinesticker since 2026-05-13 (grandfathered there, no registry row of its own).** | GREEN (inherited) | The LINE profile's conform()/validate() were extracted from gogolinesticker and must stay byte-identical, so the dependency and range are fixed by that app. Bumping = re-vet + re-run `scripts/golden-line-profile.mjs`. |
| 2026-12-19 | `jszip` (runtime dep, ZIP read/write) | https://github.com/Stuk/jszip | `^3.10.1` (same range gogolinesticker pins; 3.10.1 installed there) | T2 (long-lived community lib) | None run in THIS repo. **Inherited: in production in gogolinesticker since 2026-05-13 (grandfathered there).** | GREEN (inherited) | Used for the flat LINE ZIP (DEFLATE level 1) and the validator's entry walk. Same byte-identity condition as `sharp`. |
| 2026-12-19 | `typescript` (devDep, compiler) | https://github.com/microsoft/TypeScript | `^5` (as every sibling package: commonpod, commonpayment) | T1 (Microsoft) | None run here; house-standard toolchain. | GREEN (inherited) | Build-time only; never shipped. |
| 2026-12-19 | `@types/node` (devDep, type declarations) | https://github.com/DefinitelyTyped/DefinitelyTyped | `^20` (as commonpod) | T1 (DefinitelyTyped) | None run here; house-standard toolchain. | GREEN (inherited) | Types only, zero runtime code. |

## Rejected log

(none yet)

## Last upstream sweep

Swept centrally: the monthly sweep reads a snapshot of this file collected by
yabro-hq's `ecvp-portfolio-census` Action; the date stamp lives in
`yabro-hq/docs/security/ecvp-portfolio/CENSUS.md`, not here.
