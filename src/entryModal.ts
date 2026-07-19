import { App, Modal, Setting } from "obsidian";

export interface EntryModalOptions {
	/** the series being logged, e.g. "Severance" */
	seriesName: string;
	/** the unit noun for this type, e.g. "episode", "page" */
	typeLabel: string;
	/** the type's marker emoji, shown in the header chip */
	emoji: string;
	/** pre-filled input — the next single position */
	suggested: string;
	/** the "from" position shown on the inclusive toggle label */
	startToken: string;
	inclusiveDefault: boolean;
	/** the marker stamped on an out-of-order entry, shown on that toggle's label */
	outOfOrderMarker: string;
	/** live check: does the typed text land out of order? drives the inline hint. */
	evaluate?: (value: string) => boolean;
	onSubmit: (value: string, inclusive: boolean, outOfOrderIntended: boolean) => void;
}

export class EntryInputModal extends Modal {
	private inputEl!: HTMLInputElement;
	private oooHintEl!: HTMLElement;
	private inclusive: boolean;
	private outOfOrderIntended = false;

	constructor(app: App, private opts: EntryModalOptions) {
		super(app);
		this.inclusive = opts.inclusiveDefault;
	}

	onOpen(): void {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.addClass("dogear-log-modal");

		// --- header: type-emoji chip + series name + unit label ---
		const header = contentEl.createDiv({ cls: "dogear-modal-header" });
		header.createDiv({ cls: "dogear-modal-emoji", text: this.opts.emoji });
		const heading = header.createDiv({ cls: "dogear-modal-heading" });
		heading.createDiv({ cls: "dogear-modal-title", text: this.opts.seriesName });
		heading.createDiv({ cls: "dogear-modal-subtitle", text: `Log ${this.opts.typeLabel}` });

		// --- the position input, prominent, with a "next up" hint ---
		const field = contentEl.createDiv({ cls: "dogear-field" });
		this.inputEl = field.createEl("input", { type: "text", cls: "dogear-entry-input" });
		this.inputEl.value = this.opts.suggested;
		this.inputEl.addEventListener("keydown", (evt) => {
			if (evt.key === "Enter") {
				evt.preventDefault();
				this.submit();
			}
		});
		this.inputEl.addEventListener("input", () => this.refreshHint());
		field.createDiv({ cls: "dogear-field-hint", text: `next up · ${this.opts.suggested}` });

		// --- options card: two native toggles with a divider between them ---
		const options = contentEl.createDiv({ cls: "dogear-options" });

		const ooo = new Setting(options)
			.setName("Adding out of order")
			.setDesc(`Log this jump on purpose — no ${this.opts.outOfOrderMarker}`)
			.addToggle((t) =>
				t.setValue(this.outOfOrderIntended).onChange((v) => {
					this.outOfOrderIntended = v;
					this.refreshHint();
				})
			);
		this.oooHintEl = ooo.nameEl.createSpan({ cls: "dogear-badge" });

		new Setting(options)
			.setName("Inclusive range")
			.setDesc(`Everything from ${this.opts.startToken} up to here`)
			.addToggle((t) =>
				t.setValue(this.inclusive).onChange((v) => {
					this.inclusive = v;
				})
			);

		// --- footer: primary action + a keyboard hint ---
		const footer = contentEl.createDiv({ cls: "dogear-modal-footer" });
		footer.createSpan({ cls: "dogear-kbd-hint", text: "↵ to log" });
		const submitBtn = footer.createEl("button", { text: "Log dogear", cls: "mod-cta" });
		submitBtn.addEventListener("click", () => this.submit());

		this.refreshHint();
		this.inputEl.focus();
		this.inputEl.select();
	}

	/** Light the out-of-order row when the typed position jumps AND the user hasn't
	 *  already declared the jump — a nudge, never a block. */
	private refreshHint(): void {
		const jumps = !this.outOfOrderIntended && (this.opts.evaluate?.(this.inputEl.value.trim()) ?? false);
		this.oooHintEl.toggleClass("is-visible", jumps);
		this.oooHintEl.setText(jumps ? "looks out of order" : "");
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
