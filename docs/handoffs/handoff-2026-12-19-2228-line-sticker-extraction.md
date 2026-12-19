# Handoff — 2026-12-19 — line-sticker-extraction (commonspec)

> Updated 22:54 Taipei at the session's final wrap: PR 19 merged + deployed, lockfile added.
> Earlier versions of this file are in git history.

Side session of "Image generation specs for embroidery machines" (parent session
`local_a95947b7-8567-4664-8d61-690c0927a799`). Shared-notes hand-over (longer, with the
post-merge verification log):
`~/Library/Application Support/Claude/side-session-notes/local_a95947b7-8567-4664-8d61-690c0927a799/2026-12-19-line-profile-extraction-handover.md`

## 1. Mission
Create the shared "target profile" package (`hints` · `conform` · `validate` · `package`,
architecture: `yabro-hq/docs/company/decisions/2026-12-19-target-profile-package-for-physical-outputs.md`),
extract gogolinesticker's LINE Creators Market spec code into it as the first profile,
prove byte-identity, wire gogolinesticker to it, merge under the customer-exposure gate.
Next profiles (embroidery etc.) are the parent session's concern.

## 2. Current State
- **commonspec** (this repo, PUBLIC): `main` carries `6f16bc4` (the sha gogolinesticker pins),
  `16a1120` (CI guard swap), `a275ac2` (parent session: **golden re-run on 24 REAL bucket
  files, 58/58 identical** — the synthetic-input caveat is CLOSED) and this wrap. 12
  node:test cases pass. **`package-lock.json` added** (`f23068e`): 46 packages, registry-only,
  all with integrity hashes; sharp 0.34.5 · jszip 3.10.2 · typescript 5.9.3 · @types/node
  20.19.43. 12/12 tests pass on that installed tree; repo-guards green.
- **gogolinesticker**: `main` = `69b0b33` carries the extraction (PR 17 merged, production
  verified: deploy READY, client chunks carry `STICKER_BG_COLOR`, no `sharp` in client,
  AC's own `sips` + admin ZIP + validation PASS). **PR 19 MERGED 2026-12-19 (AC: "Merge PR 19") as `6674ba7`, production deployment `dpl_5DMTTPSoQ9pVopzJ5cZhfaNffm1N` READY:**
  legacy DPI 300→`LINE_STICKER_SPEC.density`, `{bg_color_hex}/{bg_color_rgb}` wired,
  `scripts/golden-fetch-real-inputs.mjs` added (raws by default, `--line` for formatted).
  Branch `claude/line-profile-followups` @ `e3f3096` (3 commits: fixes; record correction;
  filter bug fix). tsc 0 errors, `next build` exit 0 at `7fd93f1`; later commits are a
  script + docs only.
- **yabro-hq**: PR 53 merged (`836d7f3`): install-gate redirect false positive fixed,
  dep-vet `isOwnOrgSpec()` accepts `github:yabroexperiments/…`. The sweep into the other
  37 repos was done by a session OUTSIDE this family (`local_089b1f15…`, 36/37 pushed
  22:15–22:18 Taipei); the family's `dep-vet-sweep` session found that and stood down on
  AC's word ("let the other sweep session do it"). famchat was the one repo still pending
  at 22:21 — check `git -C famchat show origin/main:scripts/dep-vet-guard.mjs | grep -c
  isOwnOrgSpec` before assuming it landed.
- No worktrees of this session remain; no branches of this session remain in any repo.

## 3. Completed This Session
- Package: `src/types.ts`, `src/profiles/line-sticker/{spec,hints,conform,validate,package,index}.ts`,
  tests, `scripts/golden-line-profile.mjs`, `scripts/synth-line-inputs.mjs`,
  `docs/decisions/2026-12-19-line-sticker-profile-extracted.md`.
- gogolinesticker PR 17 (merged): six config constants + five lib modules re-export from
  the package; `docs/decisions/2026-12-19-line-profile-extraction.md`; post-merge checklist
  ticked with evidence in the PR comment.
- yabro-hq PR 53 (merged): `docs/company/decisions/2026-12-19-ecvp-gate-redirect-and-own-org-shorthand.md`.
- gogolinesticker PR 19 (open): `docs/decisions/2026-12-19-line-profile-followups.md`.
- gogolinesticker PR 19 (MERGED `6674ba7`, prod deploy `dpl_5DMTTPSoQ9pVopzJ5cZhfaNffm1N`
  READY, hahadoggo.com/LINEsticker 200 after one redirect to `/LINEsticker/sticker`).
- This repo: `docs/decisions/2026-12-19-wrap-extraction-session-learnings.md`,
  `package-lock.json`.

## 4. In-Flight Work
Nothing half-done in code. PR 19 merged and deployed (`6674ba7`); the DPI change reaches
customers only via an admin rebuild of a legacy application, and the prompt-variable wiring
is behaviour-neutral until a template names a token.

## 5. Next Steps (prioritised)
1. (Done — PR 19 merged `6674ba7`, deploy READY.)
2. (Done by the parent session — real-input golden 58/58, commonspec `a275ac2`.) For the
   NEXT spec change, the repeatable form once PR 19 is in:
   `cd gogolinesticker && SUPABASE_SERVICE_ROLE_KEY=… NEXT_PUBLIC_SUPABASE_URL=… node scripts/golden-fetch-real-inputs.mjs 24 /tmp/gls-real`
   then `cd commonspec && node scripts/golden-line-profile.mjs --inputs /tmp/gls-real --app ../gogolinesticker --ref <pre-change sha> --expected-count 24`.
   Delete `/tmp/gls-real` afterwards (customer artifacts).
3. (Done — `package-lock.json` committed `f23068e`.)
4. Parent session: second profile. Pattern to copy: spec = data file (browser-safe),
   conform/package = buffers, golden runner compiled from the pre-extraction ref.
5. Optional: let a template actually use `{bg_color_hex}` — gated prompt change.

## 6. Key Decisions + Rationale
See `docs/decisions/2026-12-19-wrap-extraction-session-learnings.md` §Decisions and the
extraction record. Short form: name by meaning; data-only subpath for client bundles;
byte-identical PR first, corrections second; package owns no I/O.

## 7. Open Questions / Blockers
- None blocking. Auto mode refused this session's read of the RECOVERY worksheet
  (correct); the parent session had the key and closed the real-input run itself.
- **Correction on record:** this session's first drafts (PR 19, this brief) said raw
  engine outputs are never persisted. Wrong — they live at `results/<storageId>.png`,
  written by commongenerator's provider wrapper. Fixed in PR 19's second commit.

## 8. Gotchas & Landmines
- Install gate reads heredoc bodies; install-shaped prose → file tool, not shell.
- `config.ts` is client-bundled: never import the package's main entry there.
- gogolinesticker's shared checkout sits on another session's branch; work in a worktree
  off `origin/main`, `cp -Rc` a sibling `node_modules` or run a bare lockfile install.
- Two unlabeled `branch --list` outputs read as one; prefix per-repo output.
- A grep that finds nothing proves nothing about a store a DEPENDENCY writes to — list the
  bucket. This session published a false "never persisted" on one grep.
- JSZip DOS timestamps make whole-ZIP bytes non-deterministic; compare entries.

## 9. Files Modified (this repo, this wrap)
- `docs/decisions/2026-12-19-wrap-extraction-session-learnings.md` — new
- `docs/handoffs/handoff-2026-12-19-2228-line-sticker-extraction.md` — this brief
- `.claude/commands/{wrap,backtowork,sync,distill}.md` — self-healed from claude-handoff
- `package-lock.json` — new (`f23068e`)

## 10. Env / Config / Dependency changes — NAMES ONLY
- commonspec: no env. Deps `sharp`, `jszip`; dev `typescript`, `@types/node` — now locked
  (`package-lock.json`, lockfileVersion 3). A future dep change = registry row + lock update
  in the same commit, or dep-vet fails CI.
- gogolinesticker: `package.json` + lock gained `commonspec` (git dep, pinned sha). The
  fetch script reads `SUPABASE_SERVICE_ROLE_KEY` and `NEXT_PUBLIC_SUPABASE_URL` from the
  environment only — values live in the RECOVERY worksheet, nowhere in git.

## 11. Commands to Resume
```
cd ~/Documents/ClaudeCodex/commonspec && git pull --ff-only && npm ci && npm test
gh pr view 19 --repo yabroexperiments/gogolinesticker --json state,mergeCommit
cd ~/Documents/ClaudeCodex/gogolinesticker && git fetch --prune && git log --oneline -3 origin/main
```

## 12. Context the Summary Would Lose
- The 300-DPI stamp was almost "fixed" inside the extraction PR; it was held back only to
  keep the golden proof clean. That instinct was right — keep it.
- `lineStickerHints().promptFragments` exist but nothing consumes them yet; the wrapper
  template still hard-codes its own colour sentence. A future prompt edit could replace
  that sentence with the fragment — gated.
- The dep-vet sweep brief told the new session to do famchat and gogolinesticker last and
  to confirm each production deploy; if a deploy fails there, that session stops and
  reports.
- AC's "merge it" and "You merge it" were per-PR approvals; neither carries to PR 19.
