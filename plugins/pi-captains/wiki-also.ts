// Where else the other pages still have the words a captain just took out of one, for it to put right there too what no
// longer holds. A help and no proof: it looks for those words as they were written, and says which it looked for, which
// it did not, and how many lines it doesn't show. No I/O.

import type { FoundLine, StoredPage } from "./wiki-contract.ts";
import { shown, whereIs } from "./wiki-find.ts";
import { fold, WORD } from "./wiki-words.ts";

/** Lines shown; and characters each list of words takes in the note. */
const ALSO_MAX = 6;
const LIST_MAX = 700;
const WORD_MAX = 60;
/** Lines of the page looked at, of all that changed; and words looked for. */
const CHANGES_MAX = 300;
const WORDS_MAX = 200;
/** How long it looks, in all. */
const LOOK_MS = 300;
/** Of a word that is all over, so many lines are compared with the one that changed. */
const COMPARED_MAX = 60;
/** How much of a line is compared, around the word. */
const AROUND = 300;

export type StillSaid = { readonly word: string; readonly lines: number; readonly pages: number };
export type Also = {
	/** The lines most like what changed, best first. */
	readonly lines: readonly FoundLine[];
	/** The words that can't be read in as many of `lines` as they are in, the least said first. */
	readonly still: readonly StillSaid[];
	/** The words that went and were looked for, and those that were not, as they were written. */
	readonly sought: readonly string[];
	readonly skipped: readonly string[];
	/** Lines that changed and were not looked at. */
	readonly unread: number;
	/** There was no time for all the pages: the counts may be higher. */
	readonly isPart: boolean;
};

/** Articles, prepositions and conjunctions, in the languages collies write in. */
const EMPTY = new Set(
	(
		"el la los las lo un una unos unas al del a ante bajo con contra de desde durante en entre hacia hasta mediante para " +
		"por segun sin sobre tras y e ni o u pero sino que si como porque aunque " +
		"the a an of to in on at by for from with without into over under about against between through during and or but " +
		"nor so yet if as than that because although while"
	).split(" "),
);
/** A word that says little by itself, or a letter or two: looked for only when nothing else of its line went. */
const isSlight = (word: string) => !/\p{N}/u.test(word) && (word.length < 3 || EMPTY.has(word));

/** What a new line tells of before: `(antes, 7461)`, `ya no Ivo`. It is as good as out. */
const BEFORE =
	/(?<!\p{L})(?:antes(?! del? )|antigu[ao]|anterior|era|eran|ya no|dejo de|en vez de|en lugar de|reemplaza a?|was|were|formerly|previously|no longer|instead of|used to be)(?!\p{L})[^;)\n]*?(?=[;)]|\. |$)/gu;

/** The words of a line by how they are looked for, each as it was written: those joined in one, and each part too. */
function* wordsOf(text: string): Generator<undefined, Map<string, string>> {
	const words = new Map<string, string>();
	let count = 0;
	for (const [whole] of text.normalize("NFC").matchAll(WORD)) {
		// `node:22-alpine` has a `22`, and `app-2.4.zip` a `2.4`; `15.6`, `12/12` and `1.800` are one thing each.
		// But `80:3000` is two.
		const parts = /[\p{L}:]/u.test(whole)
			? (whole.match(/\d+(?:[.,]\d+)+(?!\p{L})|[\p{L}\p{N}][\p{L}\p{N}\p{M}]*/gu) ?? [])
			: [];
		for (const said of [whole, ...parts]) if (!words.has(fold(said))) words.set(fold(said), said);
		if (++count % 500 === 0) yield;
	}
	return words;
}
/** The same, less what the line itself tells of before. */
const nowIn = (text: string) => wordsOf(fold(text).replace(BEFORE, " "));

/** `18.000`, `18,000` and `18000` are one number. */
function formsOf(word: string): string[] {
	const digits = /^\d{1,3}(?:[.,]\d{3})+$/.test(word) ? word.replace(/[.,]/g, "") : word;
	if (!/^\d{4,}$/.test(digits)) return [word];
	const parted = (mark: string) => digits.replace(/\B(?=(?:\d{3})+$)/g, mark);
	return [digits, parted("."), parted(",")];
}

/** A line that changed: the words it lost, as they were written, and what it was about, its page's name too. */
type Change = {
	readonly out: ReadonlyMap<string, string>;
	/** Those of it that stay if it is the line it looks like, and went if it is another: they are told, not looked for. */
	readonly unsure: ReadonlyMap<string, string>;
	readonly about: readonly string[];
};
type Hit = {
	readonly page: StoredPage;
	readonly line: number;
	readonly score: number;
	readonly wanted: readonly string[];
};
type Word = {
	readonly said: string;
	readonly forms: readonly string[];
	readonly about: readonly string[];
	lines: number;
	pages: number;
	hits: Hit[];
};

/** `clock`: for its time to be told. It yields after each little text it looks at (`wiki-slices.ts`). */
export function* alsoSaid(
	pages: readonly StoredPage[],
	before: Pick<StoredPage, "text"> | undefined,
	after: StoredPage,
	clock: () => number = () => performance.now(),
): Generator<undefined, Also> {
	const end = clock() + LOOK_MS;
	const { changes, unread } = yield* changesOf(before?.text ?? "", after);
	const words = new Map<string, Word>();
	const skipped = new Map<string, string>();
	for (const { out, unsure, about } of changes) {
		// Slight words, and those that may not have gone, are looked for when there is nothing else to go by.
		const all = out.size === 0 ? unsure : out;
		const isOnlySlight = [...all.keys()].every(isSlight);
		for (const [word, said] of all)
			if (words.has(word)) continue;
			else if ((isSlight(word) && !isOnlySlight) || words.size >= WORDS_MAX) skipped.set(word, said);
			else words.set(word, { said, forms: formsOf(word), about, lines: 0, pages: 0, hits: [] });
		if (all !== unsure) for (const [word, said] of unsure) skipped.set(word, said);
		yield;
	}
	for (const word of words.keys()) skipped.delete(word);
	let isPart = false;
	look: for (const page of words.size === 0 ? [] : pages) {
		if (page.key === after.key) continue;
		const text = fold(page.text);
		yield;
		for (const word of words.values()) {
			yield* lookFor(word, page, text);
			if (clock() <= end) continue;
			isPart = true;
			break look;
		}
	}
	const { lines, still } = yield* chosen([...words.values()].filter((word) => word.lines > 0));
	return {
		lines,
		still,
		sought: [...words.values()].map(({ said }) => said),
		skipped: [...skipped.values()],
		unread,
		isPart,
	};
}

/** Counts the lines of `page` with the word, and keeps those most like the one that lost it. `text`: the page's, folded. */
function* lookFor(word: Word, page: StoredPage, text: string): Generator<undefined, void> {
	let lines = 0;
	let line = 1;
	let counted = 0;
	for (let from = 0; from < text.length; ) {
		const at = firstOf(word.forms.map((form) => whereIs(text, form, { from, isWhole: true })));
		if (at === undefined) break;
		for (let next = text.indexOf("\n", counted); next !== -1 && next < at; next = text.indexOf("\n", counted)) {
			line++;
			counted = next + 1;
		}
		const stop = text.indexOf("\n", at);
		const end = stop === -1 ? text.length : stop;
		if (word.lines + lines < COMPARED_MAX) {
			const near = text.slice(Math.max(counted, at - AROUND), Math.min(end, at + AROUND));
			const name = fold(page.name.replaceAll("-", " "));
			const has = (about: string) =>
				whereIs(near, about, { isWhole: true }) !== -1 || whereIs(name, about, { isWhole: true }) !== -1;
			word.hits.push({ page, line, score: word.about.filter(has).length, wanted: word.forms });
		}
		if (++lines % 20 === 0) yield;
		from = end + 1;
	}
	word.lines += lines;
	if (lines > 0) word.pages++;
	word.hits = word.hits.sort((a, b) => b.score - a.score).slice(0, COMPARED_MAX);
	yield;
}
const firstOf = (places: readonly number[]): number | undefined => {
	const found = places.filter((at) => at !== -1);
	return found.length === 0 ? undefined : Math.min(...found);
};

/** Of each word its likest line, the least said first; then the likest of all. What can't be read there is told by its count. */
function* chosen(found: readonly Word[]): Generator<undefined, Pick<Also, "lines" | "still">> {
	const rare = [...found].sort((a, b) => a.lines - b.lines);
	const all = rare.flatMap(({ hits }) => hits).sort((a, b) => b.score - a.score);
	const picked = new Map<string, Hit>();
	const keyOf = ({ page, line }: Hit) => `${page.key}:${line}`;
	for (const hit of [...rare.map(({ hits }) => hits[0]!), ...all])
		if (picked.size < ALSO_MAX) picked.set(keyOf(hit), hit);
	const lines: FoundLine[] = [];
	for (const { page, line, wanted } of [...picked.values()].sort((a, b) => b.score - a.score)) {
		lines.push(shown({ page, line, text: page.text.split("\n")[line - 1] ?? "" }, wanted, true));
		yield;
	}
	// A long line is shown in part, and a word may be in it out of sight.
	const seen = lines.map(({ text }) => fold(text));
	const left = rare.filter((word) => {
		const inSight = seen.filter((text) => word.forms.some((form) => whereIs(text, form, { isWhole: true }) !== -1));
		return inSight.length < word.lines;
	});
	return { lines, still: left.map(({ said, lines, pages }) => ({ word: said, lines, pages })) };
}

type Row = { readonly at: number };
/** The changed lines after each line that stays, in order: what was there, and what is. */
type Place = { readonly was: Row[]; readonly is: Row[] };

/** The words each changed line lost: those that what may be in its place doesn't all have. */
function* changesOf(was: string, after: StoredPage): Generator<undefined, { changes: Change[]; unread: number }> {
	const before = yield* rowsOf(was);
	const now = yield* rowsOf(after.text);
	const isBefore = new Set(before.map(([words]) => words));
	const isNow = new Set(now.map(([words]) => words));
	const olds: Map<string, string>[] = [];
	const news: Set<string>[] = [];
	const places = new Map<string, Place>();
	const kept: string[] = [];
	const placeAfter = (words: string) => {
		const place = places.get(words) ?? { was: [], is: [] };
		places.set(words, place);
		return place;
	};
	let unread = 0;
	let last = "";
	for (const [words, text] of before)
		if (isNow.has(words)) last = words;
		else if (olds.length < CHANGES_MAX) {
			placeAfter(last).was.push({ at: olds.length });
			olds.push(yield* wordsOf(text));
			yield;
		} else unread++;
	last = "";
	let left = 0;
	for (const [words, text] of now)
		if (isBefore.has(words)) {
			last = words;
			kept.push(text);
		} else if (news.length < CHANGES_MAX) {
			placeAfter(last).is.push({ at: news.length });
			news.push(new Set((yield* nowIn(text)).keys()));
			yield;
		} else left++;
	const name = [...(yield* wordsOf(after.name.replaceAll("-", " "))).keys()];
	const changes: Change[] = [];
	const lost = (
		words: ReadonlyMap<string, string>,
		isLeft: (word: string) => boolean,
		isSure: (word: string) => boolean = () => true,
	) => {
		const out = new Map([...words].filter(([word]) => !isLeft(word)));
		const unsure = new Map([...words].filter(([word]) => isLeft(word) && !isSure(word)));
		const about = [...words.keys(), ...name].filter((word) => !isSlight(word)).slice(0, ABOUT_MAX);
		if (out.size + unsure.size > 0) changes.push({ out, unsure, about });
	};
	// How many more of the changed lines had each word than have it now.
	const fewer = new Map<string, number>();
	const count = (words: Iterable<string>, by: number) => {
		for (const word of words) fewer.set(word, (fewer.get(word) ?? 0) + by);
	};
	for (const words of olds) {
		count(words.keys(), 1);
		yield;
	}
	for (const words of news) {
		count(words, -1);
		yield;
	}
	const used = new Set<Set<string>>();
	for (const { was, is } of places.values())
		for (const [n, { at }] of was.entries()) {
			const words = olds[at]!;
			// As many lines as there were: each is where it was. Else it may be any that some lines more or less leave there,
			// and what one of them lacks went: `Marta pasa a compras` beside `Encargada: Lucía` keeps no `Encargada: Marta`.
			const more = Math.abs(was.length - is.length);
			const near = is.slice(Math.max(0, n - more), n + more + 1).map((row) => news[row.at]!);
			let inPlace = more === 0 ? near : near.filter((now) => sharedBy(words, now) > 0);
			if (inPlace.length === 0) inPlace = yield* likest(news, (now) => sharedBy(words, now));
			for (const now of inPlace) used.add(now);
			lost(
				words,
				(word) => inPlace.length > 0 && inPlace.every((now) => now.has(word)) && fewer.get(word)! <= 0,
				(word) => near.every((now) => now.has(word)),
			);
			yield;
		}
	// Put in beside the line it corrects, which stays: `Puerto: 7461.`, and `18/11: el puerto pasó al 7538`.
	const alone = news.filter((now) => !used.has(now));
	const stay: Map<string, string>[] = [];
	for (const text of alone.length === 0 ? [] : kept) {
		stay.push(yield* wordsOf(text));
		yield;
	}
	for (const now of alone) {
		const [beside] = yield* likest(stay, (words) => sharedBy(words, now));
		const least = beside === undefined ? 0 : [...beside.keys()].filter((word) => !isSlight(word)).length / 2;
		if (beside !== undefined && sharedBy(beside, now) >= least) lost(beside, (word) => now.has(word));
		yield;
	}
	return { changes, unread: Math.max(unread, left) };
}

/** The lines of a text, by their words alone: one that only got another mark before it, or more room, did not change. */
function* rowsOf(text: string): Generator<undefined, [words: string, text: string][]> {
	const rows: [string, string][] = [];
	for (const [at, line] of text.normalize("NFC").split("\n").entries()) {
		const words = (line.match(WORD) ?? []).join(" ");
		if (words !== "") rows.push([words, line]);
		if (at % 50 === 49 || line.length > 5_000) yield;
	}
	return rows;
}
/** Words of a line it is compared by. */
const ABOUT_MAX = 30;

function sharedBy(words: ReadonlyMap<string, string>, about: ReadonlySet<string>): number {
	let shared = 0;
	for (const word of words.keys()) if (about.has(word) && !isSlight(word)) shared++;
	return shared;
}

/** Those of `some` with the highest score, if any has one. */
function* likest<T>(some: readonly T[], scoreOf: (each: T) => number): Generator<undefined, T[]> {
	let best: T[] = [];
	let most = 1;
	for (const [at, each] of some.entries()) {
		const score = scoreOf(each);
		if (score > most) [best, most] = [[each], score];
		else if (score === most) best.push(each);
		if (at % 50 === 49) yield;
	}
	return best;
}

/** What the captain is told of it. */
export function noteOf({ lines, still, sought, skipped, unread, isPart }: Also): string {
	const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
	const named = (word: string) => `"${word.length > WORD_MAX ? `${word.slice(0, WORD_MAX)}…` : word}"`;
	/** As many as there is room for, and how many more there are. */
	const list = (words: readonly string[], mark: string, most = LIST_MAX) => {
		let room = most;
		const told = words.filter((word) => {
			room -= word.length + mark.length;
			return room >= 0;
		});
		const more = words.length - told.length;
		return `${told.join(mark)}${more === 0 ? "" : `${mark}and ${count(more, "other word")}`}`;
	};
	const unlooked =
		unread === 0 ? [] : [`${count(unread, "changed line")} of this page not looked at: too many at once.`];
	if (sought.length === 0)
		return [
			unread > 0
				? "Other pages were not looked through."
				: "Other pages were not looked through: no word was taken out.",
			...unlooked,
		].join("\n");
	return [
		...(lines.length === 0
			? [
					`${isPart ? "None of the pages looked at has" : "No other page has"} what you took out, as it was written: ${list(sought.map(named), ", ")}.`,
				]
			: [
					"Other pages still have words you took out. Change now what no longer holds (read_pages gives the page's `rev`), and leave what still does:",
					...lines.map(({ page, line, text, sources }) => {
						const from = sources === undefined ? "" : ` {data from ${sources.join(", ")}}`;
						return `- ${page}, line ${line}${from}: ${text}`;
					}),
					`Looked for, as they were written: ${list(sought.map(named), ", ")}.`,
				]),
		...(still.length === 0
			? []
			: [
					`Not all their lines are shown, or not whole (find_text gives them): ${list(
						still.map(
							({ word, lines, pages }) =>
								`${named(word)} is in ${count(lines, "line")} of ${count(pages, "page")}`,
						),
						"; ",
						2 * LIST_MAX,
					)}.`,
				]),
		...(skipped.length === 0 ? [] : [`Not looked for: ${list(skipped.map(named), ", ")}.`]),
		...unlooked,
		...(isPart ? ["There was no time for all the pages: there may be more."] : []),
	].join("\n");
}
