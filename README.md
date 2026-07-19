# Digital Dogear

> *"Reading is going toward something that is about to be, and no one yet knows what it will be."* — Italo Calvino

An [Obsidian](https://obsidian.md) plugin for people who keep many stories going at once. Log where you stopped with one keystroke and it lands as a plain line in your daily note — `- 21:14 📺 [[The Bear]] S01E06`. Chain a few sittings in an evening and they **roll into a range** on their own. Skip ahead by accident and it **flags the gap**. Books, shows, podcasts, comics, manga, audiobooks, courses — anything with an order — track the same way, and you can add your own.

## Why this exists

You are three episodes into one show, halfway through two books, and a podcast season deep — and the only record of where you stopped lives in your head, which forgets. The usual fixes ask too much: a spreadsheet you stop updating by week two, or a tracking app that owns your data and rings a different bell than the notes you already keep. Neither meets you where you read.

A dogear should cost nothing. You fold the corner, you close the book, you come back and the corner tells you where to start. That is the whole interaction, and it belongs in the notes you already write every day — not behind a login, not in a database, just a line of plain text with the work wikilinked so it becomes a note like any other. Log the next episode and the plugin already knows what "next" means. Read pages 120 to 145 in one sitting and you write `p120-145`, not twenty-five taps. Binge three episodes and one line holds all three. The corner remembers so you don't have to.

Nothing else did this, so this had to exist. Now it does, and you can have it for free.

## How it works

```mermaid
flowchart TD
    A(["Log dogear — pick a series"]) --> B{"Series logged before?"}
    B -->|no| N["Pick a media type;<br/>suggest its first position<br/>(p1, S01E01, ch1)"]
    B -->|yes| S["Suggest the next position<br/>(successor of your pointer)"]
    N --> E["Confirm or edit the entry —<br/>a point (p123) or a range (p120-145)"]
    S --> E
    E --> C{"Recent entry for this series<br/>in this note, within the gap window?"}
    C -->|no| NEW["Write a fresh dogear line"]
    C -->|yes| R{"Contiguous with the last token?"}
    R -->|yes| ROLL["Roll into the range<br/>S01E01 + E02 → S01E01-E02"]
    R -->|no| APP["Append a comma token<br/>S01E01-E03, E07"]
    NEW --> W{"Out of order?<br/>(skip / repeat / backward,<br/>same season)"}
    ROLL --> W
    APP --> W
    W -->|"yes · not declared"| MARK(["Append the ⛓️‍💥 marker"])
    W -->|"no · or declared up front"| DONE(["Line written · pointer advanced"])
    MARK --> DONE
```

Every position lives as a small tuple — a page becomes `[123]`, an episode becomes `[1, 6]` — so "the next one", "does this follow that", and "collapse these into a range" work identically whether you track pages or seasons. A media type only supplies its spelling (the `p`, the `S`/`E`, the `#`) and its emoji. That emoji tags the line: it marks the bullet as a dogear and says which type it belongs to.

<p align="center"><img src="docs/img/log-modal.png" alt="The log-dogear modal: a media-type emoji chip and series name header, a large position input pre-filled with the next episode, a 'previous episode │ next up · auto' hint, collapsed Options, and the series' GitHub-style history heatmap with range presets" width="460"></p>

## A day in the life

```mermaid
flowchart LR
    subgraph binge["One evening, three sittings"]
        E1["21:02 · S01E01"] --> E2["21:34 · S01E02"] --> E3["22:10 · S01E03"]
    end
    E3 --> ONE(["One line:<br/>S01E01-E03"])
    subgraph later["Next week, skip ahead"]
        J["S01E07"]
    end
    J --> WARN(["S01E01-E03, E07 ⛓️‍💥<br/>the gap gets flagged"])
```

Log three episodes across one evening — each within the session-gap window of the last — and they merge into `S01E01-E03` rather than piling up as `S01E01, E02, E03`. Come back next week and jump to `S01E07`, and the line becomes `S01E01-E03, E07` with a ⛓️‍💥 (a broken chain) so the skip stays visible. Cross into a new season (`S01E10` then `S02E01`) and it never flags — a finale into a premiere reads as normal, not as a break.

Run `npm run demo` to regenerate [docs/demo.md](docs/demo.md) and [docs/demo.html](docs/demo.html) — every built-in type across every behavior, rendered by the real builders.

## Built-in media types

| Type | Marker | Token | Range |
|------|--------|-------|-------|
| book | 🔖 | `p123` | `p120-145` |
| show | 📺 | `S01E06` | `S01E01-E05` |
| podcast | 🎙️ | `S02E11` | `S02E11-E14` |
| comic | 💥 | `#45` | `#45-48` |
| manga | 📖 | `c112` | `c112-118` |
| audiobook | 🎧 | `ch12` | `ch12-15` |
| course | 🎓 | `M03L02` | `M03L02-L05` |

Each type's emoji and label edit in settings; toggle any of them off to hide it from the picker.

## Setup

1. **Install** (see below) and enable the plugin.
2. **Log a dogear** — run the **Log dogear** command (or click the bookmark ribbon icon). Type a series name; pick an existing one (the list opens on what you touched most recently) or start a new one under any enabled type.
3. **Confirm the entry.** The plugin pre-fills the next position for a series it knows. Accept it, or type a point (`p123`) or a range (`p120-145`, `S01E01-E05`).

The line lands at your cursor, or appends to today's daily note — your choice in settings.

### Inclusive ranges — one click for "everything up to here"

Nobody reads page 88 in isolation; you read up *to* page 88. So linear types (pages, chapters, issues) treat a single entry as **inclusive by default**: at page 42, log `p88` and it records `p43-88` — the whole run you just read. Episodes default the other way, one at a time, because that's how you watch them.

The log modal shows an **Inclusive range (from …)** toggle, so any entry can flip either way: opt a book out for a single dogeared page, or opt a show in to catch up a binge (`S01E03` → log `S01E06` inclusive → `S01E04-E06`). Type an explicit range like `p50-90` and it always wins, toggle or not. Each type's default lives in settings.

### Declaring an out-of-order jump

Sometimes you skip on purpose — a re-read, a favorite episode, a chapter out of sequence. The log modal shows an **Adding out of order (intended)** checkbox up front. Leave it unchecked and any skip, repeat, or backward step within a season earns the ⛓️‍💥 marker, so an accidental jump stays visible. Check it and the plugin trusts the jump: the line lands clean, no marker. You declare the intent before you log, rather than scrubbing a surprise afterward.

### Same page twice? It merges, not doubles

Log `p89`, then later log `p89-1000` for the same book in the same sitting, and the line reads `p89-1000` — one clean span — not `p89, p89-1000`. Any overlapping or touching re-entry folds into the widest range that covers both; only a genuine forward gap keeps a separate comma token.

## Calendar — your logging as squares

Drop a `dd` (or `digital-dogear`) code block into any note for a native GitHub-style contribution heatmap — one square per day, darker for more dogears, and **hover a day to list that day's entries** (series and position, not just a count). No Dataview needed.

````markdown
```dd
range: month
```
````

<p align="center"><img src="docs/img/calendar.png" alt="A dd code block rendered as a year-long GitHub-style contribution heatmap titled 'Dogear activity', with a per-day-count legend from less to more" width="680"></p>

- **`range: month | year | all`** — the window, defaulting to the past month "like a calendar".
- **`type: book`** — scope the heatmap to one media type.
- **`view: completed`** — a table of every completed content (see below), which **`type:`** also filters.
- **`series: [[Dune]]`** — one content's own commit pattern: its latest position, its lifetime if you finished it, and a heatmap scoped to just that title.

The **Insert dogear calendar block** command drops a starter block at your cursor. A [Dataview](https://github.com/blacksmithgu/obsidian-dataview) equivalent still lives in [docs/dataview-heatmap.md](docs/dataview-heatmap.md) if you prefer to drive it from a query.

## Completion — start to finish

Finishing a book earns nothing by default; a tracker should make the arc visible. Run **Mark content complete**, pick a series, and the plugin records its **start** (the earliest dogear it can find) and **end** (today) in its own `data.json` — the lines in your notes stay clean.

A `view: completed` block then lists everything you finished — start, end, how long it took, where you reached — filterable by type. A `series: [[…]]` block shows one title's lifetime line (`✅ 2026-07-10 → 2026-07-19 · 9 days`) above its personal heatmap. The corner remembers the whole journey, not just where you stopped.

## Commands

- **Log dogear** — the whole flow above; also on the bookmark ribbon icon.
- **Dogear status** — a table of every series and where you stopped.
- **Mark content complete** — record a series' start→end lifetime.
- **Insert dogear calendar block** — drop a `dd` heatmap block at the cursor.

## Settings

- **Session gap threshold** — how many minutes count as "the same sitting" for chaining and range-rolling.
- **Sequence-break warnings** — the ⛓️‍💥 marker on an undeclared skip, repeat, or backward step within a season.
- **Sequence-break emoji** (defaults to ⛓️‍💥, a broken chain) and **Insert target** (cursor or daily note).
- **Prefix lines with a bullet** — on writes `- 21:14 📺 …`; off writes a bare `21:14 📺 …` for timestamp-first journals. Either form parses.
- **Media types** — per-type emoji, label, inclusive-by-default, and enable toggle.

## Hotkey

Every command binds to a hotkey through Obsidian's own **Settings → Hotkeys**: search "Digital Dogear", click the ⊕ next to **Log dogear**, and press your combo.

A good unused, easy-to-recall choice: **`Ctrl/Cmd + Shift + D`** — *D* for dogear, and Obsidian ships nothing on it by default. The Hotkeys panel flags a conflict if another plugin already claimed it; if so, `Ctrl/Cmd + Shift + K` (booKmarK) also sits free. Bind **Dogear status** to the same chord with `Alt` added if you want it one keystroke away too.

## History

[CHANGELOG.md](CHANGELOG.md) tracks what changed across releases. For the year-in-squares view of your own logging, see [Calendar](#calendar--your-logging-as-squares) above — native now, with the [Dataview](https://github.com/blacksmithgu/obsidian-dataview) variant kept in [docs/dataview-heatmap.md](docs/dataview-heatmap.md) as an alternative.

## Rules of the game

Every tool encodes assumptions; these deserve stating plainly rather than discovering painfully.

- **The emoji tags the line.** A dogear resolves to its type by its emoji. Change a type's emoji, or disable a type, and lines already written with the old marker stop being recognized — the series name and everything you log afterward stay fine, but old raw lines drop out of the index until you restore the marker.
- **Ranges collapse only what's contiguous.** Three consecutive episodes in one sitting become `S01E01-E03`. A gap keeps a separate comma token and earns the 🟡.
- **A new season never warns.** A break only fires within the same season or module — crossing from a finale to a premiere reads as normal.
- **Most-recently-used is live-accurate.** The picker sorts by when you last logged, so what you just touched sits on top — even if you backfilled it into an older note. Across a full plugin reload the order falls back to note dates until you log again.
- **Privacy.** The plugin reads only your vault through Obsidian's own API, makes zero network requests, and phones home to nobody. Your settings live in the plugin's own `data.json`.

## Installing

Until the plugin lands in the community catalog, install with [BRAT](https://github.com/TfTHacker/obsidian42-brat) pointed at this repo, or copy `main.js`, `manifest.json`, and `styles.css` from a [release](https://github.com/DyllonWright/Digital-Dogear/releases) into `<vault>/.obsidian/plugins/digital-dogear/`.

Works on desktop and mobile.

## Developing

```bash
npm install
npm run dev     # esbuild watch mode
npm run build   # typecheck + production bundle
npm test        # engine test suite — keep it green
npm run demo    # regenerate docs/demo.md + docs/demo.html
```

The engine — `src/mediaTypes.ts` (the position tuple, grammar, and built-in registry) and `src/parser.ts` (line parsing, ranges, auto-roll, sequence breaks) — imports nothing from Obsidian, so the test suite bundles it with esbuild and exercises it directly in Node. The shell (`main.ts`, the modals, `src/settingsTab.ts`, `src/dogearIndex.ts`) handles commands, the DOM, the index, and persistence. Editable diagram sources live in `diagrams/` (`.mmd`).

One stylistic note for contributors: the README and UI text keep to [E-Prime](https://en.wikipedia.org/wiki/E-Prime) — English without any form of "to be" — as a small tribute to Korzybski and Robert Anton Wilson, who argued that dropping "is" makes claims about *what happened* easier to tell apart from claims about *what things really are*. A plugin whose whole job involves marking where you stopped might as well keep careful language about it.

## License

MIT
