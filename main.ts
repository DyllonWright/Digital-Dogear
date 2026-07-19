import { Editor, MarkdownView, Notice, Plugin, TFile } from "obsidian";
import { getOrCreateDailyNote } from "./src/dailyNote";
import { parseTimeToMinutes, seriesKey, DogearIndex } from "./src/dogearIndex";
import { EntryInputModal } from "./src/entryModal";
import { renderDogearBlock, renderSeriesGlanceHeatmap } from "./src/calendarBlock";
import { parseHeatConfig } from "./src/heatmap";
import { cloneMediaTypes, BUILTIN_MEDIA_TYPES, formatRange, formatToken, typeById } from "./src/mediaTypes";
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
import { SeriesChoice, SeriesGlance, SeriesSuggestModal } from "./src/suggestModal";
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

		this.addCommand({
			id: "mark-complete",
			name: "Mark content complete",
			callback: () => this.markComplete(),
		});

		this.addCommand({
			id: "insert-calendar",
			name: "Insert dogear calendar block",
			editorCallback: (editor) => editor.replaceSelection("```dd\nrange: month\n```\n"),
		});

		// Native GitHub-style heatmap. Both fences render the same block.
		for (const alias of ["dd", "digital-dogear"]) {
			this.registerMarkdownCodeBlockProcessor(alias, (source, el) => {
				renderDogearBlock(el, parseHeatConfig(source), this.index, this.settings);
			});
		}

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

		// One-time: anyone still carrying the old 🟡 default adopts the broken-chain
		// marker (v0.3.0). A deliberately-chosen 🟡 is a rare casualty; editable in settings.
		if (this.settings.warningEmoji === "🟡") this.settings.warningEmoji = "⛓️‍💥";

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
		new SeriesSuggestModal(
			this.app,
			known,
			enabled,
			(choice) => this.onSeriesChosen(choice),
			(typeId, name) => this.seriesGlance(typeId, name)
		).open();
	}

	/** At-a-glance for the picker: latest position + this series' recent activity. */
	private seriesGlance(typeId: string, name: string): SeriesGlance {
		const type = typeById(typeId, this.settings.mediaTypes);
		const pointer = this.index.getPointer(typeId, name);
		const latest = type && pointer ? formatRange(type, pointer.position) : null;
		const byDay = new Map<string, string[]>();
		for (const [day, entries] of this.index.getSeriesActivity(typeId, name)) {
			byDay.set(
				day,
				entries.map((e) => {
					const t = typeById(e.typeId, this.settings.mediaTypes);
					const pos = t ? formatRange(t, e.position) : "";
					return `${e.time}  ${t ? t.emoji : "•"} ${e.name}${pos ? " " + pos : ""}`;
				})
			);
		}
		return { latest, byDay };
	}

	/** Pick a series and stamp it complete: start = its earliest dogear, end = today. */
	private markComplete(): void {
		const known = this.index.getKnownNames();
		if (known.length === 0) {
			new Notice("Log a dogear first — there's nothing to complete yet.");
			return;
		}
		const enabled = this.settings.mediaTypes.filter((t) => t.enabled);
		new SeriesSuggestModal(this.app, known, enabled, (choice) => void this.recordCompletion(choice)).open();
	}

	private async recordCompletion(choice: SeriesChoice): Promise<void> {
		const type = typeById(choice.typeId, this.settings.mediaTypes);
		if (!type) {
			new Notice("That media type is no longer available.");
			return;
		}
		const activity = this.index.getSeriesActivity(type.id, choice.name);
		let startDate: string | null = null;
		for (const day of activity.keys()) if (startDate === null || day < startDate) startDate = day;
		if (!startDate) {
			new Notice(`No dogears found for ${choice.name}.`);
			return;
		}
		const endDate = window.moment().format("YYYY-MM-DD");
		this.settings.completions[seriesKey(type.id, choice.name)] = {
			typeId: type.id,
			name: choice.name,
			startDate,
			endDate,
		};
		await this.saveSettings();
		new Notice(`Marked ${choice.name} complete (${startDate} → ${endDate}).`);
	}

	/** The log modal's history section: range-preset buttons + this series' heatmap,
	 *  landing on the most-recent day. */
	private renderModalHistory(
		el: HTMLElement,
		name: string,
		activity: Map<string, PointerEntry[]>
	): void {
		el.createDiv({ cls: "dogear-modal-activity-title", text: `${name} · your history` });

		const presetRow = el.createDiv({ cls: "dogear-range-presets" });
		const chart = el.createDiv({ cls: "dogear-modal-chart" });

		const presets: [string, number][] = [["7d", 7], ["30d", 30], ["90d", 90], ["180d", 180], ["1y", 365]];
		let active = 365;
		const buttons: [HTMLElement, number][] = [];

		const draw = () => {
			chart.empty();
			renderSeriesGlanceHeatmap(chart, activity, this.settings, active);
			for (const [btn, days] of buttons) btn.toggleClass("is-active", days === active);
		};

		for (const [label, days] of presets) {
			const btn = presetRow.createEl("button", { cls: "dogear-range-btn", text: label });
			btn.addEventListener("click", () => {
				active = days;
				draw();
			});
			buttons.push([btn, days]);
		}
		draw();
	}

	private onSeriesChosen(choice: SeriesChoice): void {
		const type = typeById(choice.typeId, this.settings.mediaTypes);
		if (!type) {
			new Notice("That media type is no longer available.");
			return;
		}
		const pointer = this.index.getPointer(type.id, choice.name);
		const suggested = suggestedNextToken(type, pointer);

		const seriesActivity = this.index.getSeriesActivity(type.id, choice.name);

		new EntryInputModal(this.app, {
			seriesName: choice.name,
			typeLabel: type.label,
			emoji: type.emoji,
			suggested,
			previousToken: pointer ? formatToken(type, pointer.position.end) : null,
			startToken: suggested,
			inclusiveDefault: type.inclusiveByDefault,
			outOfOrderMarker: this.settings.warningEmoji,
			// live out-of-order check: parse what's typed (as written, not inclusive-
			// expanded) and test it against the pointer, same rule performInsert uses.
			evaluate: (text) => {
				const s = resolveEntrySpec(type, text, pointer, false);
				return s ? isSequenceBreak(pointer, s.start) : false;
			},
			renderActivity:
				seriesActivity.size > 0
					? (el) => this.renderModalHistory(el, choice.name, seriesActivity)
					: undefined,
			onSubmit: (value, inclusive, outOfOrderIntended) =>
				void this.performInsert(type, choice.name, value, pointer, inclusive, outOfOrderIntended),
		}).open();
	}

	private async performInsert(
		type: MediaType,
		name: string,
		rawEntryText: string,
		pointerAtChoiceTime: PointerEntry | undefined,
		inclusive: boolean,
		outOfOrderIntended: boolean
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

		// An out-of-order span stamps the marker UNLESS the user declared the jump
		// deliberate up front (the modal's "adding out of order (intended)" checkbox).
		const globalPointer = this.index.getPointer(type.id, name);
		const warn =
			settings.sequenceWarningEnabled &&
			!outOfOrderIntended &&
			isSequenceBreak(globalPointer, spec.start);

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
