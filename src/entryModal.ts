import { App, Modal } from "obsidian";

export interface EntryModalOptions {
	title: string;
	/** pre-filled input — the next single position */
	suggested: string;
	/** the "from" position shown on the inclusive toggle label */
	startToken: string;
	inclusiveDefault: boolean;
	/** the marker stamped on an out-of-order entry, shown on that checkbox's label */
	outOfOrderMarker: string;
	onSubmit: (value: string, inclusive: boolean, outOfOrderIntended: boolean) => void;
}

export class EntryInputModal extends Modal {
	private inputEl!: HTMLInputElement;
	private inclusive: boolean;
	private outOfOrderIntended = false;

	constructor(app: App, private opts: EntryModalOptions) {
		super(app);
		this.inclusive = opts.inclusiveDefault;
	}

	onOpen(): void {
		const { contentEl } = this;
		contentEl.createEl("h3", { text: this.opts.title });

		this.inputEl = contentEl.createEl("input", { type: "text" });
		this.inputEl.value = this.opts.suggested;
		this.inputEl.addClass("dogear-entry-input");
		this.inputEl.addEventListener("keydown", (evt) => {
			if (evt.key === "Enter") {
				evt.preventDefault();
				this.submit();
			}
		});

		// declare intent UP FRONT: "yes, I know this jumps around — don't flag it".
		// checked => suppress the out-of-order marker even when the span breaks sequence.
		const oooRow = contentEl.createDiv({ cls: "dogear-inclusive-row" });
		const oooCheckbox = oooRow.createEl("input", { type: "checkbox" });
		oooCheckbox.checked = this.outOfOrderIntended;
		oooCheckbox.id = "dogear-out-of-order";
		const oooLabel = oooRow.createEl("label", {
			text: ` Adding out of order (intended) — no ${this.opts.outOfOrderMarker}`,
		});
		oooLabel.htmlFor = "dogear-out-of-order";
		oooCheckbox.addEventListener("change", () => {
			this.outOfOrderIntended = oooCheckbox.checked;
		});

		// progressive disclosure: one click switches between "one at a time" and
		// "everything from where I was up to here".
		const toggleRow = contentEl.createDiv({ cls: "dogear-inclusive-row" });
		const checkbox = toggleRow.createEl("input", { type: "checkbox" });
		checkbox.checked = this.inclusive;
		checkbox.id = "dogear-inclusive";
		const label = toggleRow.createEl("label", {
			text: ` Inclusive range (from ${this.opts.startToken})`,
		});
		label.htmlFor = "dogear-inclusive";
		checkbox.addEventListener("change", () => {
			this.inclusive = checkbox.checked;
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
		this.opts.onSubmit(value, this.inclusive, this.outOfOrderIntended);
	}
}
