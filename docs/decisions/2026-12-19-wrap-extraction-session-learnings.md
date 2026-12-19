# 2026-12-19 — Session learnings: commonspec extraction, merge, guard fixes, follow-ups

Companion to `2026-12-19-line-sticker-profile-extracted.md` (what was built). This file
is what the WORK taught. Each item is the generalisable principle; the incident is the
one-line evidence.

## Decisions made this session (so nobody re-litigates)

- **Package name `commonspec`** — AC's choice, named by meaning (it holds target specs),
  after a provisional `commontarget` and a mis-relayed `commonprofile`. Renamed before
  any consumer pinned it, so no alias exists.
- **Browser-safe subpath `commonspec/line-sticker/spec`** exists because gogolinesticker's
  `config.ts` is bundled into client components; the main entry pulls `sharp`. Any future
  profile that a client bundle may import needs the same split: spec file = data only.
- **Package stays dependency-light on purpose**: `sharp` + `jszip` only. Validation and
  packaging are pure buffers in/out; the app owns every download, upload, DB row and prompt.
- **Golden-file proof is the merge criterion for any extraction** — OLD compiled from
  `git show <pre-extraction-ref>:…`, never a hand-edited copy; I/O doubles only; a negative
  control (perturb one constant → runner must fail → restore). 58/58 identical, 42/58
  under the perturbation, 58/58 after restore.
- **Follow-up corrections ship as a SEPARATE PR after the byte-identical one** (PR 19:
  legacy DPI 300→spec, prompt variables wired). Fixing a known-wrong byte inside the
  extraction PR would have muddied the proof.

## Friction → principle

1. **Two commands' outputs printed back to back read as one listing.** I reported a
   branch as living in the wrong repo because `git -C A branch --list; git -C B branch
   --list` produced an unlabeled stream. Principle: when the same command runs across
   several repos, prefix every output line with the repo name (`for r in …; do git -C $r
   … | sed "s|^|$r: |"; done`). A result you cannot attribute is not a result.
2. **Walking a human through a UI: use the UI's own labels and give the clickable URL,
   never internal vocabulary or an id.** "Application `3168…`" meant nothing to AC and
   cost two angry messages; "the admin fulfillment page you have open → the 下載 ZIP
   button" would have cost none. Internal nouns (application, generation, slot) are for
   code and docs, not for a person clicking.
3. **The install gate scans the whole command string and heredoc bodies.** A commit
   message or decision record that *describes* an install shape trips it. Principle:
   prose that contains install-shaped text goes through a file-editing tool, never a
   shell heredoc; and a gate deny is reported, never routed around (fixed properly in
   yabro-hq PR 53 for the `2>&1` redirect false positive).
4. **A deferred item phrased "needs X" is a probe, not a backlog row.** "Needs a
   service-role key" was carried for a day; one grep showed the artifact it wanted (raw
   engine outputs) is never stored at all. Run the cheapest command that tests the
   premise before forwarding the item.
5. **When a tool refuses access to a secrets store, hand the human an env-driven
   script** (`scripts/golden-fetch-real-inputs.mjs` in gogolinesticker). The refusal is
   the boundary; the script is the handoff. Never parse the store by another route.
6. **The side-session checklist worked because every step named a URL or a one-liner.**
   AC ran the two admin steps himself in minutes. Keep that shape for anything a human
   verifies: one row = one action = one visible pass/fail.
7. **A render-site variable set and its save-time validator are one list in two places.**
   Add tokens to both or get a guaranteed throw (validator permissive, render strict) or a
   dead feature (the opposite). gogolinesticker's `KNOWN_RENDER_VARS` is the validator.

## GLOBAL CANDIDATE

- Items 1, 2, 4, 5 above apply to every project. Item 2 in particular is a rule about
  talking to AC, not about code: **name what he sees, link what he clicks**.
- `cp -Rc` (APFS clonefile) of a sibling checkout's `node_modules` makes a worktree
  buildable in seconds without any install; a bare lockfile `npm ci` in a worktree is
  allowed by the gate and produced a zero-diff lockfile — use it when the clone lacks a dep.
