/**
 * The contribution-graph math, kept Obsidian-free so Node can test it. The DOM
 * rendering (squares, hover, legend) lives in calendarBlock.ts; this file only
 * turns a per-day count map into a GitHub-style week grid, and parses the block
 * config. All dates read as ISO "YYYY-MM-DD" strings and compare lexicographically.
 */

export type HeatRange = "month" | "year" | "all";
export type HeatView = "activity" | "completed";

export interface HeatConfig {
	range: HeatRange;
	view: HeatView;
	/** filter to one media type id (e.g. "book") — activity + completed views */
	type?: string;
	/** filter to one series name (a `series: [[Dune]]` block) */
	series?: string;
}

/** One square. `n < 0` marks a future day past the grid's end (rendered blank). */
export interface HeatCell {
	key: string;
	n: number;
}

export interface HeatGrid {
	weeks: HeatCell[][];
	total: number;
	startISO: string;
	endISO: string;
}

// --- date helpers (UTC so no timezone drift; ISO strings in, ISO strings out) ---

function pad2(n: number): string {
	return n < 10 ? "0" + n : String(n);
}

function isoToUTC(iso: string): number {
	const [y, m, d] = iso.split("-").map((s) => parseInt(s, 10));
	return Date.UTC(y, m - 1, d);
}

function utcToISO(ms: number): string {
	const d = new Date(ms);
	return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

export function addDays(iso: string, n: number): string {
	return utcToISO(isoToUTC(iso) + n * 86400000);
}

/** 0 = Sunday … 6 = Saturday. */
export function dayOfWeek(iso: string): number {
	return new Date(isoToUTC(iso)).getUTCDay();
}

/** Signed whole-day gap from `aISO` to `bISO` (b - a); negative if b precedes a. */
export function daysBetween(aISO: string, bISO: string): number {
	return Math.round((isoToUTC(bISO) - isoToUTC(aISO)) / 86400000);
}

/** Colour bucket for a day's count: 0 / 1-2 / 3-4 / 5-6 / 7+. */
export function bucket(n: number): number {
	return n <= 0 ? 0 : n <= 2 ? 1 : n <= 4 ? 2 : n <= 6 ? 3 : 4;
}

/** A window: a named preset, or a raw number of days back from today. */
export type HeatSpan = HeatRange | number;

/** The first day the grid should cover, before snapping to a week boundary. */
export function rangeStartISO(todayISO: string, range: HeatSpan, earliestISO: string | null): string {
	if (typeof range === "number") return addDays(todayISO, -range);
	if (range === "all") return earliestISO ?? todayISO;
	const weeks = range === "year" ? 52 : 5; // month => a compact ~6-week strip
	return addDays(todayISO, -weeks * 7);
}

/**
 * Build the week-column grid ending on `todayISO`. Columns run left→right, each a
 * Sunday→Saturday run of 7 cells; days past today read `n = -1` (blank). Leading
 * days before the window simply read 0. `total` sums real (n>0) counts.
 */
export function buildHeatGrid(
	counts: Map<string, number>,
	todayISO: string,
	range: HeatSpan
): HeatGrid {
	let earliest: string | null = null;
	for (const k of counts.keys()) if (earliest === null || k < earliest) earliest = k;

	const rawStart = rangeStartISO(todayISO, range, earliest);
	const startISO = addDays(rawStart, -dayOfWeek(rawStart)); // snap back to Sunday

	const weeks: HeatCell[][] = [];
	let total = 0;
	let colStart = startISO;
	while (colStart <= todayISO) {
		const col: HeatCell[] = [];
		for (let d = 0; d < 7; d++) {
			const key = addDays(colStart, d);
			const n = key > todayISO ? -1 : counts.get(key) ?? 0;
			if (n > 0) total += n;
			col.push({ key, n });
		}
		weeks.push(col);
		colStart = addDays(colStart, 7);
	}
	return { weeks, total, startISO, endISO: todayISO };
}

/**
 * Parse a `dd` / `digital-dogear` block body. A tiny `key: value` reader (no
 * Obsidian parseYaml dependency, so it stays testable): `range:`, `view:`,
 * `type:`, `series:` (wikilink brackets stripped). Unknown keys ignored.
 */
export function parseHeatConfig(source: string): HeatConfig {
	const cfg: HeatConfig = { range: "month", view: "activity" };
	for (const line of source.split("\n")) {
		const m = /^\s*([A-Za-z_-]+)\s*:\s*(.+?)\s*$/.exec(line);
		if (!m) continue;
		const key = m[1].toLowerCase();
		const val = m[2].trim();
		if (key === "range" && (val === "month" || val === "year" || val === "all")) {
			cfg.range = val;
		} else if (key === "view" && (val === "activity" || val === "completed")) {
			cfg.view = val;
		} else if (key === "type") {
			cfg.type = val.toLowerCase();
		} else if (key === "series") {
			cfg.series = val.replace(/^\[\[/, "").replace(/\]\]$/, "").trim();
		}
	}
	return cfg;
}
