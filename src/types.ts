import { BUILTIN_MEDIA_TYPES, cloneMediaTypes } from "./mediaTypes";
import type { CompletionRecord } from "./completion";

export type GrammarFamily = "linear" | "hierarchical";

export type InsertTarget = "cursor" | "daily-note";

/**
 * A position within a work.
 *   linear       => [n]            e.g. page 123      => [123]
 *   hierarchical => [major, minor] e.g. S01E06        => [1, 6]
 * Never index this array at a call site — use the helpers in mediaTypes.ts
 * (lastComponent, successor, isContiguous). The tuple shape stays encapsulated.
 */
export type Position = readonly number[];

/** A logged span. A single point has `start` deep-equal to `end`. */
export interface RangeSpec {
	start: Position;
	end: Position;
}

export interface MediaTypeAffixes {
	/** linear prefix, e.g. "p" => p123, "#" => #45, "ch" => ch12 */
	prefix?: string;
	/** hierarchical major affix, e.g. "S" => S01 */
	major?: string;
	/** hierarchical minor affix, e.g. "E" => E06 */
	minor?: string;
	/** zero-pad width per numeric component (0 = no padding; pages 0, episodes 2) */
	pad: number;
}

export interface MediaType {
	/** stable key: "show", "book", or a user slug. Survives emoji/label edits. */
	id: string;
	/** unit noun shown in the UI: "page", "episode", "chapter", "issue", "lesson" */
	label: string;
	/** the marker that tags a line's type AND marks it as a dogear at all */
	emoji: string;
	family: GrammarFamily;
	affixes: MediaTypeAffixes;
	/** false for user-defined types (built-ins are toggled off, never deleted) */
	builtin: boolean;
	/** false => hidden from picker and its emoji stops resolving lines */
	enabled: boolean;
	/**
	 * When you log a single position, expand it into a range from where you last
	 * were (a page number means "I read up to here"). Linear types (pages,
	 * chapters, issues) default true; hierarchical ones (episodes) default false —
	 * you watch episodes one at a time. Toggled per entry in the log modal.
	 */
	inclusiveByDefault: boolean;
	/** grammar-definition version; lets a future grammar fix reinterpret old defs */
	schemaVersion: number;
}

export interface DigitalDogearSettings {
	gapThresholdMinutes: number;
	sequenceWarningEnabled: boolean;
	warningEmoji: string;
	insertTarget: InsertTarget;
	mediaTypes: MediaType[];
	/** prefix new lines with "- " (a markdown bullet). Off => bare "HH:MM …". */
	writeBullet: boolean;
	/** completed contents keyed by seriesKey (`typeId:name`) — start→end lifetime. */
	completions: Record<string, CompletionRecord>;
}

export const DEFAULT_SETTINGS: DigitalDogearSettings = {
	gapThresholdMinutes: 120,
	sequenceWarningEnabled: true,
	warningEmoji: "⛓️‍💥", // broken-chain: an out-of-order (sequence-break) entry
	insertTarget: "cursor",
	// loadSettings() always reassigns this to a fresh clone (or the loaded array),
	// so DEFAULT's array is never handed to a live, mutated settings object.
	mediaTypes: cloneMediaTypes(BUILTIN_MEDIA_TYPES),
	writeBullet: true,
	completions: {},
};

export interface DogearChainItem {
	/** the canonical token text, e.g. "p120-145", "S01E01-E03", "E07" */
	raw: string;
	/** the span this token represents */
	range: RangeSpec;
}

export interface ParsedDogearLine {
	raw: string;
	bullet: string;
	time: string;
	typeId: string;
	name: string;
	items: DogearChainItem[];
	hasWarning: boolean;
}

export interface PointerEntry {
	name: string;
	typeId: string;
	/** most-recent logged span for this series; pointer position = range.end */
	position: RangeSpec;
	date: string;
	time: string;
	/** wall-clock epoch ms set at insert time — the MRU sort key (decision R2) */
	lastLoggedAt: number;
	filePath: string;
	lineNumber: number;
}
