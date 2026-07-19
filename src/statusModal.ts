import { App, Modal } from "obsidian";
import { formatRange, typeById } from "./mediaTypes";
import { DigitalDogearSettings, PointerEntry } from "./types";

export class DogearStatusModal extends Modal {
	constructor(
		app: App,
		private pointers: PointerEntry[],
		private settings: DigitalDogearSettings
	) {
		super(app);
	}

	onOpen(): void {
		const { contentEl } = this;
		contentEl.createEl("h2", { text: "Dogear status" });

		if (this.pointers.length === 0) {
			contentEl.createEl("p", { text: "No dogears logged yet." });
			return;
		}

		const table = contentEl.createEl("table", { cls: "dogear-status-table" });
		const headerRow = table.createEl("tr");
		headerRow.createEl("th", { text: "Series" });
		headerRow.createEl("th", { text: "Position" });
		headerRow.createEl("th", { text: "Date" });

		for (const pointer of this.pointers) {
			const type = typeById(pointer.typeId, this.settings.mediaTypes);
			const row = table.createEl("tr");
			const emoji = type?.emoji ?? "•";
			row.createEl("td", { text: `${emoji} ${pointer.name}` });
			const position = type ? formatRange(type, pointer.position) : "—";
			row.createEl("td", { text: position });
			row.createEl("td", { text: pointer.date });
		}
	}

	onClose(): void {
		this.contentEl.empty();
	}
}
