export type SeriesKind = "show" | "book";

export type InsertTarget = "cursor" | "daily-note";

export interface DigitalDogearSettings {
	gapThresholdMinutes: number;
	sequenceWarningEnabled: boolean;
	showEmoji: string;
	bookEmoji: string;
	warningEmoji: string;
	insertTarget: InsertTarget;
}

export const DEFAULT_SETTINGS: DigitalDogearSettings = {
	gapThresholdMinutes: 120,
	sequenceWarningEnabled: true,
	showEmoji: "📺", // 📺
	bookEmoji: "🔖", // 🔖
	warningEmoji: "🟡", // 🟡
	insertTarget: "cursor",
};

export interface EpisodeSpec {
	season: number;
	episode: number;
}

export interface PageSpec {
	page: number;
}

export interface DogearChainItem {
	raw: string;
	episode?: EpisodeSpec;
	page?: PageSpec;
}

export interface ParsedDogearLine {
	raw: string;
	bullet: string;
	time: string;
	kind: SeriesKind;
	name: string;
	items: DogearChainItem[];
	hasWarning: boolean;
}

export interface PointerEntry {
	name: string;
	kind: SeriesKind;
	episode?: EpisodeSpec;
	page?: PageSpec;
	date: string;
	time: string;
	filePath: string;
	lineNumber: number;
}
