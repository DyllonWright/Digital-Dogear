# Handoff: Digital Dogear v0.3.0 — inclusive/out-of-order fix, native calendar block, at-a-glance picker, completion tracking

## Session Metadata
- Created: 2026-07-19 11:18:24
- Project: C:\Users\djwri\Documents\GitHub\Digital-Dogear
- Branch: feature/v0.2.0-media-registry (STILL uncommitted; v0.2.0 work + these new asks all live here)
- Session duration: this entry captures a NEW batch of user requests after v0.2.0 was built; NONE of the v0.3.0 items below are implemented yet.

## Handoff Chain

- **Continues from**: [2026-07-19-010956-v020-media-registry.md](./2026-07-19-010956-v020-media-registry.md) (READ IT FIRST — full v0.2.0 architecture, file map, decisions R1-R9, gotchas)
- **Supersedes**: None

## Current State Summary

v0.2.0 (media-type registry, ranges, MRU, inclusive entry, bullet-less lines) is fully built, 31 tests green, copied into the user's Project Gnosis vault. It is UNCOMMITTED and still versioned 0.1.0. The user has been dogfooding and came back with **one confirmed bug + a set of v0.3.0 feature requests**. NOTHING in the "Requested Work" below is implemented yet — this is a fresh backlog to execute next session. The user asked for this handoff + a resume prompt; they did NOT ask to build now.

## Requested Work (the v0.3.0 backlog — execute next session)

### 1. BUG (confirmed, highest priority): overlapping/out-of-order ranges append garbage

**Repro (verified this session):** existing line `01:07 🔖 [[Dune]] p89`, pointer at p89. User enters explicit range `p89-1000` (inclusive on). Result: `01:07 🔖 [[Dune]] p89, p89-1000` — a duplicate/overlapping token instead of a clean merge.

**Root cause:** `buildRolledLine` in `src/parser.ts` only merges the new span into the last token when STRICTLY contiguous (`isContiguous(lastEnd, newStart)` i.e. `newStart === lastEnd + 1`). An overlapping or same-start range (`newStart <= lastEnd`) fails that test, so it appends a second comma token. Verified via the core bundle: `isContiguous([89],[89]) === false` → append.

**User's mental model:** "it should know to use latest." When a new range overlaps or starts at/before where you already are, MERGE to the union (extend end to the max) rather than appending a duplicate.

**Fix direction:**
- Add a merge helper (in `mediaTypes.ts` next to the position helpers): same major AND `newStart <= lastEnd + 1` AND `newEnd >= lastStart` => overlapping-or-adjacent => merge. Merged range = `{ start: lastStart, end: max(lastEnd, newEnd) }`.
- In `buildRolledLine`, use that instead of the strict `isContiguous`. Only append a NEW comma token on a genuine forward GAP (`newStart > lastEnd + 1`) or a different major.
- Inclusive "stuck at p89" symptom: when inclusive is on and the user wants "through 1000", the merge above resolves the explicit-`p89-1000` case. Also consider: when inclusive, ignore an explicit start <= pointer and span pointer.end→entered-end.
- Tests to add in `test/run.mjs`: overlap merge (`p89` + `p89-1000` -> `p89-1000`); same-start; fully-contained (`p50-100` + `p60-70` -> stays `p50-100`); genuine gap still appends. Do NOT regress cross-major/sequence-break (R6) or the existing auto-roll tests.

### 2. Out-of-order: declare UP FRONT in the menu, not after the fact

- `src/entryModal.ts` should add an **"Adding out of order (intended)"** checkbox BEFORE submit (same pattern as the existing inclusive toggle). Checked => suppress the out-of-order marker (deliberate). Unchecked AND the entry is out of order (gap / backward / non-clean overlap) => apply the marker.
- Currently `isSequenceBreak` is computed after the fact in `main.performInsert` and always stamps the warning. Move the intent into the modal so it is a choice, not a surprise.

### 3. Out-of-order emoji — user wants to pick a better one

Current marker is 🟡 (`warningEmoji` setting, still user-editable). User wants "broken chain / caution / broken arrow". Options to present:
- ⛓️‍💥  broken chain (literally a sequence break; ZWJ — verified ZWJ emoji resolve)
- ⚠️  caution
- ❗ / ‼️  exclamation
- 🔀  shuffle ("out of order")
- ↯  zigzag/broken arrow (plain unicode, renders thin)
Recommend ⛓️‍💥 (semantic) or 🔀 (out-of-order). It just sets the default for `warningEmoji`.

### 4. Native calendar / GitHub-style edit-log block (fence: `digital-dogear` / `dd`)

- Register a **markdown code-block processor** (like the sibling Lookback plugin's `lookback` fence — see `../Obsidian Daily Note Lookback Plugin/`). Aliases: **`digital-dogear`** and **`dd`**.
- Renders the GitHub-style contribution heatmap NATIVELY (not via Dataview), configurable range: `range: month | year | all` (default: past month, "like a calendar").
- Port the logic already prototyped in `docs/dataview-heatmap.md` (structural line match, per-day counts, color buckets) into the plugin, reading the vault via the Obsidian API.
- Hover a day => list ALL dogear entries for that day (series + position), not just a count.

### 5. "At a glance" in the pick-a-series pop-up (SeriesSuggestModal)

- In `src/suggestModal.ts`, each series row shows: the **latest position** inline (`p88`, `S02E01`); a **mini activity indicator** (small squares — green when that series was logged on those days, unfilled otherwise, so you see it's been logged before); **hover a square => that day's entries** for that series.
- Requires `src/dogearIndex.ts` to expose per-series per-day activity, e.g. `getActivity(typeId, name): Map<dateStr, entry[]>`. Today the index only keeps the latest pointer.

### 6. Completion tracking + lifetime view (gamification)

- **Mark a content completed**, tracking **start date** (first dogear for that series) and **end date** (completion). Storage decision (confirm with user): a `completions` map in `data.json` keyed by seriesKey => `{ startDate, endDate }` (recommended — keeps lines clean) vs an in-line ✅ token.
- A **command / modal action** to mark the picked/current series complete.
- A **view** (native or dataview) of a completed content's lifetime: start -> end, duration, type, latest position. "Gamify engaging with content."

### 7. Completed-contents views + per-content commit pattern

- A **view showing ALL completed contents**, filterable by type.
- A view for **ONE completed content's** GitHub-style commit pattern (heatmap scoped to that series) with the same hover features.
- Likely additional modes of the `dd` block, e.g. ` ```dd \n view: completed \n type: book ``` ` or ` ```dd \n series: [[Dune]] ``` `.

## Codebase Understanding

(Full architecture is in the PREVIOUS handoff. Deltas relevant here:)

| File | Why it matters for this backlog |
|------|--------------------------------|
| `src/parser.ts` | `buildRolledLine` (THE BUG — merge overlap/contiguous), `resolveEntrySpec` (inclusive), `isSequenceBreak`. Obsidian-free — fix + test here. |
| `src/mediaTypes.ts` | position helpers (`isContiguous`, `sameMajor`, `lastComponent`); add the overlap/merge helper here. |
| `src/entryModal.ts` | add "out of order (intended)" checkbox; mirrors the existing inclusive toggle. |
| `src/dogearIndex.ts` | add per-series per-day activity accessor (picker + calendar + per-content heatmap). |
| `src/suggestModal.ts` | render latest position + mini activity squares + hover. |
| `main.ts` | register the `dd`/`digital-dogear` code-block processor; "mark complete" command; wire out-of-order intent through performInsert. |
| `docs/dataview-heatmap.md` | the heatmap logic to PORT natively. |
| `../Obsidian Daily Note Lookback Plugin/src/` | reference for `registerMarkdownCodeBlockProcessor`, config parsing (`range:`/`past:`), hover rows, test conventions. Mirror it. |
| `docs/spec-v0.2.0.md` | still does NOT document inclusive-entry or bullet-less; extend if re-specing v0.3.0. |

## Work Completed (this session)

### Tasks Finished
- [x] Diagnosed the `p89, p89-1000` bug to exact root cause (buildRolledLine strict-contiguity append). No fix applied.
- [x] Captured the full v0.3.0 backlog (items 1-7).

### Files Modified
- None (diagnosis + handoff only). v0.2.0 working tree unchanged from the previous handoff. The user hand-edited vault sample notes (added `The Bear S02E02`, `Dune p89, p89-1000`, `Masters p101, p1111`) — test data, leave them.

### Decisions Made
- Overlapping/out-of-order ranges should MERGE to latest, not append (bug item 1). Out-of-order intent belongs in the modal up-front (item 2).

## Pending Work

### Immediate Next Steps
1. **Fix the bug (item 1)** — merge overlapping/contiguous spans in `buildRolledLine` + helper in `mediaTypes.ts`; add tests. Highest-value quick win; unblocks clean dogfooding.
2. **Out-of-order intent checkbox (item 2)** + pick the emoji (item 3 — ASK the user which).
3. **Native `dd`/`digital-dogear` calendar block (item 4)** — port heatmap, range config, hover-lists-entries.
4. **At-a-glance picker (item 5)** — index activity accessor + suggestModal squares/hover.
5. **Completion tracking + lifetime + all/one completed views (items 6-7)** — decide storage (data.json completions map recommended).
6. Reconcile spec, bump version, `/ship`.

### Blockers/Open Questions
- [ ] Ship v0.2.0 first (working, done) THEN v0.3.0 as a second PR — or bundle all into one release? (Recommend: ship 0.2.0 first, then v0.3.0.)
- [ ] Out-of-order emoji choice (item 3) — needs the user to pick.
- [ ] Completion storage: `data.json` completions map vs in-line ✅ token. (Recommend data.json map.)

### Deferred Items (from v0.2.0, still open)
- Custom-type authoring UI -> v0.2.1 (TODOS.md)
- Persist lastLoggedAt across reloads -> v0.2.1 (TODOS.md)
- T8 perf micro-opt (per-scan emoji map)

## Context for Resuming Agent

### Important Context
- **Read the previous handoff first** (`2026-07-19-010956-v020-media-registry.md`), then this one. v0.2.0 code is the foundation; these are additive fixes/features.
- The user writes/wants **E-Prime** everywhere (global CLAUDE.md). Heavy gstack user — route through `/spec` if re-specing v0.3.0, `/plan-eng-review`, `/ship`. Item 1 (the bug) is a straightforward fix — just fix + test, no full spec needed.
- **Test loop**: `npm run build` -> `cp main.js manifest.json styles.css "../Project Gnosis/.obsidian/plugins/digital-dogear/"` -> user reloads plugin in Obsidian. `npm test` for the core.
- User iterates fast and dogfoods in the real vault; keep changes shippable and verified per step.

### Assumptions Made
- v0.3.0 items are additive on the uncommitted v0.2.0 branch (same branch, or ship 0.2.0 first then branch v0.3.0 — user's call).
- Completion tracking likely lives in `data.json` (a `completions` map: seriesKey -> {startDate, endDate}); start date computed from the earliest scanned entry. Confirm with user.

### Potential Gotchas
- The merge fix must NOT break existing auto-roll tests or cross-major/sequence-break (R6). Overlap-merge applies within the same major only.
- The native code-block processor must reuse the STRUCTURAL line match (timestamp + emoji + `[[link]]` + token) so it counts bulletless + custom-emoji lines. Known false-positive: a non-dogear timestamped wikilink line can count (the user's 2026-07-16 note tripped it).
- Registering `dd` as a fence alias — ensure no collision with another plugin's processor.

## Environment State
- Tools: Node/npm, esbuild (build + test harness), tsc. gstack skills (spec/plan-eng-review/ship/session-handoff), codex CLI (present+authed).
- Vault "Project Gnosis" has Dataview installed. Plugin installed at its `.obsidian/plugins/digital-dogear/` (v0.2.0 build). No running processes. No secrets.

## Related Resources
- Previous handoff: `.claude/handoffs/2026-07-19-010956-v020-media-registry.md`
- `docs/spec-v0.2.0.md`, `TODOS.md`, `docs/dataview-heatmap.md`, `docs/demo.html`
- Sibling reference: `../Obsidian Daily Note Lookback Plugin/` (code-block processor + hover rows + config parsing)
- gstack artifacts: `~/.gstack/projects/Digital-Dogear/`

---

**Security Reminder**: No secrets in this handoff.
