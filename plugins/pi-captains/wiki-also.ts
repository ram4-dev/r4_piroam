// Where else the other pages still have the words a captain just took out of one, so that it puts right there too what
// no longer holds. It doesn't guess which of them matter: it looks for each as it was written, shows the lines most like
// the one that changed, and says how many there are of the rest. No I/O.

import type { FoundLine, StoredPage } from "./wiki-contract.ts";
import { type Line, shown } from "./wiki-find.ts";
import { fold, isEmptyWord, WORD } from "./wiki-words.ts";

/** Lines shown, and words whose count is told. */
const ALSO_MAX = 6;
const WORDS_MAX = 10;
/** Lines of the page looked at, of all that changed. */
const CHANGES_MAX = 60;
/** How long it looks, in all: what it had no time for, it says. */
const LOOK_MS = 300;

/** A word that is out, and how much of it the other pages still have. */
export type StillSaid = { readonly word: string; readonly lines: number; readonly pages: number };
export type Also = {
	/** The lines most like what changed, best first. */
	readonly lines: readonly FoundLine[];
	/** The words not all of whose lines are there, the least said first. */
	readonly still: readonly StillSaid[];
	/** Words there was no room to tell of. */
	readonly more: number;
	/** Not all was looked at: the counts may be higher. */
	readonly isPart: boolean;
};

/** What the new line tells of before: `(antes, 7461)`, `ya no Ivo`. It is as good as out. */
const BEFORE =
	/(?<!\p{L})(?:antes(?! del? )|antigu[ao]|anterior|era|eran|ya no|dejo de|en vez de|en lugar de|reemplaza a?|was|were|formerly|previously|no longer|instead of|used to be)(?!\p{L})[^;)\n]*?(?=[;)]|\. |$)/gu;

/** The words of a line that count, folded, each with how it was written: numbers and codes whole and by their parts. */
function wordsOf(text: string): Map<string, string> {
	const words = new Map<string, string>();
	const put = (word: string, said: string) => {
		if (!isEmptyWord(word) && !words.has(oneOf(word))) words.set(oneOf(word), said);
	};
	for (const [said] of text.matchAll(WORD)) {
		const word = fold(said);
		put(word, said);
		// `https://faro.test/v2` is said where `faro.test` is, `puerto:7461` where `7461` is.
		if (/\p{L}/u.test(word)) for (const part of said.split(/[:/@,]+/)) if (part !== said) put(fold(part), part);
	}
	return words;
}
/** `1.800` as `1800`; `afiches` as `afiche`. */
const oneOf = (word: string) =>
	/^\d{1,3}(?:[.,]\d{3})+$/.test(word)
		? word.replace(/[.,]/g, "")
		: word.length > 4 && word.endsWith("s") && !/\p{N}/u.test(word)
			? word.slice(0, -1)
			: word;
/** The same, less what the line itself tells of before. */
const nowIn = (text: string) => wordsOf(fold(text).replace(BEFORE, " "));

/** A line that changed: the words it lost, as they were written, and all it was about, its page's name too. */
type Change = { readonly out: ReadonlyMap<string, string>; readonly about: ReadonlySet<string> };

type Word = { said: string; lines: number; pages: number; last: string; best: Hit[] };
type Hit = { readonly line: Line; readonly score: number };

/** `clock`: for its time to be told. It yields now and then (`wiki-slices.ts`). */
export function* alsoSaid(
	pages: readonly StoredPage[],
	before: Pick<StoredPage, "text"> | undefined,
	after: StoredPage,
	clock: () => number = () => performance.now(),
): Generator<undefined, Also> {
	const end = clock() + LOOK_MS;
	const { changes, isAll } = yield* changesOf(before?.text ?? "", after);
	const out = new Map<string, Word>();
	const lostBy = new Map<string, Change[]>();
	for (const change of changes)
		for (const [word, said] of change.out) {
			out.set(word, { said, lines: 0, pages: 0, last: "", best: [] });
			// Of a word many lines lost, some are enough to compare with.
			const by = lostBy.get(word) ?? [];
			if (by.length < 8) lostBy.set(word, [...by, change]);
		}
	let isPart = !isAll;
	look: for (const page of out.size === 0 ? [] : pages) {
		if (page.key === after.key) continue;
		for (const [at, text] of page.text.split("\n").entries()) {
			if (at % 8 === 0) {
				yield;
				if (clock() > end) {
					isPart = true;
					break look;
				}
			}
			const words = wordsOf(text);
			for (const word of words.keys()) {
				const found = out.get(word);
				if (found === undefined) continue;
				found.lines++;
				if (found.last !== page.key) found.pages++;
				found.last = page.key;
				const score = Math.max(...lostBy.get(word)!.map(({ about }) => sharedBy(words, about)));
				if (found.best.length === ALSO_MAX && score <= found.best.at(-1)!.score) continue;
				found.best.push({ line: { page, line: at + 1, text }, score });
				found.best.sort((a, b) => b.score - a.score).splice(ALSO_MAX);
			}
		}
	}
	return { ...chosen([...out.values()].filter(({ lines }) => lines > 0)), isPart };
}

const sharedBy = (words: ReadonlyMap<string, string>, about: ReadonlySet<string>) => {
	let shared = 0;
	for (const word of words.keys()) if (about.has(word)) shared++;
	return shared;
};

/** Of each word its likest line, the least said first; then the likest of all. The rest is told by its count. */
function chosen(found: readonly Word[]): Omit<Also, "isPart"> {
	const rare = [...found].sort((a, b) => a.lines - b.lines);
	const all = rare.flatMap(({ best }) => best).sort((a, b) => b.score - a.score);
	const picked = new Map<string, Hit>();
	const keyOf = ({ line: { page, line } }: Hit) => `${page.key}:${line}`;
	for (const hit of [...rare.map(({ best }) => best[0]!), ...all])
		if (picked.size < ALSO_MAX) picked.set(keyOf(hit), hit);
	const lines = [...picked.values()].sort((a, b) => b.score - a.score);
	const said = rare.map(({ said }) => fold(said));
	const left = rare.filter(({ lines, best }) => lines > best.filter((hit) => picked.has(keyOf(hit))).length);
	return {
		lines: lines.map(({ line }) => shown(line, said)),
		still: left.slice(0, WORDS_MAX).map(({ said, lines, pages }) => ({ word: said, lines, pages })),
		more: Math.max(0, left.length - WORDS_MAX),
	};
}

/** The words each changed line lost: those of the line as it was that the one in its place doesn't have. */
function* changesOf(was: string, after: StoredPage): Generator<undefined, { changes: Change[]; isAll: boolean }> {
	const before = new Set(was.split("\n"));
	const is = new Set(after.text.split("\n"));
	const isText = (line: string) => line.trim() !== "";
	const put = [...is].filter((line) => !before.has(line) && isText(line));
	const out = [...before].filter((line) => !is.has(line) && isText(line));
	const name = [...wordsOf(after.name.replaceAll("-", " ")).keys()];
	yield;
	const kept: Map<string, string>[] = [];
	const said = new Set<string>();
	for (const [at, line] of [...is].entries()) {
		const words = nowIn(line);
		for (const word of words.keys()) said.add(word);
		if (before.has(line)) kept.push(words);
		if (at % 32 === 0) yield;
	}
	const olds = out
		.slice(0, CHANGES_MAX)
		.map((text) => ({ words: wordsOf(text), now: undefined as Set<string> | undefined }));
	const changes: Change[] = [];
	const lost = (words: ReadonlyMap<string, string>, now: ReadonlySet<string>, isInPlace = true) => {
		const gone = new Map([...words].filter(([word]) => !now.has(word)));
		if (gone.size > 0)
			changes.push({ out: gone, about: new Set([...words.keys(), ...(isInPlace ? now : []), ...name]) });
	};
	for (const text of put.slice(0, CHANGES_MAX)) {
		const now = nowIn(text);
		const about = new Set(now.keys());
		const old = likest(olds, about, ({ words }) => words);
		if (old !== undefined) old.now = new Set([...(old.now ?? []), ...about]);
		else {
			// Put in beside the line it corrects, which stays: `Puerto: 7461.`, and `18/11: el puerto pasó al 7538`.
			const beside = likest(kept, about, (words) => words);
			if (beside !== undefined && sharedBy(beside, about) * 2 >= beside.size) lost(beside, about);
		}
		yield;
	}
	// With none in its place, what the page says no more.
	for (const { words, now } of olds) lost(words, now ?? said, now !== undefined);
	return { changes, isAll: put.length <= CHANGES_MAX && out.length <= CHANGES_MAX };
}

/** The one of `some` with the most words of `about`, if any has one. */
function likest<T>(
	some: readonly T[],
	about: ReadonlySet<string>,
	wordsOf: (each: T) => ReadonlyMap<string, string>,
): T | undefined {
	let best: T | undefined;
	let most = 0;
	for (const each of some) {
		const shared = sharedBy(wordsOf(each), about);
		if (shared > most) [best, most] = [each, shared];
	}
	return best;
}
