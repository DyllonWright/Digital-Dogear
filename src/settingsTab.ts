import { App, PluginSettingTab, Setting } from "obsidian";
import { InsertTarget } from "./types";
import type DigitalDogearPlugin from "../main";

export class DigitalDogearSettingTab extends PluginSettingTab {
	constructor(app: App, private plugin: DigitalDogearPlugin) {
		super(app, plugin);
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		new Setting(containerEl)
			.setName("Session gap threshold (minutes)")
			.setDesc(
				"A dogear logged within this many minutes of the previous entry for the same series, in the same note, chains onto that line instead of starting a new one."
			)
			.addText((text) =>
				text.setValue(String(this.plugin.settings.gapThresholdMinutes)).onChange(async (value) => {
					const n = parseInt(value, 10);
					if (!isNaN(n) && n > 0) {
						this.plugin.settings.gapThresholdMinutes = n;
						await this.plugin.saveSettings();
					}
				})
			);

		new Setting(containerEl)
			.setName("Sequence-break warnings")
			.setDesc(
				"Mark a line with a warning emoji when the logged episode or page isn't exactly one past the previous entry (skip, repeat, or backwards)."
			)
			.addToggle((toggle) =>
				toggle.setValue(this.plugin.settings.sequenceWarningEnabled).onChange(async (value) => {
					this.plugin.settings.sequenceWarningEnabled = value;
					await this.plugin.saveSettings();
				})
			);

		new Setting(containerEl)
			.setName("Show emoji")
			.setDesc("Marker used for TV/film dogear lines.")
			.addText((text) =>
				text.setValue(this.plugin.settings.showEmoji).onChange(async (value) => {
					if (value.trim()) {
						this.plugin.settings.showEmoji = value.trim();
						await this.plugin.saveSettings();
					}
				})
			);

		new Setting(containerEl)
			.setName("Book emoji")
			.setDesc("Marker used for book dogear lines.")
			.addText((text) =>
				text.setValue(this.plugin.settings.bookEmoji).onChange(async (value) => {
					if (value.trim()) {
						this.plugin.settings.bookEmoji = value.trim();
						await this.plugin.saveSettings();
					}
				})
			);

		new Setting(containerEl)
			.setName("Sequence-break emoji")
			.setDesc("Marker appended to a line when a sequence break gets detected.")
			.addText((text) =>
				text.setValue(this.plugin.settings.warningEmoji).onChange(async (value) => {
					if (value.trim()) {
						this.plugin.settings.warningEmoji = value.trim();
						await this.plugin.saveSettings();
					}
				})
			);

		new Setting(containerEl)
			.setName("Insert target")
			.setDesc("Where the 'Log dogear' command writes new lines: at the cursor, or appended to today's daily note.")
			.addDropdown((drop) =>
				drop
					.addOption("cursor", "Cursor position")
					.addOption("daily-note", "Today's daily note")
					.setValue(this.plugin.settings.insertTarget)
					.onChange(async (value) => {
						this.plugin.settings.insertTarget = value as InsertTarget;
						await this.plugin.saveSettings();
					})
			);
	}
}
