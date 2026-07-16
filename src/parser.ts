import {
	DigitalDogearSettings,
	DogearChainItem,
	EpisodeSpec,
	PageSpec,
	ParsedDogearLine,
	PointerEntry,
	SeriesKind,
} from "./types";

const TIME_TOKEN = "(\\d{1,2}:\\d{2})";
const NAME_TOKEN = "\\[\\[([^\\]]+)\\]\\]";

const FULL_EPISODE_RE = /^S(\d{1,3})EP?(\d{1,4})$/i;
const CHAIN_EPISODE_RE = /^EP?(\d{1,4})$/i;
const PAGE_RE = /^p(\d{1,6})$/i;

function buildLineRegex(): RegExp {
	// bullet, time, emoji token, [[name]], rest-of-line (chain spec + optional warning)
	return new RegExp(`^(\\s*-\\s*)${TIME_TOKEN}\\s+(\\S+)\\s+${NAME_TOKEN}\\s+([^\\n]*?)\\s*$`);
}

function resolveKind(
	emojiToken: string,
	settings: DigitalDogearSettings
): SeriesKind | null {
	if (emojiToken === settings.showEmoji) return "show";
	if (emojiToken === settings.bookEmoji) return "book";
	return null;
}

function parseChainTokens(tokens: string[], kind: SeriesKind): DogearChainItem[] | null {
	const items: DogearChainItem[] = [];
	let runningSeason: number | null = null;

	for (const token of tokens) {
		if (kind === "book") {
			const m = PAGE_RE.exec(token);
			if (!m) return null;
			items.push({ raw: token, page: { page: parseInt(m[1], 10) } });
			continue;
		}

		const full = FULL_EPISODE_RE.exec(token);
		if (full) {
			runningSeason = parseInt(full[1], 10);
			items.push({
				raw: token,
				episode: { season: runningSeason, episode: parseInt(full[2], 10) },
			});
			continue;
		}

		const chained = CHAIN_EPISODE_RE.exec(token);
		if (chained && runningSeason !== null) {
			items.push({
				raw: token,
				episode: { season: runningSeason, episode: parseInt(chained[1], 10) },
			});
			continue;
		}

		return null;
	}

	return items.length > 0 ? items : null;
}

export function parseDogearLine(
	line: string,
	settings: DigitalDogearSettings
): ParsedDogearLine | null {
	const lineRe = buildLineRegex();
	const match = lineRe.exec(line);
	if (!match) return null;

	const [, bullet, time, emojiToken, name, restRaw] = match;
	const kind = resolveKind(emojiToken, settings);
	if (!kind) return null;

	let rest = restRaw.trim();
	let hasWarning = false;
	const warningEmoji = settings.warningEmoji;
	if (rest.endsWith(warningEmoji)) {
		hasWarning = true;
		rest = rest.slice(0, rest.length - warningEmoji.length).trim();
	}

	if (!rest) return null;
	const tokens = rest.split(",").map((t) => t.trim()).filter((t) => t.length > 0);
	const items = parseChainTokens(tokens, kind);
	if (!items) return null;

	return { raw: line, bullet, time, kind, name, items, hasWarning };
}

export function findDogearLines(
	content: string,
	settings: DigitalDogearSettings
): { lineNumber: number; parsed: ParsedDogearLine }[] {
	const lines = content.split("\n");
	const results: { lineNumber: number; parsed: ParsedDogearLine }[] = [];
	for (let i = 0; i < lines.length; i++) {
		const parsed = parseDogearLine(lines[i], settings);
		if (parsed) results.push({ lineNumber: i, parsed });
	}
	return results;
}

export function pad2(n: number): string {
	return n < 10 ? `0${n}` : `${n}`;
}

export function formatFullEpisodeToken(season: number, episode: number): string {
	return `S${pad2(season)}E${pad2(episode)}`;
}

export function formatChainEpisodeToken(episode: number): string {
	return `E${pad2(episode)}`;
}

export function formatPageToken(page: number): string {
	return `p${page}`;
}

export function buildNewDogearLine(opts: {
	time: string;
	emoji: string;
	name: string;
	entryToken: string;
	warning: boolean;
	warningEmoji: string;
}): string {
	const base = `- ${opts.time} ${opts.emoji} [[${opts.name}]] ${opts.entryToken}`;
	return opts.warning ? `${base} ${opts.warningEmoji}` : base;
}

export function buildChainedLine(
	parsed: ParsedDogearLine,
	emoji: string,
	newToken: string,
	warning: boolean,
	warningEmoji: string
): string {
	const existingTokens = parsed.items.map((i) => i.raw);
	const allTokens = [...existingTokens, newToken].join(", ");
	const base = `${parsed.bullet}${parsed.time} ${emoji} [[${parsed.name}]] ${allTokens}`;
	return warning ? `${base} ${warningEmoji}` : base;
}

export function parseSingleToken(
	raw: string,
	kind: SeriesKind,
	contextSeason?: number
): DogearChainItem | null {
	const trimmed = raw.trim();
	if (kind === "book") {
		const m = PAGE_RE.exec(trimmed);
		if (!m) return null;
		return { raw: trimmed, page: { page: parseInt(m[1], 10) } };
	}

	const full = FULL_EPISODE_RE.exec(trimmed);
	if (full) {
		return {
			raw: trimmed,
			episode: { season: parseInt(full[1], 10), episode: parseInt(full[2], 10) },
		};
	}

	const chained = CHAIN_EPISODE_RE.exec(trimmed);
	if (chained && contextSeason !== undefined) {
		return {
			raw: trimmed,
			episode: { season: contextSeason, episode: parseInt(chained[1], 10) },
		};
	}

	return null;
}

export function expectedNextEpisode(pointer: EpisodeSpec): EpisodeSpec {
	return { season: pointer.season, episode: pointer.episode + 1 };
}

export function expectedNextPage(pointer: PageSpec): PageSpec {
	return { page: pointer.page + 1 };
}

export function isSequenceBreak(
	pointerEntry: PointerEntry | undefined,
	kind: SeriesKind,
	newItem: EpisodeSpec | PageSpec
): boolean {
	if (!pointerEntry) return false;

	if (kind === "show") {
		const pointer = pointerEntry.episode;
		const next = newItem as EpisodeSpec;
		if (!pointer) return false;
		if (next.season !== pointer.season) return false;
		return next.episode !== pointer.episode + 1;
	}

	const pointer = pointerEntry.page;
	const next = newItem as PageSpec;
	if (!pointer) return false;
	return next.page !== pointer.page + 1;
}
