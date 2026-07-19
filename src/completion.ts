/**
 * Completion tracking — the "gamify engaging with content" layer. A completion
 * records that a series ran from a start date (its first dogear) to an end date
 * (the day you marked it done). Records live in data.json (a `completions` map
 * keyed by seriesKey); this module holds the Obsidian-free shaping + date math so
 * Node can test it. Views (lifetime, all-completed, per-content heatmap) read these.
 */

import { daysBetween } from "./heatmap";

export interface CompletionRecord {
	typeId: string;
	name: string;
	/** ISO YYYY-MM-DD of the earliest dogear for this series (its start) */
	startDate: string;
	/** ISO YYYY-MM-DD the series got marked complete */
	endDate: string;
}

/** Inclusive day span start→end (same day = 1 day). Guards a reversed pair at 1. */
export function durationDays(startISO: string, endISO: string): number {
	return Math.max(1, daysBetween(startISO, endISO) + 1);
}

/** Human duration: "1 day", "12 days", "3 weeks", "5 months", "2 years". */
export function formatDuration(days: number): string {
	if (days <= 1) return "1 day";
	if (days < 14) return `${days} days`;
	if (days < 61) return `${Math.round(days / 7)} weeks`;
	if (days < 730) return `${Math.round(days / 30)} months`;
	return `${(days / 365).toFixed(1)} years`;
}

/** Completed contents newest-first (by endDate, then name). */
export function sortCompletions(recs: readonly CompletionRecord[]): CompletionRecord[] {
	return recs.slice().sort((a, b) => {
		if (a.endDate !== b.endDate) return a.endDate > b.endDate ? -1 : 1;
		return a.name.localeCompare(b.name);
	});
}

/** Filter to one media type id; an undefined/empty filter passes everything. */
export function filterCompletionsByType(
	recs: readonly CompletionRecord[],
	typeId?: string
): CompletionRecord[] {
	if (!typeId) return recs.slice();
	return recs.filter((r) => r.typeId === typeId);
}
