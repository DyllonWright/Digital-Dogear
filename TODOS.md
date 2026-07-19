# TODOS

## v0.2.1 — Custom media-type authoring UI

**What:** A settings-tab UI to author brand-new media types at runtime (id, label, emoji, grammar family, affixes).

**Why:** v0.2.0 ships the media-type *registry* and 7 built-ins, and the `mediaTypes` data model (with `schemaVersion`) already accepts user-defined types structurally — but there's no UI to create one. This closes the "generalize without losing the sauce" loop: anyone can track a medium the built-ins don't cover.

**Scope:** UI only. The data model, grammar path, and persistence exist after v0.2.0.
- Add/edit/delete a custom type (built-ins are toggle-only, never deleted).
- Validation: unique `id`; `emoji` distinct from every other *enabled* type; non-empty affixes for the chosen family.
- Pick `family` (linear | hierarchical); set affixes (`prefix`/`pad`, or `major`/`minor`/`pad`).
- Consider grammar immutability after first use (or a `schemaVersion` bump path) so editing affixes on a type with logged lines doesn't silently reinterpret history — see codex outside-voice #4/#18.

**Depends on:** v0.2.0 registry + `MediaType.schemaVersion` (decision R4).

**Context:** Deferred during the 2026-07-19 `/plan-eng-review` scope gate to keep the v0.2.0 diff small, testable, and reversible. Full rationale in `docs/spec-v0.2.0.md` → "Out of Scope".

## v0.2.1 — Persist `lastLoggedAt` across plugin reloads

**What:** Store each series' `lastLoggedAt` stamp in `data.json` so MRU ordering survives a plugin reload.

**Why:** v0.2.0 stamps real wall-clock time on live inserts, but the index rebuilds from disk on reload where no stamp exists, so it falls back to note-date ordering across sessions (see spec decision R2). Persisting the stamp keeps "most recently used" exact across restarts.

**Depends on:** v0.2.0 `PointerEntry.lastLoggedAt`.

**Context:** Flagged as a failure mode during the 2026-07-19 eng review. Non-critical — within-session MRU is already correct.
