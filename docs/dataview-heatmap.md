# Dogear history heatmap (Dataview)

A GitHub-style contribution graph of your logging over the last ~53 weeks — one square per day, darker for more dogears logged. Needs the [Dataview](https://github.com/blacksmithgu/obsidian-dataview) plugin with **JavaScript queries** enabled (Dataview settings → Enable JavaScript Queries).

Drop this block into any note. It matches dogear lines structurally — a timestamp, an emoji, a `[[wikilink]]`, and a token — so it counts both bulleted and bulletless lines and survives custom emoji.

````markdown
```dataviewjs
// Digital Dogear — contribution heatmap (last ~53 weeks)
const DOGEAR = /^\s*(?:-\s*)?\d{1,2}:\d{2}\s+\S+\s+\[\[[^\]]+\]\]\s+\S/;
const DATE_IN_NAME = /(\d{4})-(\d{2})-(\d{2})/;

const counts = new Map();
for (const p of dv.pages()) {
	let content;
	try { content = await dv.io.load(p.file.path); } catch (e) { continue; }
	if (!content || !content.includes("[[")) continue;
	let day;
	const m = DATE_IN_NAME.exec(p.file.name);
	if (m) day = `${m[1]}-${m[2]}-${m[3]}`;
	else if (p.file.day) day = p.file.day.toFormat("yyyy-MM-dd");
	else day = window.moment(p.file.ctime.toMillis ? p.file.ctime.toMillis() : p.file.ctime).format("YYYY-MM-DD");
	for (const line of content.split("\n")) {
		if (DOGEAR.test(line)) counts.set(day, (counts.get(day) ?? 0) + 1);
	}
}

const COLORS = ["var(--background-modifier-border)", "#9be9a8", "#40c463", "#30a14e", "#216e39"];
const bucket = (n) => n === 0 ? 0 : n <= 2 ? 1 : n <= 4 ? 2 : n <= 6 ? 3 : 4;
const today = window.moment().startOf("day");
const start = today.clone().subtract(52, "weeks").startOf("week");
const weeks = [];
let cur = start.clone(), total = 0;
while (cur.isSameOrBefore(today)) {
	const col = [];
	for (let d = 0; d < 7; d++) {
		const key = cur.format("YYYY-MM-DD");
		const n = cur.isAfter(today) ? -1 : (counts.get(key) ?? 0);
		if (n > 0) total += n;
		col.push({ key, n });
		cur.add(1, "day");
	}
	weeks.push(col);
}

const wrap = dv.container.createEl("div");
wrap.style.cssText = "overflow-x:auto;padding:0.5rem 0";
const grid = wrap.createEl("div");
grid.style.cssText = "display:grid;grid-auto-flow:column;grid-template-rows:repeat(7,12px);gap:3px;width:max-content";
for (const col of weeks) for (const cell of col) {
	const box = grid.createEl("div");
	const hidden = cell.n < 0;
	box.style.cssText = `width:12px;height:12px;border-radius:2px;background:${hidden ? "transparent" : COLORS[bucket(cell.n)]}`;
	if (!hidden) box.title = `${cell.key}: ${cell.n} dogear${cell.n === 1 ? "" : "s"}`;
}
const legend = dv.container.createEl("div");
legend.style.cssText = "display:flex;align-items:center;gap:6px;margin-top:8px;font-size:12px;opacity:0.75";
legend.createEl("span", { text: `${total} dogears logged · ` });
legend.createEl("span", { text: "less" });
for (const c of COLORS) { const s = legend.createEl("span"); s.style.cssText = `width:12px;height:12px;border-radius:2px;background:${c}`; }
legend.createEl("span", { text: "more" });
```
````

Each square carries a tooltip (`2026-07-19: 3 dogears`). The color buckets are 0 / 1-2 / 3-4 / 5-6 / 7+ per day; adjust `bucket()` to taste.
