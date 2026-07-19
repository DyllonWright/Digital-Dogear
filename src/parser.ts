import {
	firstPosition,
	formatChainTokens,
	formatRange,
	isContiguous,
	lastComponent,
	mergeRanges,
	overlapsOrAdjacent,
	parseSpec,
	positionsEqual,
	resolveType,
	sameMajor,
	successor,
} from "./mediaTypes";
import {
	DigitalDogearSettings,
	DogearChainItem,
	MediaType,
	ParsedDogearLine,
	PointerEntry,
	Position,
	RangeSpec,
} from "./types";

// optional bullet, time, emoji token, [[name]], rest-of-line (chain spec + optional warning)
// The "- " is optional so bare-timestamp journal lines parse the same as bulleted ones.
const LINE_RE = /^(\s*(?:-\s*)?)(\d{1,2}:\d{2})\s+(\S+)\s+\[\[([^\]]+)\]\]\s+([^\n]*?)\s*$/;

export function parseDogearLine(
	line: string,
	settings: DigitalDogearSettings
): ParsedDogearLine | null {
	const match = LINE_RE.exec(line);
	if (!match) return null;

	const [, bullet, time, emojiToken, name, restRaw] = match;
	const type = resolveType(emojiToken, settings.mediaTypes);
	if (!type) return null;

	let rest = restRaw.trim();
	let hasWarning = false;
	const warningEmoji = settings.warningEmoji;
	if (rest.endsWith(warningEmoji)) {
		hasWarning = true;
		rest = rest.slice(0, rest.length - warningEmoji.length).trim();
	}
	if (!rest) return null;

	const tokens = rest.split(",").map((t) => t.trim()).filter((t) => t.length > 0);
	const items: DogearChainItem[] = [];
	let ctx: Position | undefined;
	for (const token of tokens) {
		const range = parseSpec(type, token, ctx);
		if (!range) return null;
		items.push({ raw: token, range });
		ctx = range.end; // chained minor-only tokens resolve their major from here
	}
	if (items.length === 0) return null;

	return { raw: line, bullet, time, typeId: type.id, name, items, hasWarning };
}

export function findDogearLines(
	content: string,
	settings: DigitalDogearSettings
): { lineNumber: number; parsed: ParsedDogearLine }[] {
	const lines = content.split("\n");
	const results: { lineNumber: number; parsed: ParsedDogearLine }[] = [];
	for (let i = 0; i < lines.length; i++) {
		const parsed = parseDogearLine(lines[i], settings);
		if (parsed) results.push({ lineNumber: i, parsed });
	}
	return results;
}

function renderLine(
	bullet: string,
	time: string,
	emoji: string,
	name: string,
	tokens: string[],
	warning: boolean,
	warningEmoji: string
): string {
	const base = `${bullet}${time} ${emoji} [[${name}]] ${tokens.join(", ")}`;
	return warning ? `${base} ${warningEmoji}` : base;
}

export function buildNewDogearLine(opts: {
	bullet: string;
	time: string;
	type: MediaType;
	name: string;
	spec: RangeSpec;
	warning: boolean;
	warningEmoji: string;
}): string {
	const tokens = formatChainTokens(opts.type, [opts.spec]);
	return renderLine(opts.bullet, opts.time, opts.type.emoji, opts.name, tokens, opts.warning, opts.warningEmoji);
}

/**
 * Turn what the user typed into the span to log, applying inclusive expansion.
 *   - an explicit range in the text ("p50-90") always wins.
 *   - a single point + inclusive + a forward move within the same major expands
 *     from just-past-the-pointer to the point ("p88" at pointer p42 => p43-88;
 *     first-ever entry expands from the type's first position => p1-88).
 *   - otherwise the point stands alone.
 */
export function resolveEntrySpec(
	type: MediaType,
	enteredText: string,
	pointer: PointerEntry | undefined,
	inclusive: boolean
): RangeSpec | null {
	const ctx = pointer?.position.end;
	const spec = parseSpec(type, enteredText, ctx);
	if (!spec) return null;
	if (!inclusive) return spec;
	if (!positionsEqual(spec.start, spec.end)) return spec; // explicit range wins
	const end = spec.end;
	const start = pointer ? successor(pointer.position.end) : firstPosition(type);
	if (sameMajor(start, end) && lastComponent(end) >= lastComponent(start)) {
		return { start, end };
	}
	return spec; // backward or cross-major — can't expand, log the point
}

/**
 * Chain a new span onto an existing line. If the new span overlaps or touches the
 * last token (same major), merge them into one range covering both — auto-roll of a
 * contiguous sitting AND clean-up of an overlapping/out-of-order re-entry both fall
 * out of this ("use latest": p89 then p89-1000 => p89-1000, not "p89, p89-1000").
 * Only a genuine forward gap or a new major appends a fresh comma token. Operates on
 * the PARSED items (warning already stripped, R8).
 */
export function buildRolledLine(
	parsed: ParsedDogearLine,
	type: MediaType,
	newSpec: RangeSpec,
	warning: boolean,
	warningEmoji: string
): string {
	const items = parsed.items.map((i) => ({ ...i, range: { ...i.range } }));
	const last = items[items.length - 1];

	if (last && overlapsOrAdjacent(last.range, newSpec)) {
		last.range = mergeRanges(last.range, newSpec);
	} else {
		items.push({ raw: "", range: newSpec });
	}

	const tokens = formatChainTokens(type, items.map((i) => i.range));
	return renderLine(parsed.bullet, parsed.time, type.emoji, parsed.name, tokens, warning, warningEmoji);
}

/**
 * A sequence break = the new span does not immediately follow the pointer within
 * the same major. Crossing a major boundary (season/module change) is NOT a break
 * (preserves v0.1.0 behavior — decision R6). Backward or skipped = break.
 */
export function isSequenceBreak(
	pointerEntry: PointerEntry | undefined,
	newStart: Position
): boolean {
	if (!pointerEntry) return false;
	const pointerEnd = pointerEntry.position.end;
	if (pointerEnd.length !== newStart.length) return false;
	if (!sameMajor(pointerEnd, newStart)) return false;
	return !isContiguous(pointerEnd, newStart);
}

/** The suggested next token for a series: successor of the pointer's end. */
export function suggestedNextToken(type: MediaType, pointer: PointerEntry | undefined): string {
	const next = pointer ? successor(pointer.position.end) : firstPosition(type);
	return formatRange(type, { start: next, end: next });
}

// re-exports so call sites import position/format helpers from one place
export { formatRange, lastComponent };
