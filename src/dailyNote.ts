import { App, TFile } from "obsidian";

declare const window: Window & { moment: (...args: unknown[]) => { format(fmt: string): string } };

interface DailyNotesPluginInstance {
	options?: { format?: string; folder?: string };
}

interface InternalPluginsHost {
	getPluginById(id: string): { enabled: boolean; instance?: DailyNotesPluginInstance } | undefined;
}

export async function getOrCreateDailyNote(app: App): Promise<TFile | null> {
	const internalPlugins = (app as unknown as { internalPlugins: InternalPluginsHost }).internalPlugins;
	const dailyNotes = internalPlugins?.getPluginById?.("daily-notes");
	if (!dailyNotes || !dailyNotes.enabled) return null;

	const options = dailyNotes.instance?.options ?? {};
	const format = options.format || "YYYY-MM-DD";
	const folder = options.folder ? options.folder.replace(/\/$/, "") : "";
	const fileName = window.moment().format(format);
	const path = folder ? `${folder}/${fileName}.md` : `${fileName}.md`;

	const existing = app.vault.getAbstractFileByPath(path);
	if (existing instanceof TFile) return existing;

	return app.vault.create(path, "");
}
