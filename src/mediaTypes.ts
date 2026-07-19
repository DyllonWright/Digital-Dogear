import type { MediaType, Position, RangeSpec } from "./types";

export const CURRENT_SCHEMA_VERSION = 1;

/**
 * Built-in media types. Show and book are the original two; the rest ship as
 * data now that the grammar is generic. A user-defined type is the same struct
 * with `builtin: false` (authoring UI lands in v0.2.1).
 *
 *   linear       => one incrementing number   (page, issue, chapter)
 *   hierarchical => major.minor               (season.episode, module.lesson)
 */
export const BUILTIN_MEDIA_TYPES: readonly MediaType[] = [
	{ id: "book",      label: "page",    emoji: "🔖", family: "linear",       affixes: { prefix: "p",  pad: 0 }, builtin: true, enabled: true, inclusiveByDefault: true,  schemaVersion: 1 },
	{ id: "show",      label: "episode", emoji: "📺", family: "hierarchical", affixes: { major: "S", minor: "E", pad: 2 }, builtin: true, enabled: true, inclusiveByDefault: false, schemaVersion: 1 },
	{ id: "podcast",   label: "episode", emoji: "🎙️", family: "hierarchical", affixes: { major: "S", minor: "E", pad: 2 }, builtin: true, enabled: true, inclusiveByDefault: false, schemaVersion: 1 },
	{ id: "comic",     label: "issue",   emoji: "💥", family: "linear",       affixes: { prefix: "#",  pad: 0 }, builtin: true, enabled: true, inclusiveByDefault: true,  schemaVersion: 1 },
	{ id: "manga",     label: "chapter", emoji: "📖", family: "linear",       affixes: { prefix: "c",  pad: 0 }, builtin: true, enabled: true, inclusiveByDefault: true,  schemaVersion: 1 },
	{ id: "audiobook", label: "chapter", emoji: "🎧", family: "linear",       affixes: { prefix: "ch", pad: 0 }, builtin: true, enabled: true, inclusiveByDefault: true,  schemaVersion: 1 },
	{ id: "course",    label: "lesson",  emoji: "🎓", family: "hierarchical", affixes: { major: "M", minor: "L", pad: 2 }, builtin: true, enabled: true, inclusiveByDefault: false, schemaVersion: 1 },
];

export function cloneMediaTypes(types: readonly MediaType[]): MediaType[] {
	return types.map((t) => ({ ...t, affixes: { ...t.affixes } }));
}

// ---------------------------------------------------------------------------
// Position helpers — the ONLY place the number[] tuple gets indexed.
// ---------------------------------------------------------------------------

export function lastComponent(p: Position): number {
	return p[p.length - 1];
}

/** Increment the last component: [145] => [146]; [1,6] => [1,7]. */
export function successor(p: Position): Position {
	const next = p.slice();
	next[next.length - 1] = next[next.length - 1] + 1;
	return next;
}

export function positionsEqual(a: Position, b: Position): boolean {
	if (a.length !== b.length) return false;
	for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
	return true;
}

/** Same leading components (share season/major); ignores the last component. */
export function sameMajor(a: Position, b: Position): boolean {
	if (a.length !== b.length) return false;
	for (let i = 0; i < a.length - 1; i++) if (a[i] !== b[i]) return false;
	return true;
}

/** `b` immediately follows `a`: same leading components AND b.last === a.last + 1. */
export function isContiguous(a: Position, b: Position): boolean {
	return sameMajor(a, b) && lastComponent(b) === lastComponent(a) + 1;
}

/**
 * Two spans in the same major overlap or touch, so one range covers both.
 * "Touch" includes adjacency (a ends at 3, b starts at 4) AND overlap/same-start
 * (a covers 89, b covers 89-1000). A genuine forward gap (a ends at 3, b starts
 * at 7) or a different major returns false, so the caller appends instead of merging.
 */
export function overlapsOrAdjacent(a: RangeSpec, b: RangeSpec): boolean {
	if (!sameMajor(a.start, b.start)) return false;
	const aStart = lastComponent(a.start), aEnd = lastComponent(a.end);
	const bStart = lastComponent(b.start), bEnd = lastComponent(b.end);
	return bStart <= aEnd + 1 && bEnd >= aStart - 1;
}

/** Union of two mergeable spans (same major): widest start, widest end. */
export function mergeRanges(a: RangeSpec, b: RangeSpec): RangeSpec {
	const start = lastComponent(a.start) <= lastComponent(b.start) ? a.start : b.start;
	const end = lastComponent(a.end) >= lastComponent(b.end) ? a.end : b.end;
	return { start, end };
}

// ---------------------------------------------------------------------------
// Token grammar — parse/format driven by a MediaType's family + affixes.
// ---------------------------------------------------------------------------

function escapeRegex(s: string): string {
	return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function pad(n: number, width: number): string {
	const s = String(n);
	return s.length >= width ? s : "0".repeat(width - s.length) + s;
}

/** The starting position for a series with no pointer yet. */
export function firstPosition(type: MediaType): Position {
	return type.family === "linear" ? [1] : [1, 1];
}

export function formatToken(type: MediaType, pos: Position): string {
	const { affixes: a } = type;
	if (type.family === "linear") {
		return `${a.prefix ?? ""}${pad(pos[0], a.pad)}`;
	}
	return `${a.major ?? ""}${pad(pos[0], a.pad)}${a.minor ?? ""}${pad(pos[1], a.pad)}`;
}

/** Canonical range token: point => single token; span => "start-shortEnd". */
export function formatRange(type: MediaType, r: RangeSpec): string {
	if (positionsEqual(r.start, r.end)) return formatToken(type, r.start);
	const a = type.affixes;
	const shortEnd =
		type.family === "linear"
			? pad(lastComponent(r.end), a.pad)
			: `${a.minor ?? ""}${pad(lastComponent(r.end), a.pad)}`;
	return `${formatToken(type, r.start)}-${shortEnd}`;
}

/**
 * Render a chain of spans to tokens the way a human writes them: the first
 * hierarchical token is full (S01E01-E03); same-season continuations drop the
 * major (E07, E05-E08); a new season restores the full form (S02E01). Linear
 * types always render full (p120-145). Inverse of parseDogearLine's ctx walk.
 */
export function formatChainTokens(type: MediaType, ranges: readonly RangeSpec[]): string[] {
	if (type.family === "linear") return ranges.map((r) => formatRange(type, r));
	const minor = type.affixes.minor ?? "";
	const out: string[] = [];
	let major: number | null = null;
	for (const r of ranges) {
		if (major === r.start[0]) {
			out.push(
				positionsEqual(r.start, r.end)
					? `${minor}${pad(lastComponent(r.end), type.affixes.pad)}`
					: `${minor}${pad(r.start[1], type.affixes.pad)}-${minor}${pad(r.end[1], type.affixes.pad)}`
			);
		} else {
			out.push(formatRange(type, r));
		}
		major = r.end[0];
	}
	return out;
}

/**
 * Parse one point token to a Position, or null.
 *   linear: prefix + digits           (p123, #45, ch12)
 *   hierarchical: full  (S01E06) OR minor-only (E06) with ctx providing the major
 */
export function parseToken(type: MediaType, raw: string, ctx?: Position): Position | null {
	const s = raw.trim();
	const a = type.affixes;
	if (type.family === "linear") {
		const m = new RegExp(`^${escapeRegex(a.prefix ?? "")}(\\d+)$`, "i").exec(s);
		return m ? [parseInt(m[1], 10)] : null;
	}
	const full = new RegExp(`^${escapeRegex(a.major ?? "")}(\\d+)${escapeRegex(a.minor ?? "")}(\\d+)$`, "i").exec(s);
	if (full) return [parseInt(full[1], 10), parseInt(full[2], 10)];
	const minorOnly = new RegExp(`^${escapeRegex(a.minor ?? "")}(\\d+)$`, "i").exec(s);
	if (minorOnly && ctx) return [ctx[0], parseInt(minorOnly[1], 10)];
	return null;
}

/**
 * Parse the end side of a range relative to `start`. Precedence (decision R7):
 *   linear:       "145" or "p145" (prefix optional)
 *   hierarchical: full "S01E05" | minor-affix "E05" | bare minor "05"
 */
function parseRangeEnd(type: MediaType, raw: string, start: Position): Position | null {
	const s = raw.trim();
	const a = type.affixes;
	if (type.family === "linear") {
		// whole prefix optional on the range end ("ch12-15" or "ch12-ch15")
		const m = new RegExp(`^(?:${escapeRegex(a.prefix ?? "")})?(\\d+)$`, "i").exec(s);
		return m ? [parseInt(m[1], 10)] : null;
	}
	const full = parseToken(type, s);
	if (full) return full;
	const minorAffix = new RegExp(`^${escapeRegex(a.minor ?? "")}(\\d+)$`, "i").exec(s);
	if (minorAffix) return [start[0], parseInt(minorAffix[1], 10)];
	const bare = /^(\d+)$/.exec(s);
	if (bare) return [start[0], parseInt(bare[1], 10)];
	return null;
}

/** Parse "start-end" into a validated RangeSpec, or null. */
export function parseRange(type: MediaType, raw: string, ctx?: Position): RangeSpec | null {
	const s = raw.trim();
	const dash = s.indexOf("-");
	if (dash === -1) return null;
	const start = parseToken(type, s.slice(0, dash), ctx);
	if (!start) return null;
	const end = parseRangeEnd(type, s.slice(dash + 1), start);
	if (!end) return null;
	// same major, and end at or after start
	if (!sameMajor(start, end)) return null;
	if (lastComponent(end) < lastComponent(start)) return null;
	return { start, end };
}

/** Parse a token as either a range or a single point, whichever matches. */
export function parseSpec(type: MediaType, raw: string, ctx?: Position): RangeSpec | null {
	const s = raw.trim();
	if (s.includes("-")) return parseRange(type, s, ctx);
	const p = parseToken(type, s, ctx);
	return p ? { start: p, end: p } : null;
}

/** Resolve a line's emoji to its enabled MediaType, or undefined. */
export function resolveType(emoji: string, types: readonly MediaType[]): MediaType | undefined {
	return types.find((t) => t.enabled && t.emoji === emoji);
}

export function typeById(id: string, types: readonly MediaType[]): MediaType | undefined {
	return types.find((t) => t.id === id);
}
