# Changelog

All notable changes to Digital Dogear get recorded here. This project follows
[Semantic Versioning](https://semver.org/).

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
