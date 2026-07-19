/**
 * The `dd` / `digital-dogear` code-block renderer. Reads the plugin's live index
 * and settings and paints a GitHub-style contribution heatmap natively (no
 * Dataview). Three shapes, chosen by the block config (parsed in heatmap.ts):
 *   - default            => vault-wide activity heatmap (range: month|year|all)
 *   - view: completed    => a table of completed contents (filter by type)
 *   - series: [[Name]]   => one series' lifetime line + its own heatmap
 * All the date/bucket math lives in the Obsidian-free heatmap.ts; this file only
 * turns the result into DOM, plus per-day hover that lists that day's entries.
 */

import { DogearIndex } from "./dogearIndex";
import { formatRange, typeById } from "./mediaTypes";
import { HeatConfig, HeatGrid, HeatSpan, bucket, buildHeatGrid } from "./heatmap";
import { CompletionRecord, durationDays, filterCompletionsByType, formatDuration, sortCompletions } from "./completion";
import { DigitalDogearSettings, MediaType, PointerEntry } from "./types";

declare const window: Window & { moment: (...args: unknown[]) => { format(fmt: string): string } };

// GitHub-ish greens; the empty bucket borrows a theme var so it reads in either mode.
const BUCKET_COLORS = ["var(--background-modifier-border)", "#9be9a8", "#40c463", "#30a14e", "#216e39"];

function todayISO(): string {
	return window.moment().format("YYYY-MM-DD");
}

/** "🔖 Dune p89" for one entry — the emoji/label come from the type registry. */
function describeEntry(entry: PointerEntry, settings: DigitalDogearSettings): string {
	const type = typeById(entry.typeId, settings.mediaTypes);
	const emoji = type ? type.emoji : "•";
	const pos = type ? formatRange(type, entry.position) : "";
	return `${emoji} ${entry.name}${pos ? " " + pos : ""}`;
}

/** One day's tooltip: the date, a count, then a line per entry (native title). */
function dayTooltip(dateISO: string, entries: PointerEntry[], settings: DigitalDogearSettings): string {
	if (entries.length === 0) return `${dateISO}: no dogears`;
	const head = `${dateISO}: ${entries.length} dogear${entries.length === 1 ? "" : "s"}`;
	const lines = entries
		.slice()
		.sort((a, b) => a.time.localeCompare(b.time))
		.map((e) => `  ${e.time}  ${describeEntry(e, settings)}`);
	return [head, ...lines].join("\n");
}

/** Paint the week-column grid; `entriesByDay` drives the per-square hover.
 *  Returns the horizontal-scroll wrapper so callers can pin it to a given end. */
function renderGrid(
	parent: HTMLElement,
	grid: HeatGrid,
	entriesByDay: Map<string, PointerEntry[]>,
	settings: DigitalDogearSettings
): HTMLElement {
	const wrap = parent.createDiv({ cls: "dogear-heatmap-scroll" });
	const gridEl = wrap.createDiv({ cls: "dogear-heatmap-grid" });
	for (const col of grid.weeks) {
		for (const cell of col) {
			const box = gridEl.createDiv({ cls: "dogear-heatmap-cell" });
			if (cell.n < 0) {
				box.addClass("dogear-heatmap-cell--blank");
				continue;
			}
			box.style.background = BUCKET_COLORS[bucket(cell.n)];
			box.setAttr("title", dayTooltip(cell.key, entriesByDay.get(cell.key) ?? [], settings));
		}
	}
	return wrap;
}

function renderLegend(parent: HTMLElement, total: number): void {
	const legend = parent.createDiv({ cls: "dogear-heatmap-legend" });
	legend.createSpan({ text: `${total} dogear${total === 1 ? "" : "s"} logged` });
	legend.createSpan({ text: "less", cls: "dogear-heatmap-legend-label" });
	for (const c of BUCKET_COLORS) {
		const s = legend.createDiv({ cls: "dogear-heatmap-cell" });
		s.style.background = c;
	}
	legend.createSpan({ text: "more", cls: "dogear-heatmap-legend-label" });
}

/** Count entries per day, optionally filtered to one media type. */
function countsFrom(byDay: Map<string, PointerEntry[]>, typeFilter?: string): Map<string, number> {
	const counts = new Map<string, number>();
	for (const [day, entries] of byDay) {
		const n = typeFilter ? entries.filter((e) => e.typeId === typeFilter).length : entries.length;
		if (n > 0) counts.set(day, n);
	}
	return counts;
}

// --- the three block shapes ---------------------------------------------------

function renderActivity(
	el: HTMLElement,
	cfg: HeatConfig,
	index: DogearIndex,
	settings: DigitalDogearSettings
): void {
	const byDay = index.getActivityByDay();
	const counts = countsFrom(byDay, cfg.type);
	const grid = buildHeatGrid(counts, todayISO(), cfg.range);
	const title = cfg.type
		? `Dogear activity — ${cfg.type}`
		: "Dogear activity";
	el.createDiv({ text: title, cls: "dogear-heatmap-title" });
	renderGrid(el, grid, cfg.type ? filterByType(byDay, cfg.type) : byDay, settings);
	renderLegend(el, grid.total);
}

function filterByType(byDay: Map<string, PointerEntry[]>, typeFilter: string): Map<string, PointerEntry[]> {
	const out = new Map<string, PointerEntry[]>();
	for (const [day, entries] of byDay) {
		const kept = entries.filter((e) => e.typeId === typeFilter);
		if (kept.length) out.set(day, kept);
	}
	return out;
}

function renderCompleted(
	el: HTMLElement,
	cfg: HeatConfig,
	index: DogearIndex,
	settings: DigitalDogearSettings
): void {
	el.createDiv({ text: "Completed", cls: "dogear-heatmap-title" });
	const completions: Record<string, CompletionRecord> = settings.completions ?? {};
	const recs = sortCompletions(filterCompletionsByType(Object.values(completions), cfg.type));
	if (recs.length === 0) {
		el.createDiv({ cls: "dogear-heatmap-empty", text: "Nothing marked complete yet." });
		return;
	}
	const table = el.createEl("table", { cls: "dogear-completed-table" });
	const head = table.createEl("thead").createEl("tr");
	for (const h of ["", "Content", "Started", "Finished", "Took", "Reached"]) head.createEl("th", { text: h });
	const body = table.createEl("tbody");
	for (const r of recs) {
		const type = typeById(r.typeId, settings.mediaTypes);
		const pointer = index.getPointer(r.typeId, r.name);
		const reached = pointer && type ? formatRange(type, pointer.position) : "—";
		const row = body.createEl("tr");
		row.createEl("td", { text: type ? type.emoji : "•" });
		row.createEl("td", { text: r.name });
		row.createEl("td", { text: r.startDate });
		row.createEl("td", { text: r.endDate });
		row.createEl("td", { text: formatDuration(durationDays(r.startDate, r.endDate)) });
		row.createEl("td", { text: reached });
	}
}

function renderSeries(
	el: HTMLElement,
	cfg: HeatConfig,
	index: DogearIndex,
	settings: DigitalDogearSettings
): void {
	const name = cfg.series as string;
	// Resolve the type from the first matching activity entry (name alone is ambiguous
	// across types, but in practice a title maps to one medium).
	const byDay = index.getSeriesActivityByName(name);
	const sample = firstEntry(byDay);
	const type: MediaType | undefined = sample ? typeById(sample.typeId, settings.mediaTypes) : undefined;

	el.createDiv({ text: `${type ? type.emoji + " " : ""}${name}`, cls: "dogear-heatmap-title" });

	if (!sample || !type) {
		el.createDiv({ cls: "dogear-heatmap-empty", text: `No dogears found for ${name}.` });
		return;
	}

	const pointer = index.getPointer(type.id, sample.name);
	const meta = el.createDiv({ cls: "dogear-series-meta" });
	if (pointer) meta.createSpan({ text: `Latest: ${formatRange(type, pointer.position)}` });

	const completion = (settings.completions ?? {})[`${type.id}:${name.trim().toLowerCase()}`];
	if (completion) {
		const days = durationDays(completion.startDate, completion.endDate);
		meta.createSpan({
			cls: "dogear-series-lifetime",
			text: `✅ ${completion.startDate} → ${completion.endDate} · ${formatDuration(days)}`,
		});
	}

	const counts = countsFrom(byDay);
	const grid = buildHeatGrid(counts, todayISO(), cfg.range);
	renderGrid(el, grid, byDay, settings);
	renderLegend(el, grid.total);
}

function firstEntry(byDay: Map<string, PointerEntry[]>): PointerEntry | undefined {
	for (const entries of byDay.values()) if (entries.length) return entries[0];
	return undefined;
}

/**
 * Paint one series' heatmap into an arbitrary element (the log modal reuses this
 * so the picker/log flow shows the same GitHub-style history as the `dd` block).
 */
export function renderSeriesGlanceHeatmap(
	el: HTMLElement,
	byDay: Map<string, PointerEntry[]>,
	settings: DigitalDogearSettings,
	range: HeatSpan = 365
): void {
	const counts = countsFrom(byDay);
	const grid = buildHeatGrid(counts, todayISO(), range);
	const wrap = renderGrid(el, grid, byDay, settings);
	renderLegend(el, grid.total);
	// Land on the most-recent day (right edge) rather than the oldest, so today's
	// square shows without a scroll. rAF lets layout settle before we measure width.
	const pin = () => (wrap.scrollLeft = wrap.scrollWidth);
	pin();
	window.requestAnimationFrame(pin);
}

/** Entry point the code-block processor calls. */
export function renderDogearBlock(
	el: HTMLElement,
	cfg: HeatConfig,
	index: DogearIndex,
	settings: DigitalDogearSettings
): void {
	el.addClass("dogear-heatmap");
	if (cfg.series) renderSeries(el, cfg, index, settings);
	else if (cfg.view === "completed") renderCompleted(el, cfg, index, settings);
	else renderActivity(el, cfg, index, settings);
}
