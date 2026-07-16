import { Editor, MarkdownView, Notice, Plugin, TFile } from "obsidian";
import { getOrCreateDailyNote } from "./src/dailyNote";
import { parseTimeToMinutes, seriesKey, DogearIndex } from "./src/dogearIndex";
import { EntryInputModal } from "./src/entryModal";
import {
	buildChainedLine,
	buildNewDogearLine,
	findDogearLines,
	formatFullEpisodeToken,
	formatPageToken,
	isSequenceBreak,
	parseSingleToken,
} from "./src/parser";
import { DigitalDogearSettingTab } from "./src/settingsTab";
import { DogearStatusModal } from "./src/statusModal";
import { SeriesChoice, SeriesSuggestModal } from "./src/suggestModal";
import { DEFAULT_SETTINGS, DigitalDogearSettings, ParsedDogearLine, PointerEntry, SeriesKind } from "./src/types";

declare const window: Window & { moment: (...args: unknown[]) => MomentLike };
interface MomentLike {
	format(fmt: string): string;
	hours(): number;
	minutes(): number;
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
		this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}

	private logDogear(): void {
		const known = this.index.getKnownNames();
		new SeriesSuggestModal(this.app, known, (choice) => this.onSeriesChosen(choice)).open();
	}

	private onSeriesChosen(choice: SeriesChoice): void {
		const pointer = this.index.getPointer(choice.kind, choice.name);
		let suggested: string;
		if (choice.kind === "show") {
			suggested =
				pointer?.episode !== undefined
					? formatFullEpisodeToken(pointer.episode.season, pointer.episode.episode + 1)
					: "S01E01";
		} else {
			suggested = pointer?.page !== undefined ? formatPageToken(pointer.page.page + 1) : "p1";
		}

		const label = choice.kind === "show" ? "episode" : "page";
		new EntryInputModal(this.app, `Log ${label} for ${choice.name}`, suggested, (value) =>
			void this.performInsert(choice.kind, choice.name, value, pointer)
		).open();
	}

	private async performInsert(
		kind: SeriesKind,
		name: string,
		rawEntryText: string,
		pointerAtChoiceTime: PointerEntry | undefined
	): Promise<void> {
		const settings = this.settings;
		const contextSeason = pointerAtChoiceTime?.episode?.season;
		const item = parseSingleToken(rawEntryText, kind, contextSeason);
		if (!item) {
			new Notice(
				kind === "show"
					? "Couldn't parse that entry. Try e.g. S01E06 or E06."
					: "Couldn't parse that entry. Try e.g. p123."
			);
			return;
		}

		const emoji = kind === "show" ? settings.showEmoji : settings.bookEmoji;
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
		const key = seriesKey(kind, name);
		const found = findDogearLines(content, settings);
		let matchingLine: { lineNumber: number; time: string; parsed: ParsedDogearLine } | undefined;
		for (const f of found) {
			if (seriesKey(f.parsed.kind, f.parsed.name) === key) {
				if (!matchingLine || f.lineNumber > matchingLine.lineNumber) {
					matchingLine = { lineNumber: f.lineNumber, time: f.parsed.time, parsed: f.parsed };
				}
			}
		}

		let chain = false;
		if (matchingLine) {
			const lastMinutes = parseTimeToMinutes(matchingLine.time);
			const nowMinutes = nowMoment.hours() * 60 + nowMoment.minutes();
			const delta = nowMinutes - lastMinutes;
			if (delta >= 0 && delta <= settings.gapThresholdMinutes) {
				chain = true;
			}
		}

		const globalPointer = this.index.getPointer(kind, name);
		const newSpec = kind === "show" ? item.episode : item.page;
		const warn =
			settings.sequenceWarningEnabled && newSpec !== undefined && isSequenceBreak(globalPointer, kind, newSpec);

		const entryTime = chain && matchingLine ? matchingLine.time : nowTime;
		let insertedLineNumber: number;

		if (editor && chain && matchingLine) {
			const newLine = buildChainedLine(matchingLine.parsed, emoji, item.raw, warn, settings.warningEmoji);
			editor.replaceRange(
				newLine,
				{ line: matchingLine.lineNumber, ch: 0 },
				{ line: matchingLine.lineNumber, ch: editor.getLine(matchingLine.lineNumber).length }
			);
			insertedLineNumber = matchingLine.lineNumber;
		} else if (editor) {
			const newLineText = buildNewDogearLine({
				time: nowTime,
				emoji,
				name,
				entryToken: item.raw,
				warning: warn,
				warningEmoji: settings.warningEmoji,
			});
			const cursor = editor.getCursor();
			editor.replaceRange(newLineText + "\n", { line: cursor.line, ch: 0 }, { line: cursor.line, ch: 0 });
			insertedLineNumber = cursor.line;
		} else {
			const lines = content.split("\n");
			let newContent: string;
			if (chain && matchingLine) {
				lines[matchingLine.lineNumber] = buildChainedLine(
					matchingLine.parsed,
					emoji,
					item.raw,
					warn,
					settings.warningEmoji
				);
				newContent = lines.join("\n");
				insertedLineNumber = matchingLine.lineNumber;
			} else {
				const newLineText = buildNewDogearLine({
					time: nowTime,
					emoji,
					name,
					entryToken: item.raw,
					warning: warn,
					warningEmoji: settings.warningEmoji,
				});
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

		this.index.setFileSeriesEntry({
			name,
			kind,
			episode: item.episode,
			page: item.page,
			date: entryDate,
			time: entryTime,
			filePath: targetFile.path,
			lineNumber: insertedLineNumber,
		});

		if (warn) {
			new Notice(`Logged with a sequence-break warning for ${name}.`);
		}
	}
}
