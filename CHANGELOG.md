# Changelog

All notable changes to Digital Dogear get recorded here. This project follows
[Semantic Versioning](https://semver.org/).

## [1.0.1] — 2026-07-19

Plugin-review compliance pass; no behavior changes to logging or parsing.

### Added

- **MIT LICENSE file** at the repo root (package.json already declared MIT).
- **Declarative settings** — the settings tab now implements
  `getSettingDefinitions()`, so its settings appear in Obsidian's settings
  search on 1.13.0+. The imperative `display()` stays as a fallback for older
  versions, with the "Media types" heading rendered via `setHeading()`.
- **Author fields** filled in `manifest.json` and `package.json`.

### Changed

- esbuild config resolves Node built-ins from `node:module`'s
  `builtinModules` instead of the `builtin-modules` package.
- `createDiv` replaces `createEl("div", …)` in the calendar block and the
  series picker.
- tsconfig `lib` raised to ES2018 (matching the esbuild target), which types
  `Object.values` properly in the completed-view renderer.
- The settings error style overrides by selector specificity instead of
  `!important`.
- README: tighter prose, a per-type example list up front (Frasier, Berserk,
  Dune, Saga, …), and a new epigraph.

## [1.0.0] — 2026-07-19

First public release. It folds in the media-type registry and ranges from the
0.2.0 development milestone (below) and adds the "see your reading, not just record
it" layer: a native calendar, an at-a-glance picker, completion tracking, and a
redesigned log modal.

### Added

- **Redesigned log modal** — a media-type emoji chip + series-name header, a
  prominent position input with a "previous {unit} {token} │ next up {token} ·
  auto" hint, progressive-disclosure options (out-of-order intent + inclusive
  range, collapsed until a jump makes them relevant), and this series' own
  GitHub-style history heatmap with 7d/30d/90d/180d/1y range presets that land
  on the most recent day.

- **Native calendar / heatmap code-block** — a `dd` (alias `digital-dogear`)
  fence renders a GitHub-style contribution heatmap with no Dataview dependency.
  `range: month | year | all`; hover a day to list that day's entries (series +
  position). Ported from the Dataview prototype, mirroring the sibling Lookback
  plugin's code-block processor.
- **At-a-glance series picker** — each known series in the picker now shows its
  latest position inline plus a strip of recent-activity squares (filled on days
  it was logged); hover a square to list that day's entries.
- **Completion tracking** — a **Mark content complete** command records a series'
  start (earliest dogear) and end (today) in `data.json`. A `view: completed`
  block lists every finished content — start, end, duration, reached position —
  filterable by `type:`. A `series: [[Name]]` block shows one title's lifetime
  line and its own scoped heatmap.
- **Out-of-order intent, declared up front** — the log modal adds an *"Adding out
  of order (intended)"* checkbox. Checked, a deliberate jump lands clean; left
  unchecked, an undeclared skip/repeat/backward step still earns the marker.

### Changed

- The out-of-order marker now defaults to **⛓️‍💥** (a broken chain — a literal
  sequence break) instead of 🟡. Still editable in settings.

## [0.2.0] — 2026-07-19

The release that generalizes the two hardcoded kinds (show, book) into a
**media-type registry**, so any linear or hierarchical medium logs the same way.

### Added

- **Media-type registry** — 7 built-ins ship as data: book, show, podcast, comic,
  manga, audiobook, course. A type supplies only its affixes (`p`, `S`/`E`, `#`,
  `ch`, `M`/`L`) and emoji; show and book stop reading as special cases. Custom
  user-defined types parse structurally (authoring UI stays deferred to v0.2.1).
- **Position as a tuple** — linear types read `[n]`, hierarchical read
  `[major, minor]`. Range, successor, and contiguity ops live once behind helpers.
- **Ranges** — page ranges (`p120-145`), episode ranges (`S01E01-E05` and short
  forms), auto-roll of contiguous sittings into one range.
- **MRU ordering** by wall-clock `lastLoggedAt`, so a just-touched series tops the
  picker even when you backfill it into an older note.
- **Inclusive entry** (progressive disclosure) — a single point plus the inclusive
  toggle expands from just past the pointer to the point (`p88` at pointer `p42`
  => `p43-88`). Linear types default inclusive on, hierarchical off; per-entry
  toggle overrides.
- **Bullet-less lines** — a bare-timestamp journal line parses the same as a
  bulleted one; the `writeBullet` setting picks the render style.

### Fixed

- **Overlapping / out-of-order ranges merge to the union** instead of appending a
  duplicate token. Logging `p89-1000` onto an existing `p89` now yields
  `p89-1000`, not `p89, p89-1000`. Adjacency, same-start, and fully-contained
  re-entries all collapse to one range; only a genuine forward gap or a new major
  appends a fresh comma token.

### Notes

- Cross-major (season / module) chaining never false-warns as a sequence break.
- 37 unit tests cover the Obsidian-free core (`npm test`).

## [0.1.0]

- Initial release: dogear parsing, session chaining, sequence-break warnings.
