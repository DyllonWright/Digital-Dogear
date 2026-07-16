import { App, Modal } from "obsidian";

export class EntryInputModal extends Modal {
	private inputEl!: HTMLInputElement;

	constructor(
		app: App,
		private title: string,
		private suggested: string,
		private onSubmit: (value: string) => void
	) {
		super(app);
	}

	onOpen(): void {
		const { contentEl } = this;
		contentEl.createEl("h3", { text: this.title });

		this.inputEl = contentEl.createEl("input", { type: "text" });
		this.inputEl.value = this.suggested;
		this.inputEl.addClass("dogear-entry-input");
		this.inputEl.addEventListener("keydown", (evt) => {
			if (evt.key === "Enter") {
				evt.preventDefault();
				this.submit();
			}
		});

		const buttonRow = contentEl.createDiv({ cls: "dogear-modal-buttons" });
		const submitBtn = buttonRow.createEl("button", { text: "Log dogear", cls: "mod-cta" });
		submitBtn.addEventListener("click", () => this.submit());

		this.inputEl.focus();
		this.inputEl.select();
	}

	onClose(): void {
		this.contentEl.empty();
	}

	private submit(): void {
		const value = this.inputEl.value.trim();
		if (!value) return;
		this.close();
		this.onSubmit(value);
	}
}
