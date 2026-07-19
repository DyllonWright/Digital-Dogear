import { App, SuggestModal, prepareFuzzySearch } from "obsidian";
import { MediaType } from "./types";

export interface SeriesChoice {
	name: string;
	typeId: string;
	isNew: boolean;
}

export class SeriesSuggestModal extends SuggestModal<SeriesChoice> {
	constructor(
		app: App,
		private known: { name: string; typeId: string }[],
		private enabledTypes: MediaType[],
		private onChoose: (choice: SeriesChoice) => void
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
		el.createEl("div", { text: `${emoji} ${choice.name}` });
	}

	onChooseSuggestion(choice: SeriesChoice): void {
		this.onChoose(choice);
	}
}
