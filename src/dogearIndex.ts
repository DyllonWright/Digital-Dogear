import { App, TFile } from "obsidian";
import { findDogearLines } from "./parser";
import { DigitalDogearSettings, PointerEntry, SeriesKind } from "./types";

declare const window: Window & { moment: (...args: unknown[]) => { format(fmt: string): string } };

const DAILY_NOTE_DATE_RE = /(\d{4}-\d{2}-\d{2})/;

export function seriesKey(kind: SeriesKind, name: string): string {
	return `${kind}:${name.trim().toLowerCase()}`;
}

export function parseTimeToMinutes(time: string): number {
	const [h, m] = time.split(":").map((n) => parseInt(n, 10));
	return h * 60 + m;
}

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

	/** Immediately records a freshly-written entry without re-reading the file from disk. */
	setFileSeriesEntry(entry: PointerEntry): void {
		let fileMap = this.perFile.get(entry.filePath);
		if (!fileMap) {
			fileMap = new Map();
			this.perFile.set(entry.filePath, fileMap);
		}
		fileMap.set(seriesKey(entry.kind, entry.name), entry);
		this.recomputeGlobal();
	}

	getPointer(kind: SeriesKind, name: string): PointerEntry | undefined {
		return this.pointers.get(seriesKey(kind, name));
	}

	getAllPointers(): PointerEntry[] {
		return Array.from(this.pointers.values()).sort((a, b) => a.name.localeCompare(b.name));
	}

	getKnownNames(): { name: string; kind: SeriesKind }[] {
		return this.getAllPointers().map((p) => ({ name: p.name, kind: p.kind }));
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
				kind: parsed.kind,
				episode: lastItem.episode,
				page: lastItem.page,
				date,
				time: parsed.time,
				filePath: file.path,
				lineNumber,
			};
			const key = seriesKey(parsed.kind, parsed.name);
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
		for (const fileMap of this.perFile.values()) {
			for (const [key, entry] of fileMap) {
				const existing = this.pointers.get(key);
				if (!existing || compareEntries(entry, existing) > 0) {
					this.pointers.set(key, entry);
				}
			}
		}
	}

	private resolveFileDate(file: TFile): string {
		const match = DAILY_NOTE_DATE_RE.exec(file.basename);
		if (match) return match[1];
		return window.moment(file.stat.mtime).format("YYYY-MM-DD");
	}
}
