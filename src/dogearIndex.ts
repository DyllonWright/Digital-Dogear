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

	constructor(
		private app: App,
		private getSettings: () => DigitalDogearSettings
	) {}

	async rebuildAll(): Promise<void> {
		this.perFile.clear();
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
			const key = seriesKey(parsed.typeId, parsed.name);
			const existing = bestPerSeries.get(key);
			if (!existing || compareEntries(entry, existing) > 0) {
				bestPerSeries.set(key, entry);
			}
		}

		if (bestPerSeries.size > 0) {
			this.perFile.set(file.path, bestPerSeries);
		} else {
			this.perFile.delete(file.path);
		}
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
