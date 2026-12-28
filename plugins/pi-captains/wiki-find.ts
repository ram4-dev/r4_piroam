// Looking for words in the text of all the pages, line by line: for the captain's `find_text`. No I/O.

import { FOUND_CHARS, FOUND_MAX, type FoundLine, type StoredPage, type TextFound } from "./wiki-contract.ts";
import { fold, isEmptyWord, WORD } from "./wiki-words.ts";

const LINE_MAX = 240;
/** How much of a long line comes before what was looked for. */
const LEAD = 80;
const SOURCE_MAX = 80;

/** The words of `text` that count, each as the start it shares with its other forms; numbers and codes as they are. */
function stems(text: string): string[] {
	const words = fold(text).match(WORD) ?? [];
	return [...new Set(words.filter((word) => !isEmptyWord(word)).map(stem))];
}
const stem = (word: string) =>
	/\p{N}/u.test(word) || word.length < 5 ? word : word.slice(0, Math.max(4, word.length - 2));

/** Where a word of `text`, already folded, starts with `wanted`; a number has to be the whole of it. -1: nowhere. */
function whereIs(text: string, wanted: string): number {
	const isWhole = /\p{N}/u.test(wanted) || wanted.length < 4;
	for (let at = text.indexOf(wanted); at !== -1; at = text.indexOf(wanted, at + 1)) {
		const isStart = at === 0 || !/[\p{L}\p{N}]/u.test(text[at - 1]!);
		if (isStart && !(isWhole && /[\p{L}\p{N}]/u.test(text[at + wanted.length] ?? " "))) return at;
	}
	return -1;
}
const has = (text: string, wanted: string) => whereIs(text, wanted) !== -1;

export type Line = { readonly page: StoredPage; readonly line: number; readonly text: string };

const linesOf = (page: StoredPage): Line[] =>
	page.text.split("\n").flatMap((text, at) => (text.trim() === "" ? [] : [{ page, line: at + 1, text }]));

const dayOf = (at: number) => new Date(at).toISOString().slice(0, 10);

/** The line as it is shown; of a long one, the part with the first of `wanted` that is there. */
export function shown({ page, line, text }: Line, wanted: readonly string[]): FoundLine {
	return {
		page: page.name,
		line,
		text: partOf(text.trim(), wanted),
		...(page.at === 0 ? {} : { changed: dayOf(page.at) }),
		...(page.sources.length === 0
			? {}
			: { sources: page.sources.slice(0, 2).map((each) => each.slice(0, SOURCE_MAX)) }),
	};
}

function partOf(text: string, wanted: readonly string[]): string {
	if (text.length <= LINE_MAX) return text;
	// Folding may take marks away: near enough to where it is in the text, for the part is wider than that.
	const said = fold(text);
	const at = wanted.map((each) => whereIs(said, each)).find((each) => each !== -1) ?? 0;
	const from = Math.min(Math.max(0, at - LEAD), text.length - LINE_MAX);
	const end = from + LINE_MAX;
	return `${from === 0 ? "" : "…"}${text.slice(from, end)}${end < text.length ? "…" : ""}`;
}

/**
 * The lines that say `text`: those with it as it was typed; else those with the most of its words, at least half, the
 * page's name counting as part of each of its lines. Case, accents and a word's ending don't matter. They take `most`
 * characters at most. It yields now and then, for whoever runs it to let others go on (`wiki-slices.ts`).
 */
export function* findText(
	pages: readonly StoredPage[],
	text: string,
	most = FOUND_CHARS,
): Generator<undefined, TextFound> {
	const typed = fold(text).trim();
	const words = stems(text);
	const ranked: { each: Line; score: number }[] = [];
	for (const page of pages) {
		const name = `${fold(page.name.replaceAll("-", " "))} `;
		const inName = new Set(words.filter((word) => has(name, word)));
		for (const each of linesOf(page)) {
			const said = fold(each.text);
			if (typed !== "" && has(said, typed)) ranked.push({ each, score: words.length + 1 });
			else {
				const here = words.filter((word) => has(said, word));
				const score = here.length + [...inName].filter((word) => !here.includes(word)).length;
				if (here.length > 0 && score * 2 >= words.length) ranked.push({ each, score });
			}
			if (each.line % 64 === 0) yield;
		}
		yield;
	}
	const best = ranked.reduce((most, { score }) => Math.max(most, score), 0);
	// Where some line has all or nearly all of it, those with half are noise. Of two words one is half: it counts only
	// beside a line with both, which it may correct.
	const nearly = words.length > 2 ? best - 1 : best;
	const beside = new Set(ranked.filter(({ score }) => score === best).map(({ each }) => each.page));
	const good = ranked
		.filter(({ each, score }) => score >= nearly || (score >= best - 1 && beside.has(each.page)))
		.sort((a, b) => b.score - a.score);
	const lines: FoundLine[] = [];
	let left = most;
	for (const { each } of good.slice(0, FOUND_MAX)) {
		const line = shown(each, [typed, ...words]);
		left -= JSON.stringify(line).length;
		if (left < 0) break;
		lines.push(line);
	}
	return { text, lines, more: good.length - lines.length };
}
