// What a site's robots.txt lets a program like this one open (RFC 9309). Read once a day for each site.

const TOKEN = "pi-feed";
export type Rule = { readonly allow: boolean; readonly path: string };

/** The rules for us: those of our own name if there are some, else those for everybody. */
export function rulesIn(text: string): readonly Rule[] {
	const ours: Rule[] = [];
	const all: Rule[] = [];
	let named = false;
	let to: Rule[][] = [];
	/** Several names in a row share what comes below. */
	let naming = false;
	for (const row of text.slice(0, 500_000).split(/\r\n?|\n/)) {
		const [, name = "", value = ""] = /^\s*([a-z-]+)\s*:([^#]*)/i.exec(row) ?? [];
		const field = name.toLowerCase();
		if (field === "user-agent") {
			if (!naming) to = [];
			naming = true;
			const who = value.trim().toLowerCase();
			if (who === "*") to.push(all);
			if (who === TOKEN) {
				named = true;
				to.push(ours);
			}
		} else if (field === "allow" || field === "disallow") {
			naming = false;
			const path = value.trim();
			if (path !== "") for (const rules of to) rules.push({ allow: field === "allow", path });
		}
	}
	return named ? ours : all;
}
/** `*` is anything and a last `$` is the end; each part is looked for once, going forward. */
function matches(path: string, rule: string): boolean {
	const ends = rule.endsWith("$");
	const parts = (ends ? rule.slice(0, -1) : rule).split("*");
	if (!path.startsWith(parts[0]!)) return false;
	let at = parts[0]!.length;
	for (const part of parts.slice(1, -1)) {
		const found = path.indexOf(part, at);
		if (found < 0) return false;
		at = found + part.length;
	}
	if (parts.length === 1) return !ends || at === path.length;
	const last = parts.at(-1)!;
	return ends ? path.length - last.length >= at && path.endsWith(last) : path.indexOf(last, at) >= 0;
}
/** The longest rule that fits decides, and between two as long, the one that lets in. */
export function lets(rules: readonly Rule[], path: string): boolean {
	let best: Rule | undefined;
	for (const rule of rules) {
		if (!matches(path, rule.path)) continue;
		const longer = rule.path.length - (best?.path.length ?? -1);
		if (longer > 0 || (longer === 0 && rule.allow)) best = rule;
	}
	return best?.allow ?? true;
}
