import { App, PluginSettingTab, Setting } from "obsidian";
import { InsertTarget, MediaType } from "./types";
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
				"A dogear logged within this many minutes of the previous entry for the same series, in the same note, chains onto that line instead of starting a new one. Contiguous chained entries roll into a range."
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
				"Mark a line with a warning emoji when the logged position isn't exactly one past the previous entry (skip, repeat, or backwards). Crossing a season/module boundary never warns."
			)
			.addToggle((toggle) =>
				toggle.setValue(this.plugin.settings.sequenceWarningEnabled).onChange(async (value) => {
					this.plugin.settings.sequenceWarningEnabled = value;
					await this.plugin.saveSettings();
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

		new Setting(containerEl)
			.setName("Prefix lines with a bullet")
			.setDesc("On: write '- 21:14 📺 …'. Off: write a bare ' 21:14 📺 …' for timestamp-first journal logs. Both parse either way.")
			.addToggle((toggle) =>
				toggle.setValue(this.plugin.settings.writeBullet).onChange(async (value) => {
					this.plugin.settings.writeBullet = value;
					await this.plugin.saveSettings();
				})
			);

		containerEl.createEl("h3", { text: "Media types" });
		containerEl.createEl("p", {
			text: "Each type's emoji tags its lines. Changing an emoji stops old lines written with the previous one from resolving. Disable a type to hide it from the picker.",
			cls: "setting-item-description",
		});

		for (const type of this.plugin.settings.mediaTypes) {
			this.renderTypeRow(containerEl, type);
		}
	}

	private renderTypeRow(containerEl: HTMLElement, type: MediaType): void {
		const grammar =
			type.family === "hierarchical"
				? `${type.affixes.major}##${type.affixes.minor}## (${type.label})`
				: `${type.affixes.prefix}## (${type.label})`;

		const setting = new Setting(containerEl).setName(type.id).setDesc(grammar);

		setting.addText((text) =>
			text
				.setPlaceholder("emoji")
				.setValue(type.emoji)
				.onChange(async (value) => {
					const v = value.trim();
					if (!v) return;
					if (this.plugin.settings.mediaTypes.some((t) => t !== type && t.enabled && t.emoji === v)) {
						text.inputEl.addClass("dogear-input-error");
						return; // duplicate emoji among enabled types — don't persist
					}
					text.inputEl.removeClass("dogear-input-error");
					type.emoji = v;
					await this.plugin.saveSettings();
				})
		);

		setting.addText((text) =>
			text
				.setPlaceholder("label")
				.setValue(type.label)
				.onChange(async (value) => {
					if (value.trim()) {
						type.label = value.trim();
						await this.plugin.saveSettings();
					}
				})
		);

		setting.addToggle((toggle) =>
			toggle
				.setTooltip("Inclusive range by default (log everything from where you were up to here)")
				.setValue(type.inclusiveByDefault)
				.onChange(async (value) => {
					type.inclusiveByDefault = value;
					await this.plugin.saveSettings();
				})
		);

		setting.addToggle((toggle) =>
			toggle
				.setTooltip("Enabled")
				.setValue(type.enabled)
				.onChange(async (value) => {
					type.enabled = value;
					await this.plugin.saveSettings();
				})
		);
	}
}
