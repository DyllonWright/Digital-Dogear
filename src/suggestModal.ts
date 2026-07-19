import { App, SuggestModal, prepareFuzzySearch } from "obsidian";
import { addDays } from "./heatmap";
import { MediaType } from "./types";

declare const window: Window & { moment: (...args: unknown[]) => { format(fmt: string): string } };

export interface SeriesChoice {
	name: string;
	typeId: string;
	isNew: boolean;
}

/** At-a-glance data for one known series, resolved lazily as a row renders. */
export interface SeriesGlance {
	/** latest logged position token ("p89", "S02E01"), or null if unknown */
	latest: string | null;
	/** ISO day => one tooltip line per that day's entry, for the activity squares */
	byDay: Map<string, string[]>;
}

/** How many trailing days of activity squares the picker shows per series. */
const GLANCE_DAYS = 14;

export class SeriesSuggestModal extends SuggestModal<SeriesChoice> {
	constructor(
		app: App,
		private known: { name: string; typeId: string }[],
		private enabledTypes: MediaType[],
		private onChoose: (choice: SeriesChoice) => void,
		private glanceOf?: (typeId: string, name: string) => SeriesGlance
	) {
		super(app);
		this.setPlaceholder("Series, book, podcast… name");
	}

	getSuggestions(query: string): SeriesChoice[] {
		const q = query.trim();
		// empty query: known series already arrive most-recently-used first (R2)
		if (!q) {
			return this.known.map((k) => ({ ...k, isNew: false }));
		}

		const fuzzy = prepareFuzzySearch(q);
		const results: SeriesChoice[] = this.known
			.map((k) => ({ k, match: fuzzy(k.name) }))
			.filter((r) => r.match !== null)
			.sort((a, b) => (b.match?.score ?? 0) - (a.match?.score ?? 0))
			.map((r) => ({ ...r.k, isNew: false }));

		const exactExists = this.known.some((k) => k.name.toLowerCase() === q.toLowerCase());
		if (!exactExists) {
			// offer a "new" row per enabled type so any medium can start
			for (const type of this.enabledTypes) {
				results.push({ name: q, typeId: type.id, isNew: true });
			}
		}
		return results;
	}

	renderSuggestion(choice: SeriesChoice, el: HTMLElement): void {
		const type = this.enabledTypes.find((t) => t.id === choice.typeId);
		const emoji = type?.emoji ?? "•";
		if (choice.isNew) {
			el.createEl("div", { text: `+ New ${type?.label ?? "entry"} (${emoji}): ${choice.name}` });
			return;
		}

		const glance = this.glanceOf?.(choice.typeId, choice.name);
		const row = el.createDiv({ cls: "dogear-suggest-row" });
		const label = row.createDiv({ cls: "dogear-suggest-label" });
		label.createSpan({ text: `${emoji} ${choice.name}` });
		if (glance?.latest) label.createSpan({ cls: "dogear-suggest-pos", text: glance.latest });

		if (glance) this.renderActivityStrip(row, glance.byDay);
	}

	/** A short run of trailing days: filled when this series was logged that day,
	 *  unfilled otherwise; each square's hover lists that day's entries. */
	private renderActivityStrip(row: HTMLElement, byDay: Map<string, string[]>): void {
		const strip = row.createDiv({ cls: "dogear-suggest-activity" });
		const today = window.moment().format("YYYY-MM-DD");
		for (let i = GLANCE_DAYS - 1; i >= 0; i--) {
			const day = addDays(today, -i);
			const entries = byDay.get(day);
			const box = strip.createDiv({ cls: "dogear-suggest-sq" });
			if (entries && entries.length) {
				box.addClass("dogear-suggest-sq--on");
				box.setAttr("title", `${day}\n${entries.join("\n")}`);
			} else {
				box.setAttr("title", `${day}: —`);
			}
		}
	}

	onChooseSuggestion(choice: SeriesChoice): void {
		this.onChoose(choice);
	}
}
