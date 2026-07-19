import { App, TFile } from "obsidian";
import { findDogearLines } from "./parser";
import { DigitalDogearSettings, PointerEntry } from "./types";

declare const window: Window & { moment: (...args: unknown[]) => { format(fmt: string): string } };

const DAILY_NOTE_DATE_RE = /(\d{4}-\d{2}-\d{2})/;

export function seriesKey(typeId: string, name: string): string {
	return `${typeId}:${name.trim().toLowerCase()}`;
}

export function parseTimeToMinutes(time: string): number {
	const [h, m] = time.split(":").map((n) => parseInt(n, 10));
	return h * 60 + m;
}

/** Best-guess wall-clock for an on-disk entry: note date + in-line time (R2 rebuild). */
function deriveLoggedAt(date: string, time: string): number {
	const ms = Date.parse(`${date}T${time}:00`);
	return isNaN(ms) ? 0 : ms;
}

/** Ordering for "which entry is the pointer" — furthest along the note wins. */
function compareEntries(a: PointerEntry, b: PointerEntry): number {
	if (a.date !== b.date) return a.date > b.date ? 1 : -1;
	const diff = parseTimeToMinutes(a.time) - parseTimeToMinutes(b.time);
	if (diff !== 0) return diff;
	return a.lineNumber - b.lineNumber;
}

export class DogearIndex {
	private perFile = new Map<string, Map<string, PointerEntry>>();
	private pointers = new Map<string, PointerEntry>();
	// Every dogear entry per file, uncollapsed — the pointer map keeps one row per
	// series, but the calendar heatmap and the picker's activity squares need the
	// full per-day history (multiple series, multiple sittings) to count and list.
	private perFileEntries = new Map<string, PointerEntry[]>();

	constructor(
		private app: App,
		private getSettings: () => DigitalDogearSettings
	) {}

	async rebuildAll(): Promise<void> {
		this.perFile.clear();
		this.perFileEntries.clear();
		const files = this.app.vault.getMarkdownFiles();
		for (const file of files) {
			await this.scanFile(file);
		}
		this.recomputeGlobal();
	}

	async updateFile(file: TFile): Promise<void> {
		await this.scanFile(file);
		this.recomputeGlobal();
	}

	removeFile(filePath: string): void {
		this.perFile.delete(filePath);
		this.perFileEntries.delete(filePath);
		this.recomputeGlobal();
	}

	/** Immediately records a freshly-written entry without re-reading from disk. */
	setFileSeriesEntry(entry: PointerEntry): void {
		let fileMap = this.perFile.get(entry.filePath);
		if (!fileMap) {
			fileMap = new Map();
			this.perFile.set(entry.filePath, fileMap);
		}
		fileMap.set(seriesKey(entry.typeId, entry.name), entry);
		this.recomputeGlobal();
	}

	getPointer(typeId: string, name: string): PointerEntry | undefined {
		return this.pointers.get(seriesKey(typeId, name));
	}

	/** All series, sorted alphabetically (used by the status view). */
	getAllPointers(): PointerEntry[] {
		return Array.from(this.pointers.values()).sort((a, b) => a.name.localeCompare(b.name));
	}

	/** All series, most-recently-logged first (decision R2 — MRU picker order). */
	getRecent(): PointerEntry[] {
		return Array.from(this.pointers.values()).sort((a, b) => {
			if (b.lastLoggedAt !== a.lastLoggedAt) return b.lastLoggedAt - a.lastLoggedAt;
			return a.name.localeCompare(b.name);
		});
	}

	getKnownNames(): { name: string; typeId: string }[] {
		return this.getRecent().map((p) => ({ name: p.name, typeId: p.typeId }));
	}

	private async scanFile(file: TFile): Promise<void> {
		const content = await this.app.vault.cachedRead(file);
		const settings = this.getSettings();
		const found = findDogearLines(content, settings);
		const date = this.resolveFileDate(file);

		const bestPerSeries = new Map<string, PointerEntry>();
		const allEntries: PointerEntry[] = [];
		for (const { lineNumber, parsed } of found) {
			const lastItem = parsed.items[parsed.items.length - 1];
			const entry: PointerEntry = {
				name: parsed.name,
				typeId: parsed.typeId,
				position: lastItem.range,
				date,
				time: parsed.time,
				lastLoggedAt: deriveLoggedAt(date, parsed.time),
				filePath: file.path,
				lineNumber,
			};
			allEntries.push(entry);
			const key = seriesKey(parsed.typeId, parsed.name);
			const existing = bestPerSeries.get(key);
			if (!existing || compareEntries(entry, existing) > 0) {
				bestPerSeries.set(key, entry);
			}
		}

		if (bestPerSeries.size > 0) {
			this.perFile.set(file.path, bestPerSeries);
			this.perFileEntries.set(file.path, allEntries);
		} else {
			this.perFile.delete(file.path);
			this.perFileEntries.delete(file.path);
		}
	}

	/** Every dogear entry across the vault, grouped by ISO day (calendar heatmap). */
	getActivityByDay(): Map<string, PointerEntry[]> {
		const byDay = new Map<string, PointerEntry[]>();
		for (const list of this.perFileEntries.values()) {
			for (const e of list) {
				const arr = byDay.get(e.date);
				if (arr) arr.push(e);
				else byDay.set(e.date, [e]);
			}
		}
		return byDay;
	}

	/** One series' entries grouped by ISO day (picker squares, per-content heatmap). */
	getSeriesActivity(typeId: string, name: string): Map<string, PointerEntry[]> {
		const wanted = seriesKey(typeId, name);
		const byDay = new Map<string, PointerEntry[]>();
		for (const list of this.perFileEntries.values()) {
			for (const e of list) {
				if (seriesKey(e.typeId, e.name) !== wanted) continue;
				const arr = byDay.get(e.date);
				if (arr) arr.push(e);
				else byDay.set(e.date, [e]);
			}
		}
		return byDay;
	}

	/** One series by name alone (a `series: [[Name]]` block), grouped by ISO day.
	 *  Name is the identity a reader types; the type resolves from the entries. */
	getSeriesActivityByName(name: string): Map<string, PointerEntry[]> {
		const wanted = name.trim().toLowerCase();
		const byDay = new Map<string, PointerEntry[]>();
		for (const list of this.perFileEntries.values()) {
			for (const e of list) {
				if (e.name.trim().toLowerCase() !== wanted) continue;
				const arr = byDay.get(e.date);
				if (arr) arr.push(e);
				else byDay.set(e.date, [e]);
			}
		}
		return byDay;
	}

	/** Flat list of every dogear entry across the vault (completed-view scans). */
	getAllActivityEntries(): PointerEntry[] {
		const out: PointerEntry[] = [];
		for (const list of this.perFileEntries.values()) out.push(...list);
		return out;
	}

	private recomputeGlobal(): void {
		this.pointers.clear();
		// Two distinct notions per series: the POINTER position (furthest along the
		// note, by date/time/line) and the MRU stamp (real last-touch time). A live
		// backfill into an old note carries an old date but a now-ish lastLoggedAt, so
		// the stamp is the MAX across all of a series' entries, not the pointer's own.
		const maxLoggedAt = new Map<string, number>();
		const best = new Map<string, PointerEntry>();
		for (const fileMap of this.perFile.values()) {
			for (const [key, entry] of fileMap) {
				const prevMax = maxLoggedAt.get(key);
				if (prevMax === undefined || entry.lastLoggedAt > prevMax) {
					maxLoggedAt.set(key, entry.lastLoggedAt);
				}
				const existing = best.get(key);
				if (!existing || compareEntries(entry, existing) > 0) best.set(key, entry);
			}
		}
		for (const [key, entry] of best) {
			this.pointers.set(key, { ...entry, lastLoggedAt: maxLoggedAt.get(key) ?? entry.lastLoggedAt });
		}
	}

	private resolveFileDate(file: TFile): string {
		const match = DAILY_NOTE_DATE_RE.exec(file.basename);
		if (match) return match[1];
		return window.moment(file.stat.mtime).format("YYYY-MM-DD");
	}
}
