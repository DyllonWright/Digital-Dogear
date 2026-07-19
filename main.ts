import { Editor, MarkdownView, Notice, Plugin, TFile } from "obsidian";
import { getOrCreateDailyNote } from "./src/dailyNote";
import { parseTimeToMinutes, seriesKey, DogearIndex } from "./src/dogearIndex";
import { EntryInputModal } from "./src/entryModal";
import { cloneMediaTypes, BUILTIN_MEDIA_TYPES, typeById } from "./src/mediaTypes";
import {
	buildNewDogearLine,
	buildRolledLine,
	findDogearLines,
	isSequenceBreak,
	resolveEntrySpec,
	suggestedNextToken,
} from "./src/parser";
import { DigitalDogearSettingTab } from "./src/settingsTab";
import { DogearStatusModal } from "./src/statusModal";
import { SeriesChoice, SeriesSuggestModal } from "./src/suggestModal";
import {
	DEFAULT_SETTINGS,
	DigitalDogearSettings,
	MediaType,
	ParsedDogearLine,
	PointerEntry,
	RangeSpec,
} from "./src/types";

declare const window: Window & { moment: (...args: unknown[]) => MomentLike };
interface MomentLike {
	format(fmt: string): string;
	hours(): number;
	minutes(): number;
}

/** Legacy v0.1.0 settings shape — mapped onto the registry on first load. */
interface LegacySettings {
	showEmoji?: string;
	bookEmoji?: string;
	mediaTypes?: MediaType[];
}

export default class DigitalDogearPlugin extends Plugin {
	settings!: DigitalDogearSettings;
	index!: DogearIndex;

	async onload(): Promise<void> {
		await this.loadSettings();
		this.index = new DogearIndex(this.app, () => this.settings);
		this.addSettingTab(new DigitalDogearSettingTab(this.app, this));

		this.addRibbonIcon("bookmark", "Log dogear", () => this.logDogear());

		this.addCommand({
			id: "log-dogear",
			name: "Log dogear",
			callback: () => this.logDogear(),
		});

		this.addCommand({
			id: "dogear-status",
			name: "Dogear status",
			callback: () => {
				new DogearStatusModal(this.app, this.index.getAllPointers(), this.settings).open();
			},
		});

		this.app.workspace.onLayoutReady(() => {
			void this.index.rebuildAll();
		});

		this.registerEvent(
			this.app.vault.on("modify", (file) => {
				if (file instanceof TFile && file.extension === "md") void this.index.updateFile(file);
			})
		);
		this.registerEvent(
			this.app.vault.on("delete", (file) => {
				this.index.removeFile(file.path);
			})
		);
		this.registerEvent(
			this.app.vault.on("rename", (file, oldPath) => {
				this.index.removeFile(oldPath);
				if (file instanceof TFile && file.extension === "md") void this.index.updateFile(file);
			})
		);
	}

	async loadSettings(): Promise<void> {
		const loaded = (await this.loadData()) as LegacySettings | null;
		this.settings = Object.assign({}, DEFAULT_SETTINGS, loaded);

		// Seed the registry when absent; map legacy per-kind emoji onto the built-ins.
		if (!loaded || !Array.isArray(loaded.mediaTypes)) {
			this.settings.mediaTypes = cloneMediaTypes(BUILTIN_MEDIA_TYPES);
			if (loaded?.showEmoji) this.setBuiltinEmoji("show", loaded.showEmoji);
			if (loaded?.bookEmoji) this.setBuiltinEmoji("book", loaded.bookEmoji);
		}
	}

	private setBuiltinEmoji(id: string, emoji: string): void {
		const t = this.settings.mediaTypes.find((m) => m.id === id);
		if (t) t.emoji = emoji;
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}

	private logDogear(): void {
		const known = this.index.getKnownNames();
		const enabled = this.settings.mediaTypes.filter((t) => t.enabled);
		new SeriesSuggestModal(this.app, known, enabled, (choice) => this.onSeriesChosen(choice)).open();
	}

	private onSeriesChosen(choice: SeriesChoice): void {
		const type = typeById(choice.typeId, this.settings.mediaTypes);
		if (!type) {
			new Notice("That media type is no longer available.");
			return;
		}
		const pointer = this.index.getPointer(type.id, choice.name);
		const suggested = suggestedNextToken(type, pointer);

		new EntryInputModal(this.app, {
			title: `Log ${type.label} for ${choice.name}`,
			suggested,
			startToken: suggested,
			inclusiveDefault: type.inclusiveByDefault,
			onSubmit: (value, inclusive) => void this.performInsert(type, choice.name, value, pointer, inclusive),
		}).open();
	}

	private async performInsert(
		type: MediaType,
		name: string,
		rawEntryText: string,
		pointerAtChoiceTime: PointerEntry | undefined,
		inclusive: boolean
	): Promise<void> {
		const settings = this.settings;
		const spec = resolveEntrySpec(type, rawEntryText, pointerAtChoiceTime, inclusive);
		if (!spec) {
			new Notice(
				type.family === "hierarchical"
					? `Couldn't parse that entry. Try e.g. ${type.affixes.major}01${type.affixes.minor}06, ${type.affixes.minor}06, or a range like ${type.affixes.major}01${type.affixes.minor}01-${type.affixes.minor}05.`
					: `Couldn't parse that entry. Try e.g. ${type.affixes.prefix}123 or a range like ${type.affixes.prefix}120-145.`
			);
			return;
		}

		const nowMoment = window.moment();
		const nowTime = nowMoment.format("HH:mm");

		let targetFile: TFile;
		let editor: Editor | null = null;

		if (settings.insertTarget === "cursor") {
			const activeView = this.app.workspace.getActiveViewOfType(MarkdownView);
			if (!activeView || !activeView.file) {
				new Notice("Open a note to log a dogear at the cursor, or switch Insert target to daily note.");
				return;
			}
			targetFile = activeView.file;
			editor = activeView.editor;
		} else {
			const dailyFile = await getOrCreateDailyNote(this.app);
			if (!dailyFile) {
				new Notice("Enable the core Daily notes plugin to log dogears there.");
				return;
			}
			targetFile = dailyFile;
		}

		const content = editor ? editor.getValue() : await this.app.vault.read(targetFile);
		const key = seriesKey(type.id, name);
		const found = findDogearLines(content, settings);
		let matchingLine: { lineNumber: number; parsed: ParsedDogearLine } | undefined;
		for (const f of found) {
			if (seriesKey(f.parsed.typeId, f.parsed.name) === key) {
				if (!matchingLine || f.lineNumber > matchingLine.lineNumber) {
					matchingLine = { lineNumber: f.lineNumber, parsed: f.parsed };
				}
			}
		}

		let chain = false;
		if (matchingLine) {
			const lastMinutes = parseTimeToMinutes(matchingLine.parsed.time);
			const nowMinutes = nowMoment.hours() * 60 + nowMoment.minutes();
			const delta = nowMinutes - lastMinutes;
			if (delta >= 0 && delta <= settings.gapThresholdMinutes) chain = true;
		}

		const globalPointer = this.index.getPointer(type.id, name);
		const warn = settings.sequenceWarningEnabled && isSequenceBreak(globalPointer, spec.start);

		const entryTime = chain && matchingLine ? matchingLine.parsed.time : nowTime;
		let insertedLineNumber: number;

		if (editor && chain && matchingLine) {
			const newLine = buildRolledLine(matchingLine.parsed, type, spec, warn, settings.warningEmoji);
			editor.replaceRange(
				newLine,
				{ line: matchingLine.lineNumber, ch: 0 },
				{ line: matchingLine.lineNumber, ch: editor.getLine(matchingLine.lineNumber).length }
			);
			insertedLineNumber = matchingLine.lineNumber;
		} else if (editor) {
			const newLineText = buildNewDogearLine({ bullet: settings.writeBullet ? "- " : "", time: nowTime, type, name, spec, warning: warn, warningEmoji: settings.warningEmoji });
			const cursor = editor.getCursor();
			editor.replaceRange(newLineText + "\n", { line: cursor.line, ch: 0 }, { line: cursor.line, ch: 0 });
			insertedLineNumber = cursor.line;
		} else {
			const lines = content.split("\n");
			let newContent: string;
			if (chain && matchingLine) {
				lines[matchingLine.lineNumber] = buildRolledLine(matchingLine.parsed, type, spec, warn, settings.warningEmoji);
				newContent = lines.join("\n");
				insertedLineNumber = matchingLine.lineNumber;
			} else {
				const newLineText = buildNewDogearLine({ bullet: settings.writeBullet ? "- " : "", time: nowTime, type, name, spec, warning: warn, warningEmoji: settings.warningEmoji });
				if (content.length === 0) {
					newContent = newLineText + "\n";
					insertedLineNumber = 0;
				} else if (content.endsWith("\n")) {
					newContent = content + newLineText + "\n";
					insertedLineNumber = content.split("\n").length - 1;
				} else {
					newContent = content + "\n" + newLineText + "\n";
					insertedLineNumber = content.split("\n").length;
				}
			}
			await this.app.vault.modify(targetFile, newContent);
		}

		const dailyDateMatch = /(\d{4}-\d{2}-\d{2})/.exec(targetFile.basename);
		const entryDate = dailyDateMatch ? dailyDateMatch[1] : nowMoment.format("YYYY-MM-DD");

		const finalPosition: RangeSpec = chain && matchingLine
			? { start: matchingLine.parsed.items[matchingLine.parsed.items.length - 1].range.start, end: spec.end }
			: spec;

		this.index.setFileSeriesEntry({
			name,
			typeId: type.id,
			position: finalPosition,
			date: entryDate,
			time: entryTime,
			lastLoggedAt: Date.now(), // real wall-clock — the MRU stamp (R2)
			filePath: targetFile.path,
			lineNumber: insertedLineNumber,
		});

		if (warn) new Notice(`Logged with a sequence-break warning for ${name}.`);
	}
}
