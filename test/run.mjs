// Bundle the Obsidian-free core (obsidian aliased to a stub) and run the suite in Node.
import { build } from "esbuild";
import path from "path";
import assert from "node:assert";
import { fileURLToPath, pathToFileURL } from "url";

const here = path.dirname(fileURLToPath(import.meta.url));
const outfile = path.join(here, ".build", "core.mjs");

await build({
	entryPoints: [path.join(here, "_entry.ts")],
	bundle: true,
	platform: "node",
	format: "esm",
	target: "es2020",
	outfile,
	alias: { obsidian: path.join(here, "obsidian-stub.mjs") },
});

const C = await import(pathToFileURL(outfile).href);
const {
	BUILTIN_MEDIA_TYPES, cloneMediaTypes, typeById,
	firstPosition, formatToken, formatRange, successor, isContiguous,
	overlapsOrAdjacent, mergeRanges,
	parseToken, parseRange, parseSpec, resolveType,
	parseDogearLine, buildNewDogearLine, buildRolledLine, isSequenceBreak,
	resolveEntrySpec, suggestedNextToken,
	DogearIndex, DEFAULT_SETTINGS,
	addDays, dayOfWeek, daysBetween, bucket, rangeStartISO, buildHeatGrid, parseHeatConfig,
	durationDays, formatDuration, sortCompletions, filterCompletionsByType,
	renderDogearBlock, renderSeriesGlanceHeatmap,
} = C;

// calendarBlock reads window.moment for "today"; give it a fixed Sunday.
// requestAnimationFrame no-ops here (the glance heatmap uses it to pin scroll).
globalThis.window = { moment: () => ({ format: () => "2026-07-19" }), requestAnimationFrame: () => 0 };

let passed = 0, failed = 0;
function ok(name, fn) {
	try { fn(); passed++; console.log(`  ✓ ${name}`); }
	catch (e) { failed++; console.error(`  ✗ ${name}\n    ${e.message}`); process.exitCode = 1; }
}

const T = (id) => typeById(id, cloneMediaTypes(BUILTIN_MEDIA_TYPES));
const book = T("book"), show = T("show"), comic = T("comic"), manga = T("manga"), audio = T("audiobook"), course = T("course");

function mkSettings(extra = []) {
	return {
		gapThresholdMinutes: 120, sequenceWarningEnabled: true, warningEmoji: "🟡",
		insertTarget: "cursor", mediaTypes: cloneMediaTypes(BUILTIN_MEDIA_TYPES).concat(extra),
	};
}

// --- position helpers + grammar ---
ok("firstPosition linear/hier", () => {
	assert.deepEqual(firstPosition(book), [1]);
	assert.deepEqual(firstPosition(show), [1, 1]);
});
ok("formatToken affixes + padding", () => {
	assert.equal(formatToken(book, [123]), "p123");
	assert.equal(formatToken(show, [1, 6]), "S01E06");
	assert.equal(formatToken(comic, [45]), "#45");
	assert.equal(formatToken(audio, [12]), "ch12");
	assert.equal(formatToken(course, [3, 2]), "M03L02");
});
ok("successor increments last component", () => {
	assert.deepEqual(successor([145]), [146]);
	assert.deepEqual(successor([1, 6]), [1, 7]);
});
ok("isContiguous", () => {
	assert.equal(isContiguous([145], [146]), true);
	assert.equal(isContiguous([145], [147]), false);
	assert.equal(isContiguous([1, 6], [1, 7]), true);
	assert.equal(isContiguous([1, 6], [2, 1]), false); // cross major
});
ok("formatRange point vs span", () => {
	assert.equal(formatRange(book, { start: [120], end: [120] }), "p120");
	assert.equal(formatRange(book, { start: [120], end: [145] }), "p120-145");
	assert.equal(formatRange(show, { start: [1, 1], end: [1, 5] }), "S01E01-E05");
	assert.equal(formatRange(comic, { start: [45], end: [48] }), "#45-48");
});
ok("parseToken per type", () => {
	assert.deepEqual(parseToken(book, "p123"), [123]);
	assert.deepEqual(parseToken(show, "S01E06"), [1, 6]);
	assert.deepEqual(parseToken(show, "E06", [1, 3]), [1, 6]); // minor-only w/ ctx
	assert.equal(parseToken(show, "E06"), null); // minor-only w/o ctx
	assert.deepEqual(parseToken(manga, "c112"), [112]);
	assert.deepEqual(parseToken(audio, "ch12"), [12]);
	assert.equal(parseToken(audio, "c112"), null); // ch-prefix doesn't match c112
});
ok("parseRange forms + guards (R7)", () => {
	assert.deepEqual(parseRange(book, "p120-145"), { start: [120], end: [145] });
	assert.deepEqual(parseRange(audio, "ch12-15"), { start: [12], end: [15] }); // multi-char prefix
	assert.deepEqual(parseRange(audio, "ch12-ch15"), { start: [12], end: [15] });
	assert.deepEqual(parseRange(show, "S01E01-E05"), { start: [1, 1], end: [1, 5] });
	assert.deepEqual(parseRange(show, "S01E01-05"), { start: [1, 1], end: [1, 5] });
	assert.deepEqual(parseRange(show, "S01E01-S01E05"), { start: [1, 1], end: [1, 5] });
	assert.equal(parseRange(book, "p145-120"), null); // end < start
	assert.equal(parseRange(show, "S01E10-S02E02"), null); // cross major
});
ok("parseSpec point vs range", () => {
	assert.deepEqual(parseSpec(book, "p123"), { start: [123], end: [123] });
	assert.deepEqual(parseSpec(book, "p120-145"), { start: [120], end: [145] });
});

// --- line parsing ---
ok("parseDogearLine book range", () => {
	const p = parseDogearLine("- 21:14 🔖 [[Dune]] p120-145", mkSettings());
	assert.equal(p.typeId, "book");
	assert.equal(p.name, "Dune");
	assert.deepEqual(p.items[0].range, { start: [120], end: [145] });
	assert.equal(p.hasWarning, false);
});
ok("parseDogearLine show chain + warning strip (R8)", () => {
	const p = parseDogearLine("- 09:00 📺 [[The Bear]] S01E01-E03, E07 🟡", mkSettings());
	assert.equal(p.hasWarning, true);
	assert.equal(p.items.length, 2);
	assert.deepEqual(p.items[0].range, { start: [1, 1], end: [1, 3] });
	assert.deepEqual(p.items[1].range, { start: [1, 7], end: [1, 7] }); // E07 via ctx
});
ok("parseDogearLine rejects non-dogear + disabled type", () => {
	assert.equal(parseDogearLine("- 09:00 hello world", mkSettings()), null);
	const s = mkSettings();
	s.mediaTypes.find((t) => t.id === "show").enabled = false;
	assert.equal(parseDogearLine("- 09:00 📺 [[X]] S01E01", s), null);
});

// --- auto-roll ---
function roll(existingLine, type, spec, warn = false) {
	const parsed = parseDogearLine(existingLine, mkSettings());
	return buildRolledLine(parsed, type, spec, warn, "🟡");
}
ok("auto-roll extends contiguous point", () => {
	assert.equal(roll("- 09:00 📺 [[X]] S01E01", show, { start: [1, 2], end: [1, 2] }),
		"- 09:00 📺 [[X]] S01E01-E02");
});
ok("auto-roll extends an existing range", () => {
	assert.equal(roll("- 09:00 📺 [[X]] S01E01-E02", show, { start: [1, 3], end: [1, 3] }),
		"- 09:00 📺 [[X]] S01E01-E03");
});
ok("auto-roll appends on gap", () => {
	assert.equal(roll("- 09:00 📺 [[X]] S01E01-E03", show, { start: [1, 7], end: [1, 7] }),
		"- 09:00 📺 [[X]] S01E01-E03, E07");
});
ok("auto-roll appends across season (no merge)", () => {
	assert.equal(roll("- 09:00 📺 [[X]] S01E10", show, { start: [2, 1], end: [2, 1] }),
		"- 09:00 📺 [[X]] S01E10, S02E01");
});

// --- overlap / out-of-order merge (v0.3.0 bug fix: "use latest", not append) ---
ok("overlapsOrAdjacent core cases", () => {
	assert.equal(overlapsOrAdjacent({ start: [89], end: [89] }, { start: [89], end: [1000] }), true); // same-start overlap
	assert.equal(overlapsOrAdjacent({ start: [1], end: [3] }, { start: [4], end: [4] }), true);       // adjacent (touch)
	assert.equal(overlapsOrAdjacent({ start: [1], end: [3] }, { start: [7], end: [7] }), false);       // genuine gap
	assert.equal(overlapsOrAdjacent({ start: [50], end: [100] }, { start: [60], end: [70] }), true);   // contained
	assert.equal(overlapsOrAdjacent({ start: [1, 10], end: [1, 10] }, { start: [2, 1], end: [2, 1] }), false); // cross major
});
ok("mergeRanges takes the union (widest start, widest end)", () => {
	assert.deepEqual(mergeRanges({ start: [89], end: [89] }, { start: [89], end: [1000] }), { start: [89], end: [1000] });
	assert.deepEqual(mergeRanges({ start: [50], end: [100] }, { start: [60], end: [70] }), { start: [50], end: [100] }); // contained: unchanged
	assert.deepEqual(mergeRanges({ start: [50], end: [100] }, { start: [30], end: [60] }), { start: [30], end: [100] }); // extends backward start
});
ok("buildRolledLine merges overlapping re-entry (the p89 bug)", () => {
	assert.equal(roll("- 01:07 🔖 [[Dune]] p89", book, { start: [89], end: [1000] }),
		"- 01:07 🔖 [[Dune]] p89-1000"); // was "p89, p89-1000"
});
ok("buildRolledLine leaves a contained span unchanged", () => {
	assert.equal(roll("- 09:00 🔖 [[X]] p50-100", book, { start: [60], end: [70] }),
		"- 09:00 🔖 [[X]] p50-100");
});
ok("buildRolledLine merges a same-start re-entry", () => {
	assert.equal(roll("- 09:00 🔖 [[X]] p50-100", book, { start: [50], end: [70] }),
		"- 09:00 🔖 [[X]] p50-100");
});
ok("buildRolledLine still appends on a genuine forward gap", () => {
	assert.equal(roll("- 09:00 🔖 [[X]] p1-3", book, { start: [7], end: [7] }),
		"- 09:00 🔖 [[X]] p1-3, p7");
});

// --- sequence break (incl. GAP*) ---
const ptr = (end) => ({ position: { start: end, end } });
ok("isSequenceBreak core cases", () => {
	assert.equal(isSequenceBreak(ptr([1, 3]), [1, 4]), false); // contiguous
	assert.equal(isSequenceBreak(ptr([1, 3]), [1, 7]), true);  // skip
	assert.equal(isSequenceBreak(ptr([1, 7]), [1, 3]), true);  // backward
	assert.equal(isSequenceBreak(undefined, [1, 1]), false);
	assert.equal(isSequenceBreak(ptr([145]), [146]), false);
	assert.equal(isSequenceBreak(ptr([145]), [148]), true);
});
ok("isSequenceBreak cross-season never warns (R6/GAP*)", () => {
	assert.equal(isSequenceBreak(ptr([1, 10]), [2, 1]), false);
});

// --- suggested next ---
ok("suggestedNextToken", () => {
	assert.equal(suggestedNextToken(book, undefined), "p1");
	assert.equal(suggestedNextToken(show, undefined), "S01E01");
	assert.equal(suggestedNextToken(book, ptr([145])), "p146");
	assert.equal(suggestedNextToken(show, ptr([1, 6])), "S01E07");
});

// --- index MRU (incl. GAP†) ---
function mkEntry(name, typeId, end, date, time, lastLoggedAt, filePath, lineNumber = 0) {
	return { name, typeId, position: { start: end, end }, date, time, lastLoggedAt, filePath, lineNumber };
}
ok("getRecent orders by lastLoggedAt desc", () => {
	const idx = new DogearIndex({}, () => mkSettings());
	idx.setFileSeriesEntry(mkEntry("Alpha", "book", [10], "2026-07-19", "10:00", 1000, "f1.md"));
	idx.setFileSeriesEntry(mkEntry("Beta", "book", [20], "2026-07-19", "11:00", 2000, "f2.md"));
	assert.deepEqual(idx.getRecent().map((p) => p.name), ["Beta", "Alpha"]);
});
ok("backfill into old note still tops MRU (GAP† / AC14)", () => {
	const idx = new DogearIndex({}, () => mkSettings());
	idx.setFileSeriesEntry(mkEntry("Alpha", "show", [1, 5], "2026-07-19", "10:00", 1000, "recent.md"));
	idx.setFileSeriesEntry(mkEntry("Beta", "book", [20], "2026-07-19", "11:00", 2000, "f2.md"));
	// backfill Alpha into a 2020 note, but with a now-ish wall-clock stamp
	idx.setFileSeriesEntry(mkEntry("Alpha", "show", [1, 6], "2020-01-01", "09:00", 3000, "old.md"));
	assert.equal(idx.getRecent()[0].name, "Alpha");
});
ok("getPointer returns latest position", () => {
	const idx = new DogearIndex({}, () => mkSettings());
	idx.setFileSeriesEntry(mkEntry("Dune", "book", [145], "2026-07-19", "10:00", 1000, "f1.md"));
	assert.deepEqual(idx.getPointer("book", "Dune").position.end, [145]);
});

// --- ZWJ / multi-codepoint emoji custom type (codex #1) ---
ok("ZWJ-emoji custom type resolves", () => {
	const astro = { id: "space", label: "mission", emoji: "🧑‍🚀", family: "linear",
		affixes: { prefix: "m", pad: 0 }, builtin: false, enabled: true, schemaVersion: 1 };
	const s = mkSettings([astro]);
	assert.equal(resolveType("🧑‍🚀", s.mediaTypes).id, "space");
	const p = parseDogearLine("- 08:00 🧑‍🚀 [[Apollo]] m3-7", s);
	assert.equal(p.typeId, "space");
	assert.deepEqual(p.items[0].range, { start: [3], end: [7] });
});

// --- bullet-optional parsing + writeBullet rendering ---
ok("parses bullet and bulletless lines alike", () => {
	assert.ok(parseDogearLine("- 09:30 🔖 [[Dune]] p43-88", mkSettings()));
	const bare = parseDogearLine("09:30 🔖 [[Dune]] p43-88", mkSettings());
	assert.ok(bare);
	assert.equal(bare.bullet, "");
	assert.deepEqual(bare.items[0].range, { start: [43], end: [88] });
});
ok("buildNewDogearLine honors the bullet arg", () => {
	const spec = { start: [1], end: [1] };
	assert.equal(buildNewDogearLine({ bullet: "- ", time: "09:00", type: book, name: "X", spec, warning: false, warningEmoji: "🟡" }),
		"- 09:00 🔖 [[X]] p1");
	assert.equal(buildNewDogearLine({ bullet: "", time: "09:00", type: book, name: "X", spec, warning: false, warningEmoji: "🟡" }),
		"09:00 🔖 [[X]] p1");
});
ok("bulletless line round-trips", () => {
	const line = buildNewDogearLine({ bullet: "", time: "09:00", type: show, name: "X", spec: { start: [1, 1], end: [1, 3] }, warning: false, warningEmoji: "🟡" });
	const p = parseDogearLine(line, mkSettings());
	assert.equal(p.bullet, "");
	assert.deepEqual(p.items[0].range, { start: [1, 1], end: [1, 3] });
});

// --- inclusive expansion (progressive disclosure) ---
ok("inclusive expands a point from the pointer", () => {
	assert.deepEqual(resolveEntrySpec(book, "p88", ptr([42]), true), { start: [43], end: [88] });
});
ok("inclusive from first position when no pointer", () => {
	assert.deepEqual(resolveEntrySpec(book, "p42", undefined, true), { start: [1], end: [42] });
});
ok("non-inclusive logs the bare point", () => {
	assert.deepEqual(resolveEntrySpec(book, "p88", ptr([42]), false), { start: [88], end: [88] });
});
ok("explicit range always wins over inclusive", () => {
	assert.deepEqual(resolveEntrySpec(book, "p50-90", ptr([42]), true), { start: [50], end: [90] });
});
ok("inclusive works for opted-in episodes (binge catch-up)", () => {
	assert.deepEqual(resolveEntrySpec(show, "S01E06", ptr([1, 3]), true), { start: [1, 4], end: [1, 6] });
});
ok("inclusive can't expand backward or across a major", () => {
	assert.deepEqual(resolveEntrySpec(book, "p50", ptr([88]), true), { start: [50], end: [50] });
	assert.deepEqual(resolveEntrySpec(show, "S02E01", ptr([1, 10]), true), { start: [2, 1], end: [2, 1] });
});

// --- heatmap core (calendar block math) ---
ok("addDays / dayOfWeek / daysBetween across month + year bounds", () => {
	assert.equal(addDays("2026-07-19", 1), "2026-07-20");
	assert.equal(addDays("2026-07-31", 1), "2026-08-01");
	assert.equal(addDays("2026-01-01", -1), "2025-12-31");
	assert.equal(dayOfWeek("2026-07-19"), 0); // a Sunday
	assert.equal(dayOfWeek("2026-07-20"), 1);
	assert.equal(daysBetween("2026-07-01", "2026-07-19"), 18);
	assert.equal(daysBetween("2026-07-19", "2026-07-01"), -18);
});
ok("bucket thresholds 0/1-2/3-4/5-6/7+", () => {
	assert.deepEqual([0, 1, 2, 4, 6, 7, 20].map(bucket), [0, 1, 1, 2, 3, 4, 4]);
});
ok("rangeStartISO per range", () => {
	assert.equal(rangeStartISO("2026-07-19", "month", null), "2026-06-14"); // 5 weeks back
	assert.equal(rangeStartISO("2026-07-19", "year", null), "2025-07-20");  // 52 weeks back
	assert.equal(rangeStartISO("2026-07-19", "all", "2026-01-05"), "2026-01-05");
	assert.equal(rangeStartISO("2026-07-19", "all", null), "2026-07-19");   // no data => today
	assert.equal(rangeStartISO("2026-07-19", 30, null), "2026-06-19");      // numeric preset (30d)
	assert.equal(rangeStartISO("2026-07-19", 7, null), "2026-07-12");       // numeric preset (7d)
});
ok("buildHeatGrid: 7-row columns, Sunday-snapped start, future blanks, total", () => {
	const counts = new Map([["2026-07-17", 3], ["2026-07-19", 1], ["2099-01-01", 9]]);
	const g = buildHeatGrid(counts, "2026-07-19", "month"); // today is a Sunday
	assert.ok(g.weeks.every((col) => col.length === 7));
	assert.equal(dayOfWeek(g.startISO), 0);              // snapped to Sunday
	assert.equal(g.endISO, "2026-07-19");
	// last column: today (Sun) is the only real cell; Mon..Sat are future blanks (-1)
	const lastCol = g.weeks[g.weeks.length - 1];
	assert.equal(lastCol[0].key, "2026-07-19");
	assert.equal(lastCol[0].n, 1);
	assert.equal(lastCol[1].n, -1);
	assert.equal(g.total, 4); // 3 + 1; the far-future 9 sits past today, uncounted
});
ok("parseHeatConfig defaults + overrides", () => {
	assert.deepEqual(parseHeatConfig(""), { range: "month", view: "activity" });
	assert.deepEqual(parseHeatConfig("range: year"), { range: "year", view: "activity" });
	assert.deepEqual(parseHeatConfig("range: bogus"), { range: "month", view: "activity" }); // guarded
	const c = parseHeatConfig("view: completed\ntype: Book\nseries: [[Dune]]");
	assert.equal(c.view, "completed");
	assert.equal(c.type, "book");
	assert.equal(c.series, "Dune");
});

// --- completion core (lifetime + all-completed views) ---
ok("durationDays inclusive + reversed guard", () => {
	assert.equal(durationDays("2026-07-01", "2026-07-01"), 1);
	assert.equal(durationDays("2026-07-01", "2026-07-19"), 19);
	assert.equal(durationDays("2026-07-19", "2026-07-01"), 1); // reversed clamps to 1
});
ok("formatDuration buckets", () => {
	assert.equal(formatDuration(1), "1 day");
	assert.equal(formatDuration(5), "5 days");
	assert.equal(formatDuration(21), "3 weeks");
	assert.equal(formatDuration(90), "3 months");
	assert.equal(formatDuration(730), "2.0 years");
});
ok("sortCompletions newest-first + filterCompletionsByType", () => {
	const recs = [
		{ typeId: "book", name: "Dune", startDate: "2026-01-01", endDate: "2026-03-01" },
		{ typeId: "show", name: "The Bear", startDate: "2026-02-01", endDate: "2026-07-01" },
		{ typeId: "book", name: "Neuromancer", startDate: "2026-05-01", endDate: "2026-07-01" },
	];
	assert.deepEqual(sortCompletions(recs).map((r) => r.name), ["Neuromancer", "The Bear", "Dune"]);
	assert.deepEqual(filterCompletionsByType(recs, "book").map((r) => r.name), ["Dune", "Neuromancer"]);
	assert.equal(filterCompletionsByType(recs, undefined).length, 3);
});

// --- calendar block render smoke test (headless DOM mock) ---
// A minimal stand-in for Obsidian's augmented HTMLElement, enough to catch a
// bad method call or undefined access in the render path without a live vault.
class MockEl {
	constructor(tag = "div") {
		this.tag = tag; this.children = []; this.style = {}; this.attrs = {};
		this.classes = new Set(); this.text = "";
	}
	_child(tag, o = {}) {
		const c = new MockEl(tag);
		if (o.cls) c.classes.add(o.cls);
		if (o.text != null) c.text = o.text;
		this.children.push(c);
		return c;
	}
	createDiv(o) { return this._child("div", o); }
	createSpan(o) { return this._child("span", o); }
	createEl(tag, o) { return this._child(tag, o); }
	addClass(c) { this.classes.add(c); return this; }
	setAttr(k, v) { this.attrs[k] = v; return this; }
}
function countClass(el, cls, acc = { n: 0 }) {
	if (el.classes.has(cls)) acc.n++;
	for (const c of el.children) countClass(c, cls, acc);
	return acc.n;
}
function mkActivityEntry(name, typeId, end, date, time) {
	return { name, typeId, position: { start: end, end }, date, time, lastLoggedAt: 0, filePath: "f.md", lineNumber: 0 };
}
const fakeIndex = {
	_all: new Map([
		["2026-07-17", [mkActivityEntry("Dune", "book", [89], "2026-07-17", "10:00"), mkActivityEntry("The Bear", "show", [1, 2], "2026-07-17", "21:00")]],
		["2026-07-19", [mkActivityEntry("Dune", "book", [120], "2026-07-19", "09:00")]],
	]),
	getActivityByDay() { return this._all; },
	getSeriesActivity(typeId, name) {
		const out = new Map();
		for (const [day, es] of this._all) {
			const kept = es.filter((e) => e.typeId === typeId && e.name === name);
			if (kept.length) out.set(day, kept);
		}
		return out;
	},
	getSeriesActivityByName(name) {
		const out = new Map();
		for (const [day, es] of this._all) {
			const kept = es.filter((e) => e.name === name);
			if (kept.length) out.set(day, kept);
		}
		return out;
	},
	getPointer(typeId, name) {
		let best;
		for (const es of this._all.values()) for (const e of es) if (e.typeId === typeId && e.name === name) best = e;
		return best;
	},
};
const blockSettings = () => ({
	...mkSettings(),
	completions: { "book:dune": { typeId: "book", name: "Dune", startDate: "2026-07-10", endDate: "2026-07-19" } },
});

ok("renderDogearBlock activity view paints a grid + legend", () => {
	const el = new MockEl();
	renderDogearBlock(el, parseHeatConfig("range: month"), fakeIndex, blockSettings());
	// 5-week month window snapped to weeks => at least 6 columns * 7 = 42 cells, plus 5 legend swatches
	assert.ok(countClass(el, "dogear-heatmap-cell") >= 42 + 5);
	assert.ok(el.classes.has("dogear-heatmap"));
});
ok("renderDogearBlock completed view lists a table row", () => {
	const el = new MockEl();
	renderDogearBlock(el, parseHeatConfig("view: completed"), fakeIndex, blockSettings());
	assert.equal(countClass(el, "dogear-completed-table"), 1);
});
ok("renderDogearBlock series view shows lifetime + heatmap", () => {
	const el = new MockEl();
	renderDogearBlock(el, parseHeatConfig("series: [[Dune]]\nrange: all"), fakeIndex, blockSettings());
	assert.equal(countClass(el, "dogear-series-lifetime"), 1);
	assert.ok(countClass(el, "dogear-heatmap-cell") > 0);
});
ok("renderDogearBlock series view handles an unknown series", () => {
	const el = new MockEl();
	renderDogearBlock(el, parseHeatConfig("series: [[Nonexistent]]"), fakeIndex, blockSettings());
	assert.equal(countClass(el, "dogear-heatmap-empty"), 1);
});
ok("renderSeriesGlanceHeatmap paints a grid (log-modal history strip)", () => {
	const el = new MockEl();
	renderSeriesGlanceHeatmap(el, fakeIndex.getSeriesActivity("book", "Dune"), blockSettings(), "year");
	assert.ok(countClass(el, "dogear-heatmap-cell") > 0);
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
