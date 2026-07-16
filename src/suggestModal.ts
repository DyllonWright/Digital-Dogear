import { App, SuggestModal, prepareFuzzySearch } from "obsidian";
import { SeriesKind } from "./types";

export interface SeriesChoice {
	name: string;
	kind: SeriesKind;
	isNew: boolean;
}

export class SeriesSuggestModal extends SuggestModal<SeriesChoice> {
	constructor(
		app: App,
		private known: { name: string; kind: SeriesKind }[],
		private onChoose: (choice: SeriesChoice) => void
	) {
		super(app);
		this.setPlaceholder("Series or book name…");
	}

	getSuggestions(query: string): SeriesChoice[] {
		const q = query.trim();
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
			results.push({ name: q, kind: "show", isNew: true });
			results.push({ name: q, kind: "book", isNew: true });
		}

		return results;
	}

	renderSuggestion(choice: SeriesChoice, el: HTMLElement): void {
		if (choice.isNew) {
			const label = choice.kind === "show" ? "New show" : "New book";
			el.createEl("div", { text: `+ ${label}: ${choice.name}` });
			return;
		}
		const emoji = choice.kind === "show" ? "📺" : "🔖";
		el.createEl("div", { text: `${emoji} ${choice.name}` });
	}

	onChooseSuggestion(choice: SeriesChoice): void {
		this.onChoose(choice);
	}
}
