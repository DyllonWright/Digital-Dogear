import { App, Modal } from "obsidian";

export interface EntryModalOptions {
	/** the series being logged, e.g. "The Bear" */
	seriesName: string;
	/** the unit noun for this type, e.g. "episode", "page", "lesson" */
	typeLabel: string;
	/** the type's marker emoji, shown in the header chip */
	emoji: string;
	/** pre-filled input — the next single position (auto-suggested) */
	suggested: string;
	/** the last position reached, shown as "previous {label} {token}"; null if new */
	previousToken: string | null;
	/** the "from" position shown on the inclusive toggle label */
	startToken: string;
	inclusiveDefault: boolean;
	/** the marker stamped on an out-of-order entry, shown on that checkbox's label */
	outOfOrderMarker: string;
	/** live check: does the typed text land out of order? drives the auto-reveal. */
	evaluate?: (value: string) => boolean;
	/** paint this series' history heatmap into the given element (may no-op if new) */
	renderActivity?: (el: HTMLElement) => void;
	onSubmit: (value: string, inclusive: boolean, outOfOrderIntended: boolean) => void;
}

export class EntryInputModal extends Modal {
	private inputEl!: HTMLInputElement;
	private optionsBodyEl!: HTMLElement;
	private summaryEl!: HTMLElement;
	private oooRowEl!: HTMLElement;
	private oooBadgeEl!: HTMLElement;
	private oooCheckbox!: HTMLInputElement;
	private inclusive: boolean;
	private outOfOrderIntended = false;
	private expanded = false;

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

		// --- the position input ---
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

		// hint: "previous {label} {prev}  │  next up {suggested} · auto" (prev omitted if new)
		const hint = field.createDiv({ cls: "dogear-field-hint" });
		if (this.opts.previousToken) {
			hint.createSpan({ text: `previous ${this.opts.typeLabel} ` });
			hint.createSpan({ cls: "dogear-hint-token", text: this.opts.previousToken });
			hint.createSpan({ cls: "dogear-hint-sep", text: "│" });
		}
		hint.createSpan({ text: "next up " });
		hint.createSpan({ cls: "dogear-hint-token", text: this.opts.suggested });
		hint.createSpan({ cls: "dogear-hint-auto", text: "auto" });

		// --- options: collapsed by default (progressive disclosure); auto-opens when
		//     the typed position stops making sequential sense ---
		const disclosure = contentEl.createDiv({ cls: "dogear-disclosure" });
		this.summaryEl = disclosure.createDiv({ cls: "dogear-disclosure-summary" });
		this.summaryEl.createSpan({ cls: "dogear-disclosure-chevron", text: "›" });
		this.summaryEl.createSpan({ cls: "dogear-disclosure-label", text: "Options" });
		this.summaryEl.addEventListener("click", () => this.setExpanded(!this.expanded));

		this.optionsBodyEl = disclosure.createDiv({ cls: "dogear-disclosure-body" });

		this.oooRowEl = this.optionsBodyEl.createDiv({ cls: "dogear-check-row" });
		this.oooCheckbox = this.oooRowEl.createEl("input", { type: "checkbox" });
		this.oooCheckbox.checked = this.outOfOrderIntended;
		const oooText = this.oooRowEl.createDiv({ cls: "dogear-check-text" });
		const oooTitle = oooText.createDiv({ cls: "dogear-check-title" });
		oooTitle.createSpan({ text: "Adding out of order" });
		this.oooBadgeEl = oooTitle.createSpan({ cls: "dogear-badge", text: "" });
		oooText.createDiv({ cls: "dogear-check-desc", text: `Log this jump on purpose — no ${this.opts.outOfOrderMarker}` });
		this.oooCheckbox.addEventListener("change", () => {
			this.outOfOrderIntended = this.oooCheckbox.checked;
			this.refreshHint();
		});
		this.oooRowEl.addEventListener("click", (e) => {
			if (e.target !== this.oooCheckbox) this.oooCheckbox.click();
		});

		const incRow = this.optionsBodyEl.createDiv({ cls: "dogear-check-row" });
		const incCheckbox = incRow.createEl("input", { type: "checkbox" });
		incCheckbox.checked = this.inclusive;
		const incText = incRow.createDiv({ cls: "dogear-check-text" });
		incText.createDiv({ cls: "dogear-check-title", text: "Inclusive range" });
		incText.createDiv({ cls: "dogear-check-desc", text: `Everything from ${this.opts.startToken} up to here` });
		incCheckbox.addEventListener("change", () => {
			this.inclusive = incCheckbox.checked;
		});
		incRow.addEventListener("click", (e) => {
			if (e.target !== incCheckbox) incCheckbox.click();
		});

		// --- this series' history heatmap, filling the lower area ---
		if (this.opts.renderActivity) {
			const activity = contentEl.createDiv({ cls: "dogear-modal-activity" });
			this.opts.renderActivity(activity);
		}

		// --- footer: keyboard hint + primary action ---
		const footer = contentEl.createDiv({ cls: "dogear-modal-footer" });
		footer.createSpan({ cls: "dogear-kbd-hint", text: "↵ to log" });
		const submitBtn = footer.createEl("button", { text: "Log dogear", cls: "mod-cta" });
		submitBtn.addEventListener("click", () => this.submit());

		this.setExpanded(false);
		this.refreshHint();
		this.inputEl.focus();
		this.inputEl.select();
	}

	private setExpanded(v: boolean): void {
		this.expanded = v;
		this.optionsBodyEl.toggleClass("is-open", v);
		this.summaryEl.toggleClass("is-open", v);
	}

	/** When the typed position jumps AND the user hasn't declared it, flag the
	 *  out-of-order row and auto-open the options so the choice sits in front of them. */
	private refreshHint(): void {
		const jumps = !this.outOfOrderIntended && (this.opts.evaluate?.(this.inputEl.value.trim()) ?? false);
		this.oooBadgeEl.toggleClass("is-visible", jumps);
		this.oooBadgeEl.setText(jumps ? "out of order" : "");
		this.oooRowEl.toggleClass("is-flagged", jumps);
		if (jumps && !this.expanded) this.setExpanded(true);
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
