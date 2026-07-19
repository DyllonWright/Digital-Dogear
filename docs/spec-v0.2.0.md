# Spec — Digital Dogear v0.2.0: media-type registry, position ranges, MRU ordering

Status: draft for review · Author: solo (DyllonWright) · Branch: `master` · Date: 2026-07-18

## Context

Digital Dogear v0.1.0 logs reading/watching progress as one-line markdown "dogears"
in daily notes: `- 21:14 📺 [[The Bear]] S01E06`. It chains consecutive sittings onto
one line by time proximity and warns on sequence breaks. Two behaviors block daily use:

1. **Positions enter one at a time.** You log `p123`, then `p124`, then `p125`. Nobody
   reads pages one at a time. Chaining currently produces a comma list
   (`p120, p121, p122`), not the range a human would write (`p120-122`).
2. **Only two hardcoded kinds.** `SeriesKind = "show" | "book"` is baked into six files.
   Podcasts, comics, audiobooks, courses — anything with an ordered position — can't be
   tracked, and the plugin can't grow without editing type-check branches everywhere.
3. **The picker sorts alphabetically.** `getAllPointers()` sorts by name, so the series
   you touched five seconds ago sits wherever the alphabet puts it, not on top.

This spec generalizes the position model into a **media-type registry** (built-in types
plus user-defined ones), adds **ranges** as a first-class position, auto-collapses
contiguous chained sittings into ranges, and orders the picker by **most-recently-used**.
The v0.1.0 dogears in the vault are throwaway test data — no migration burden.

## Decisions locked (from interrogation)

| # | Decision | Choice |
|---|----------|--------|
| D1 | Range-roll trigger | Existing time window (`gapThresholdMinutes`). Contiguous sittings inside the window collapse into a range. |
| D2 | Registry depth | Built-in set with configurable emoji/label **and** user-defined custom types. Both run the same grammar path. |
| D3 | Starter built-ins | show, book, podcast, comic, manga, audiobook, course, + custom authoring |
| D4 | Existing notes | Throwaway test data. No back-compat rewrite. Scrap fixtures as needed. |
| D5 | Verification | Node test suite (Obsidian-free core) + a generated **visual demo** sample note/HTML |
| D6 | Docs | README rewritten in sibling-plugin house style + mermaid `.mmd` in `diagrams/` via `/diagram` |

## Eng review decisions (2026-07-19, folded from /plan-eng-review + codex outside voice)

| # | Decision | Detail |
|---|----------|--------|
| R1 | Emoji stays the type's resolution key | Matches v0.1.0 `resolveKind`. Changing a type's emoji, or disabling a type, orphans lines already written under it (they stop resolving). Accepted; documented plainly in README "Rules of the game". The `[[name]]`+`typeId` remains the *series identity* — only raw-line re-parsing depends on emoji. |
| R2 | MRU sorts on a wall-clock `lastLoggedAt` (epoch ms) | Set at insert time in `setFileSeriesEntry`, independent of the note's date. `getRecent()` sorts by `lastLoggedAt` desc, tie-break by `name`. Fixes backfilling-into-old-notes ranking stale. **Rebuild caveat:** on plugin reload the index reconstructs from disk (`scanFile`), where no wall-clock was recorded — there, derive `lastLoggedAt` from the note's date+time as the best available value. So MRU is exact for live inserts within a session and degrades to note-date ordering across a reload. Persisting the stamp to `data.json` is a v0.2.1 option (captured in TODOS), not built now. |
| R3 | `Position = readonly number[]` behind named helpers | `lastComponent(p)`, `successor(p)`, `isContiguous(a,b)`, `formatRange` live in `mediaTypes.ts`; call sites never index the array directly. DRY + explicit. |
| R4 | `MediaType.schemaVersion` starts at 1 | Persisted per type so a future grammar fix (or v0.2.1 custom grammars) can reinterpret old definitions without a blind migration. |
| R5 | Tests run via esbuild-bundle + `node:assert` (matches Lookback/Attachments siblings) | `test/run.mjs` uses the already-present esbuild devDep to bundle the Obsidian-free core (`mediaTypes.ts`, `parser.ts`, `dogearIndex.ts`) to `test/.build/`, then imports and asserts. Zero new dependencies. `"test": "node test/run.mjs"`. (Superseded tsx after inspecting the sibling repos, per user's mirror-the-siblings intent.) |
| R6 | Cross-major chaining never warns | `isSequenceBreak` special-cases a major/season change to return `false` (no break), preserving v0.1.0 `parser.ts:201`. A naive `!isContiguous(...)` rewrite would regress this — do not do that. Test GAP* guards it. |
| R7 | Short hierarchical range grammar (exact precedence) | For a hierarchical type, `parseRange` on the end side tries, in order: full token (`S01E05`), minor-with-affix (`E05`), bare minor (`05`). All resolve the major from the range start. `S01E01-E05`, `S01E01-05`, and `S01E01-S01E05` are equivalent. `end.major` must equal `start.major` or the range is rejected with a `Notice`. |
| R8 | Warning emoji stripped before auto-roll | `parseDogearLine` already strips a trailing warning emoji (`parser.ts:84`); the auto-roll builder operates on `parsed.items` (post-strip), never the raw line, so it identifies the true last token. |
| R9 | Docs lane sequences last | README/demo/diagrams land after core correctness (parser + registry + settings), so doc work never blocks or races the risky code. |

## Current State (verified 2026-07-18)

| File | `SeriesKind`-coupled logic |
|------|----------------------------|
| `src/types.ts:1` | `SeriesKind = "show" \| "book"`; `EpisodeSpec`, `PageSpec`, settings hold `showEmoji`/`bookEmoji` |
| `src/parser.ts:14-16` | Hardcoded `FULL_EPISODE_RE`, `CHAIN_EPISODE_RE`, `PAGE_RE`; `parseChainTokens` branches on kind |
| `src/parser.ts:138-149` | `buildChainedLine` appends `", token"` — comma list, never a range |
| `src/parser.ts:190-209` | `isSequenceBreak` branches show/book |
| `src/dogearIndex.ts:68-74` | `getAllPointers()` sorts by `name.localeCompare`; `getKnownNames()` feeds picker |
| `src/suggestModal.ts:20-40` | empty-query order = registry insertion order; `renderSuggestion` hardcodes 📺/🔖 |
| `src/statusModal.ts:31-39` | branches `kind === "show"` for emoji + position formatting |
| `main.ts:86-102` | `onSeriesChosen` hardcodes episode/page suggested-next |
| `src/settingsTab.ts:41-63` | separate "Show emoji"/"Book emoji" settings |

No test script exists (`package.json:6-10`). Sibling plugins ship `npm test` over an
Obsidian-free core (`src/engine.ts`, `src/resolver.ts`); this spec adopts that split.

## Proposed Change

### 1. Position model (the unifying abstraction)

Replace `EpisodeSpec`/`PageSpec` with a **tuple position** and a **range**:

```ts
type Position = number[];              // linear = [n]; hierarchical = [major, minor]
interface RangeSpec { start: Position; end: Position; }  // point => start deep-equals end
```

**First-position defaults** (used as the suggested token when a series has no pointer yet):
linear types start at `1` (`p1`, `#1`, `c1`, `ch1`); hierarchical types start at `[1,1]`
(`S01E01`, `M01L01`). Derived from the family, not stored per type.

**Affix collisions are a non-issue:** a line resolves to its type by **emoji**, never by
affix. Two enabled types may share affixes (e.g. two linear `ch` types) as long as their
emoji differ, which settings-save already enforces.

Position ops (shared across every type, so the "sauce" applies uniformly):

- `successor(p)` → increment last component: `[145] → [146]`, `[1,6] → [1,7]`
- `isContiguous(a, b)` → same leading components AND `b.last === a.last + 1`
- range validity → `start` and `end` share leading components (same season/major) and
  `end.last >= start.last`

### 2. Media-type registry

```ts
type GrammarFamily = "linear" | "hierarchical";

interface MediaType {
  id: string;            // stable key: "show", "book", or user slug
  label: string;         // unit noun: "page", "episode", "chapter", "issue", "lesson"
  emoji: string;
  family: GrammarFamily;
  affixes: {             // token spelling
    // linear:      prefix p → "p123"
    // hierarchical: major "S", minor "E" → "S01E06"
    prefix?: string;     // linear
    major?: string;      // hierarchical
    minor?: string;      // hierarchical
    pad?: number;        // zero-pad width (0 = none; pages use 0, episodes use 2)
  };
  builtin: boolean;      // false for user-defined
  enabled: boolean;      // false = hidden from picker, emoji stops resolving lines
  schemaVersion: number; // grammar-definition version (starts at 1); lets a future
                         // grammar fix reinterpret old definitions without a blind migration
}
```

A `Grammar` object derived from a `MediaType` exposes the token I/O; the tuple ops above
are shared, so a grammar only supplies affix-aware parse/format:

```ts
interface Grammar {
  parseToken(raw: string, ctx?: Position): Position | null;         // "S01E06"/"E06"/"p123"
  parseRange(raw: string, ctx?: Position): RangeSpec | null;        // "p120-145"/"S01E01-E05"
  formatToken(pos: Position): string;
  formatRange(r: RangeSpec): string;                                // collapses point → token
  successor(pos: Position): Position;                               // shared tuple op
  isContiguous(a: Position, b: Position): boolean;                  // shared tuple op
}
```

**Built-in registry (ships as data in `src/mediaTypes.ts`):**

| id | family | affixes | label | emoji | example token | range example |
|----|--------|---------|-------|-------|---------------|---------------|
| book | linear | `p`, pad 0 | page | 🔖 | `p123` | `p120-145` |
| show | hierarchical | `S`/`E`, pad 2 | episode | 📺 | `S01E06` | `S01E01-E05` |
| podcast | hierarchical | `S`/`E`, pad 2 | episode | 🎙️ | `S02E11` | `S02E11-E14` |
| comic | linear | `#`, pad 0 | issue | 💥 | `#45` | `#45-48` |
| manga | linear | `c`, pad 0 | chapter | 📖 | `c112` | `c112-118` |
| audiobook | linear | `ch`, pad 0 | chapter | 🎧 | `ch12` | `ch12-15` |
| course | hierarchical | `M`/`L`, pad 2 | lesson | 🎓 | `M03L02` | `M03L02-L05` |

**User-defined types:** settings gains a `mediaTypes: MediaType[]` list seeded with the
built-ins. A "+ Add media type" control in settings lets the user set id/label/emoji,
pick a family, and set affixes. Validation: unique id, non-empty affixes, emoji distinct
from other **enabled** types. Persisted in `data.json` via existing `saveSettings()`.

**Enable/disable & edit rules (post-gate clarification):**
- Each type has an `enabled: boolean` (built-ins default `true`). Disabled types don't
  appear in the picker and their emoji doesn't resolve lines. A type is never deleted from
  the list if `builtin: true` — it's toggled off; custom types can be deleted outright.
- For `builtin: true`: `emoji`, `label`, and `enabled` are editable; `family` and `affixes`
  are locked (they define the on-disk token grammar). Custom types: everything editable.

**Emoji resolution rule (post-gate clarification):** a dogear line resolves to a type by
**exact string match** of the emoji field (the `(\S+)` capture in the line regex) against
the emoji of each **enabled** type. Emoji are treated as opaque strings, so multi-codepoint
ZWJ sequences (e.g. 🧑‍🚀) match as-is. Settings-save rejects a duplicate emoji across
enabled types with an inline error, since a duplicate makes line resolution ambiguous.

**Settings migration (post-gate clarification):** `loadSettings()` seeds `mediaTypes` with
the built-in list when the key is absent. If a legacy `data.json` carries `showEmoji`/
`bookEmoji`, map them onto the `show`/`book` built-ins' `emoji` before dropping the keys.
Existing v0.1.0 test data in the vault is not touched (D4).

### 3. Ranges — parse, format, chain-collapse

- **Typed range entry:** the entry modal accepts `p120-145`, `S01E01-E05`, `S01E01-05`
  (short form reuses `ctx` season), `#45-48`. `parseRange` guards `end >= start` within
  the same major; on failure, a `Notice` explains the format.
- **Pointer = range end.** A logged range advances the series pointer to `end`, so the
  next suggested token = `formatToken(successor(end))`.
- **Auto-roll on chaining (D1):** when a new sitting chains onto the existing line
  (same series, same note, within `gapThresholdMinutes`) AND `isContiguous(lastEnd, new.start)`,
  extend the last token on that line into a range (`S01E01` + `E02` → `S01E01-E02`;
  `S01E01-E02` + `E03` → `S01E01-E03`). If not contiguous, append a comma token as today
  and apply the sequence-break warning. One line can therefore read `S01E01-E03, E07`.
- **Warning-emoji placement (unchanged from v0.1.0):** the sequence-break emoji appends at
  the **end of the whole line**, after all tokens (`- HH:MM 📺 [[Name]] S01E01-E03, E07 🟡`),
  exactly as `buildChainedLine`/`buildNewDogearLine` place it today.

### 4. Most-recently-used ordering

- `dogearIndex.ts`: add `getRecent(): PointerEntry[]` sorting by `compareEntries` **descending**
  (date desc, then time desc, then lineNumber). `getKnownNames()` returns recency order.
- `suggestModal.ts`: empty query shows recency order; typed query keeps fuzzy score, tie-broken
  by recency. `renderSuggestion` pulls emoji/label from the registry, not hardcoded 📺/🔖.

### 5. Downstream call sites

- `main.ts onSeriesChosen`: suggested-next = `grammar.formatToken(grammar.successor(pointer.end))`,
  or the type's "first position" token when no pointer exists.
- `main.ts performInsert`: parse via `grammar.parseToken`/`parseRange`; chain path calls the
  auto-roll builder; `isSequenceBreak` uses `isContiguous`.
- `statusModal.ts`: emoji + position via registry + `formatRange`.
- `settingsTab.ts`: replace the two emoji settings with the media-type list editor.

## Files Reference

| File | Change |
|------|--------|
| `src/types.ts` | Remove `SeriesKind` union, `EpisodeSpec`, `PageSpec`. Add `Position = readonly number[]`, `RangeSpec`, `MediaType`, `GrammarFamily`. Settings: drop `showEmoji`/`bookEmoji`, add `mediaTypes: MediaType[]`. `PointerEntry` holds `typeId: string`, `position: RangeSpec`, and `lastLoggedAt: number` (epoch ms, set at insert time — the MRU sort key, see Eng review decision R2). |
| `src/mediaTypes.ts` (NEW) | Built-in registry data; `grammarFor(type): Grammar`; shared tuple ops; linear + hierarchical parse/format/range. Obsidian-free. |
| `src/parser.ts` | Drive line regex off enabled types' emoji; `parseDogearLine` resolves emoji → type; chain + range parsing via grammar; `buildChainedLine` → auto-roll builder; delete hardcoded regexes; `isSequenceBreak` via `isContiguous`. Obsidian-free. |
| `src/dogearIndex.ts` | `PointerEntry.position: RangeSpec`; `getRecent()` desc sort; `getKnownNames()` recency. |
| `src/suggestModal.ts` | Recency order; registry-driven emoji/label. |
| `src/entryModal.ts` | Accept range input; per-type placeholder/hint. |
| `src/statusModal.ts` | Registry emoji + `formatRange` position. |
| `src/settingsTab.ts` | Per-type row: edit `emoji`/`label`, toggle `enabled`. `family`/`affixes` shown read-only for built-ins. **No custom-type authoring UI this pass** (staged to v0.2.1); the `mediaTypes` data model already accepts user types. Keep gap/warning/insert settings. |
| `main.ts` | Registry-driven suggested-next, insert, chain/roll, break. |
| `test/run.mjs` (NEW) | esbuild-bundles the Obsidian-free core to `test/.build/`, imports it, runs the whole suite with `node:assert` (grammar/ranges/helpers per family, auto-roll collapse, GAP* cross-season no-warn, GAP† backfill MRU, ZWJ-emoji resolve, pointer=range-end). Mirrors sibling `test/run.mjs`. |
| `package.json` | No new dep (reuse esbuild). Scripts: `"test": "node test/run.mjs"`, `"demo": "node scripts/visual-demo.mjs"` (R5). |
| `scripts/visual-demo.mjs` (NEW) | esbuild-bundles the core, emits `docs/demo.md` (sample daily-note lines) + `docs/demo.html` (rendered) showing each type + single/range/auto-roll/break. |
| `README.md` | Rewrite following `../Obsidian Daily Note Lookback Plugin/README.md` and `../Obsidian-External-Attachments/README.md` as canonical templates: `# Title`, epigraph blockquote, one-paragraph intro, `## Why this exists` closing on *"Nothing else did this, so this had to exist. Now it does, and you can have it for free."*, `## How it works` with a mermaid `flowchart`, `## Rules of the game`, `## Installing` (BRAT + manual), `## Developing`, the E-Prime/Korzybski+RAW contributor footer, `## License`. |
| `diagrams/*.mmd` (NEW) | `/diagram`-authored mermaid sources (the log-a-dogear flow + the auto-roll/range decision), mirrored into the README `flowchart` blocks. Convention matches sibling `diagrams/` dirs. |

## Acceptance Criteria

1. Entering `p120-145` for a book logs `- HH:MM 🔖 [[Name]] p120-145`; the series pointer reads `p145`; next suggested token = `p146`.
2. Logging `S01E01`, then `S01E02` within `gapThresholdMinutes` in the same note yields a single line `... S01E01-E02` (not `S01E01, E02`).
3. Logging `S01E01-E03`, then `S01E07` within the window yields `... S01E01-E03, E07` with the sequence-break warning emoji on the line.
4. Each built-in type (book, show, podcast, comic, manga, audiobook, course) logs, chains, and ranges correctly using its own affixes and emoji (7 types × parse/format round-trip).
5. Adding a custom media type in settings (unique emoji + affixes) makes it selectable in the picker and its lines parse back to that type; saving a type whose emoji duplicates another enabled type's emoji shows an inline error and does not persist.
6. A built-in type can be disabled (drops from picker, its emoji stops resolving) and re-enabled; its `family`/`affixes` fields are read-only in the editor while `emoji`/`label` stay editable.
7. Legacy `data.json` carrying `showEmoji`/`bookEmoji` loads with those values mapped onto the show/book built-ins; a `data.json` with no `mediaTypes` key seeds the full built-in set.
8. The picker, opened with an empty query, lists series in most-recently-logged order (most recent first).
9. `npm test` runs the Obsidian-free suite green (grammar, ranges, auto-roll, MRU, sequence-break).
10. `npm run demo` emits `docs/demo.md` + `docs/demo.html` demonstrating every type and every behavior (single, range, auto-roll, break).
11. README renders with the epigraph, "Why this exists" (closing with the sibling signature line), at least one mermaid `flowchart`, "Rules of the game", and the E-Prime footer; `.mmd` sources live in `diagrams/`.
12. `tsc -noEmit` clean; the `SeriesKind` union type and all kind-branching (`kind === "show"`) are gone. The string ids `"show"`/`"book"` survive only as registry `MediaType.id` values.
13. Chaining across a season/major boundary (`S01E12` then `S02E01` in the window) appends a comma token and does **not** raise a sequence-break warning (preserves v0.1.0 `parser.ts:201` behavior; guards against the regression codex flagged).
14. Backfilling a dogear into a past-dated daily note still sorts that series to the top of the picker (proves `lastLoggedAt` MRU, decision R2).

## Testing Plan

| Layer | What | Count |
|-------|------|-------|
| Unit | `mediaTypes`: linear/hierarchical parse, format, successor, contiguity, range validity, affix padding | +14 |
| Unit | `parser`: per-type line parse, range parse, auto-roll collapse (contiguous vs gap), sequence-break with ranges | +12 |
| Unit | `dogearIndex`: MRU desc ordering, pointer = range end, per-file recompute | +4 |
| Visual | generated sample note + HTML: each type, single/range/auto-roll/break rows | 1 fixture |

## Out of Scope (considered and explicitly deferred)

- **Custom-type authoring UI → v0.2.1.** The `mediaTypes` data model accepts user-defined types now (same struct, same grammar path); only the settings *editor* for authoring them is deferred. Rationale: it's the highest-effort, highest-surface piece (validation, emoji-collision, persistence) and cleanly separable — smaller, testable, reversible first release.
- **Rewriting existing v0.1.0 dogear lines** — throwaway test data (D4).
- **Time-based positions** for audiobooks (`2:14:30`) — chapters only this pass; the linear grammar covers chapters.
- **Downgrade data safety** — a user who logs podcast/comic/course lines on v0.2.0 then reverts to a v0.1.0 binary will find those lines unparsable. Acceptable pre-1.0 personal plugin; noted, not guarded.
- **Community-catalog submission, ratings/reviews, a library dashboard, sync backend** — would dilute the plaintext, single-file aesthetic.

## Rollback Plan

Feature branch off `master`; single squashed commit per logical unit. Revert the PR to
return to v0.1.0. No data migration runs, so no data-shaped rollback risk. `data.json`
gains `mediaTypes`; a v0.1.0 binary ignores the unknown key.

## Effort Estimate (CC-scale)

- Registry + grammar core + tests: ~1 unit
- Parser rewrite + ranges + auto-roll + tests: ~1 unit
- Index MRU + modals + settings editor: ~1 unit
- Visual demo + README + diagrams: ~1 unit

## Worktree Parallelization

```
Lane A (core engine, sequential): T1 mediaTypes → T2 parser → T3 index → T4 main/modals
Lane B (settings):                T5 settingsTab   [depends on T1 types]
Lane C (docs, LAST — R9):         T7 demo + README + diagrams  [depends on Lane A green]
Tests (T6) ride alongside each core file as it lands, not deferred.
```

Execution: Lane A is the critical path and mostly one module chain, so it runs sequentially. T5 (settings) can branch off once T1's `MediaType`/settings types exist. Lane C waits for Lane A to be green (docs describe finished behavior). Conflict flag: T2 and T8 both touch `src/parser.ts` — do T8 (perf micro-opt) after T2 lands, same lane, no parallel edit.

## Implementation Tasks
Synthesized from this review's findings. Each derives from a specific finding above.

- [ ] **T1 (P1, human: ~3h / CC: ~25min)** — mediaTypes — Registry: `Position=readonly number[]` behind `lastComponent`/`successor`/`isContiguous` helpers, linear+hierarchical grammar, 7 built-ins as data, `schemaVersion`+`enabled` fields. Files: `src/mediaTypes.ts`, `src/types.ts`. Verify: `npm test` grammar suite.
- [ ] **T2 (P1, human: ~3h / CC: ~25min)** — parser — Rewrite off registry: emoji→type resolve, range parse (R7 precedence), auto-roll (R8 warning-strip), `isSequenceBreak` preserving cross-major no-break (R6). Files: `src/parser.ts`. Verify: GAP* + auto-roll tests.
- [ ] **T3 (P1, human: ~45min / CC: ~8min)** — index — `PointerEntry.lastLoggedAt`; `getRecent()` desc, tie-break name; stamp live time; derive on rebuild (R2). Files: `src/dogearIndex.ts`. Verify: GAP† backfill MRU test.
- [ ] **T4 (P1, human: ~1h / CC: ~10min)** — ui — Registry-driven suggested-next/insert/roll + modals MRU/emoji/label. Files: `main.ts`, `src/statusModal.ts`, `src/suggestModal.ts`, `src/entryModal.ts`. Verify: manual log flow.
- [ ] **T5 (P2, human: ~1h / CC: ~10min)** — settings — Per-type row: emoji/label edit, enable toggle; built-in family/affixes read-only. Files: `src/settingsTab.ts`. Verify: toggle disables resolution.
- [ ] **T6 (P1, human: ~2h / CC: ~15min)** — tests — tsx runner (R5); grammar/ranges/helpers, auto-roll, GAP* cross-season no-warn, GAP† backfill MRU, ZWJ-emoji resolve. Files: `src/*.test.ts`, `package.json`. Verify: `npm test` green.
- [ ] **T7 (P2, human: ~2h / CC: ~15min)** — docs — Visual demo (tsx) → `docs/demo.*`; README in sibling style; `.mmd` diagrams. LAST (R9). Files: `scripts/visual-demo.ts`, `README.md`, `diagrams/`. Verify: `npm run demo` + README renders.
- [ ] **T8 (P3, human: ~20min / CC: ~4min)** — perf — Prebuild emoji→type map once per scan vs per-line RegExp. Files: `src/parser.ts`. Verify: tests still green.

## Failure Modes (per new codepath)

| Codepath | Realistic failure | Test? | Error handling? | User sees |
|----------|-------------------|-------|-----------------|-----------|
| `parseRange` | end<start or cross-major range | yes (T6) | returns null → `Notice` | clear "couldn't parse" |
| auto-roll builder | extends wrong token if warning not stripped | yes (R8 test) | R8 operates on parsed items | correct line (guarded) |
| `isSequenceBreak` | false warning across season finale | yes (GAP*) | R6 cross-major → no break | no spurious 🟡 (guarded) |
| emoji change / disable | old lines stop resolving | n/a (accepted) | none — by design (R1) | **silent** drop from index — DOCUMENTED, not a bug |
| `lastLoggedAt` on reload | no wall-clock on disk | yes | derive from note date (R2) | MRU degrades to note-date across restart |

No critical gaps (a critical gap = no test AND no handling AND silent). The one silent path (emoji change orphans lines) is accepted-and-documented behavior per R1, not an unhandled bug.

## GSTACK REVIEW REPORT

| Review | Trigger | Why | Runs | Status | Findings |
|--------|---------|-----|------|--------|----------|
| CEO Review | `/plan-ceo-review` | Scope & strategy | 0 | — | not run (optional) |
| Codex Review | `/codex review` | Independent 2nd opinion | 1 | issues_found | 18 pts: 3 confirmed review findings, 1 regression catch, rest folded/nits |
| Eng Review | `/plan-eng-review` | Architecture & tests (required) | 1 | clean | 3 findings (all resolved), 0 critical gaps |
| Design Review | `/plan-design-review` | UI/UX gaps | 0 | — | not run (no visual UI beyond settings rows) |
| DX Review | `/plan-devex-review` | Developer experience gaps | 0 | — | not run |

- **CODEX:** outside voice independently confirmed both architecture findings (emoji-key, MRU basis) and caught a regression risk (cross-major false-warn, R6). Two new gaps folded via user decision: schemaVersion (R4), tsx runner (R5).
- **CROSS-MODEL:** strong agreement — no unresolved tension. Every codex point was folded, corrected (codex wrong on `tsc -noEmit`), or covered by a locked decision.
- **VERDICT:** ENG CLEARED — ready to implement. Scope reduced (custom-type UI staged to v0.2.1).

NO UNRESOLVED DECISIONS
