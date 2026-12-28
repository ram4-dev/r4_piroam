// What else is said, in the other pages, of what a captain just changed in one: so that it puts right there too what no
// longer holds. It may miss some, and never says it doesn't. No I/O.

import type { FoundLine, StoredPage } from "./wiki-contract.ts";
import { type Line, shown } from "./wiki-find.ts";
import { fold, isEmptyWord, WORD } from "./wiki-words.ts";

/** Lines told of. */
const ALSO_MAX = 6;
/** Lines of the page looked at, of all that changed: a page written anew is about too much to look for it all. */
const CHANGES_MAX = 60;
/** How long it looks, in all: what it had no time for, it says. */
const LOOK_MS = 300;
/** A number, a code or a name in more lines than this says little by itself. */
const RARE = 6;

export type Also = {
	readonly lines: readonly FoundLine[];
	/** Lines there was no room for. */
	readonly more: number;
	/** Not all was looked at. */
	readonly isPart: boolean;
};

/** Words that say a line tells of what was before too. */
const BEFORE =
	/(^|[^\p{L}])(antes|era|eran|ya no|dejo de|en vez de|reemplaza|was|were|formerly|no longer|instead of|used to)([^\p{L}]|$)/u;

/**
 * What a line says. `values`: its numbers, codes, addresses and names, which are what gets old, each with whether it is
 * hardly there by chance. `roots`: its other words, without their endings.
 */
type Said = { readonly values: ReadonlyMap<string, boolean>; readonly roots: ReadonlySet<string> };

function sayOf(text: string): Said {
	const values = new Map<string, boolean>();
	const roots = new Set<string>();
	for (const match of text.matchAll(WORD)) {
		const word = fold(match[0]);
		if (/\p{N}/u.test(word)) {
			for (const each of numbersOf(word)) values.set(each, isTelling(each));
		} else if (/[/_@]|[.:]\p{L}/u.test(word)) values.set(word, true);
		else if (!isEmptyWord(word)) {
			// A capital letter where no sentence begins, or marks of code: a name.
			const isName =
				text[match.index - 1] === "`" ||
				(/^\p{Lu}/u.test(match[0]) &&
					!/(^|[.:!?¿¡•*#>"“(-])\s*[*_`"“¿¡]*$/u.test(text.slice(Math.max(0, match.index - 6), match.index)));
			if (isName) values.set(word, true);
			roots.add(rootOf(word));
		}
	}
	return { values, roots };
}

/** `1.800` is `1800` too, and `puerto:7461` has a `7461`. */
function numbersOf(word: string): string[] {
	if (/^\d{1,3}([.,]\d{3})+$/.test(word)) return [word.replace(/[.,]/g, "")];
	const parts = /\p{L}/u.test(word) ? word.split(/[^\p{L}\p{N}]+/u).filter((part) => /^\d{3,}$/.test(part)) : [];
	return [word, ...parts];
}
/** Not one of those small numbers that are everywhere. */
const isTelling = (value: string) => value.length > 2 && !/^(19|20)\d\d$/.test(value);

/** `afiche` and `afiches`, `color` and `colores` are one. */
function rootOf(word: string): string {
	const one = word.length > 4 && word.endsWith("s") ? word.slice(0, -1) : word;
	return one.length > 4 && /[aeiou]$/.test(one) ? one.slice(0, -1) : one;
}

type Change = {
	/** What it is about: the words of the line, and of the page's name. */
	readonly about: ReadonlySet<string>;
	readonly name: ReadonlySet<string>;
	/** What it said and may be said elsewhere still. */
	readonly old: ReadonlyMap<string, boolean>;
	readonly fresh: ReadonlySet<string>;
	/** No value of before is known to look for: lines about the same in other words are all there is to go by. */
	readonly isNew: boolean;
	/** The words that went, one of which such a line has then; none where nothing went. */
	readonly went: ReadonlySet<string>;
};

/** A value that may be old, and in how many lines it is. */
type Hit = { readonly line: Line; readonly score: number; readonly value: string | undefined };

/**
 * The lines of other pages that may say what no longer holds, best first:
 * - those with a number, a code, an address or a name the page said before of this and says no more. One that is hardly
 *   there by chance is enough; a common one needs some word of the matter too;
 * - those about the same in other words.
 * It yields now and then (`wiki-slices.ts`). `clock`: for its time to be told.
 */
export function* alsoSaid(
	pages: readonly StoredPage[],
	before: Pick<StoredPage, "text"> | undefined,
	after: StoredPage,
	clock: () => number = () => performance.now(),
): Generator<undefined, Also> {
	const end = clock() + LOOK_MS;
	const { changes, isAll } = yield* changesOf(before?.text ?? "", after);
	if (changes.length === 0) return { lines: [], more: 0, isPart: !isAll };
	const byWord = new Map<string, number[]>();
	const byValue = new Map<string, number[]>();
	const add = (to: Map<string, number[]>, key: string, at: number) => {
		const all = to.get(key);
		if (all === undefined) to.set(key, [at]);
		else all.push(at);
	};
	changes.forEach(({ about, old }, at) => {
		for (const word of about) add(byWord, word, at);
		for (const value of old.keys()) add(byValue, value, at);
	});
	const seen = new Map<string, number>();
	const hits: Hit[] = [];
	let isPart = !isAll;
	look: for (const page of pages) {
		if (page.key === after.key) continue;
		const lines = page.text.split("\n");
		for (let at = 0; at < lines.length; at++) {
			if (at % 16 === 0) {
				yield;
				if (clock() > end) {
					isPart = true;
					break look;
				}
			}
			const text = lines[at]!;
			if (text.trim() === "") continue;
			const said = sayOf(text);
			for (const value of said.values.keys()) if (byValue.has(value)) seen.set(value, (seen.get(value) ?? 0) + 1);
			const hit = hitOf({ page, line: at + 1, text }, said, changes, byWord, byValue);
			if (hit !== undefined) hits.push(hit);
		}
	}
	const good = hits
		// By chance is told once all are counted.
		.filter(({ value, score }) => value === undefined || score >= CONTEXT || seen.get(value)! <= RARE)
		.sort((a, b) => b.score - a.score);
	return {
		lines: good.slice(0, ALSO_MAX).map(({ line, value }) => shown(line, value === undefined ? [] : [value])),
		more: Math.max(0, good.length - ALSO_MAX),
		isPart,
	};
}

/** The score of a value with a word of the matter beside it; below, of one alone. */
const CONTEXT = 20;
const ALONE = 10;

function hitOf(
	line: Line,
	{ values, roots }: Said,
	changes: readonly Change[],
	byWord: ReadonlyMap<string, readonly number[]>,
	byValue: ReadonlyMap<string, readonly number[]>,
): Hit | undefined {
	const shared = new Map<number, number>();
	for (const word of roots) for (const at of byWord.get(word) ?? []) shared.set(at, (shared.get(at) ?? 0) + 1);
	let best: Hit | undefined;
	const take = (score: number, value: string | undefined) => {
		if (best === undefined || score > best.score) best = { line, score, value };
	};
	const tellsBefore = BEFORE.test(fold(line.text));
	const isFresh = ({ fresh }: Change) => [...values.keys()].some((value) => fresh.has(value));
	for (const [value, isHard] of values)
		for (const at of byValue.get(value) ?? []) {
			// `09/01 (era 12/12)`: it knows.
			if (tellsBefore && isFresh(changes[at]!)) continue;
			// A name is a word of the matter itself.
			const context =
				(shared.get(at) ?? 0) - (roots.has(rootOf(value)) && changes[at]!.about.has(rootOf(value)) ? 1 : 0);
			if (context >= (isHard || /\p{L}/u.test(value) ? 1 : 2)) take(CONTEXT + context, value);
			else if (isHard) take(ALONE + context, value);
		}
	for (const [at, count] of shared) {
		const change = changes[at]!;
		if (isFresh(change)) continue;
		// The page's name and all else the line is about, with another value.
		const isWhole = change.name.size > 0 && count === change.about.size && values.size > 0;
		// In other words.
		const isLeft = change.went.size === 0 || [...change.went].some((word) => roots.has(word));
		const isSame = change.isNew && isLeft && (count > 2 || (count === 2 && roots.size + values.size <= 4));
		if (isWhole || isSame) take(count, undefined);
	}
	return best;
}

/** What changed in the page, line by line. */
function* changesOf(was: string, after: StoredPage): Generator<undefined, { changes: Change[]; isAll: boolean }> {
	const before = new Set(was.split("\n"));
	const lines = after.text.split("\n");
	const is = new Set(lines);
	const put = [...is].filter((line) => !before.has(line) && line.trim() !== "");
	const out = [...before].filter((line) => !is.has(line) && line.trim() !== "");
	yield;
	const name = new Set(
		(after.name.match(WORD) ?? [])
			.flatMap((word) => word.split("-"))
			.filter((word) => !isEmptyWord(word))
			.map(rootOf),
	);
	const outs = out.slice(0, CHANGES_MAX).map(sayOf);
	const puts = put.slice(0, CHANGES_MAX).map((text) => ({ text, said: sayOf(text) }));
	yield;
	const known = new Set<string>();
	for (const [at, line] of [...before].entries()) {
		for (const value of sayOf(line).values.keys()) known.add(value);
		if (at % 64 === 0) yield;
	}
	const kept = new Set<string>();
	const words = new Set<string>();
	const rest: Said[] = [];
	for (const [at, line] of lines.entries()) {
		const said = sayOf(line);
		for (const word of said.roots) words.add(word);
		if (before.has(line)) {
			if (said.values.size > 0) rest.push(said);
			for (const value of said.values.keys()) kept.add(value);
		}
		if (at % 64 === 0) yield;
	}
	const says = new Map(
		puts.flatMap(({ text, said }) => [...said.values.keys()].map((value) => [value, text] as const)),
	);
	const changes: Change[] = [];
	const with_ = (about: ReadonlySet<string>) => new Set([...about, ...name]);
	// Of each line that went, what the one in its place says no more, or only to tell what was before; with none in its
	// place, what no line of the page says.
	for (const { values, roots } of outs) {
		const beside = puts.filter(({ said }) => isAbout(said.roots, roots));
		const old = new Map<string, boolean>();
		for (const [value, isHard] of values) {
			const now = says.get(value);
			const isGone =
				beside.length > 0
					? !beside.some(({ said }) => said.values.has(value))
					: !kept.has(value) && now === undefined;
			// Still said of something else in the page: elsewhere too it may be of that.
			if (isGone) old.set(value, isHard && !kept.has(value) && now === undefined);
			else if (now !== undefined && BEFORE.test(fold(now))) old.set(value, isHard);
		}
		const fresh = new Set(beside.flatMap(({ said }) => [...said.values.keys()]).filter((value) => !known.has(value)));
		const went = new Set([...roots].filter((word) => !words.has(word)));
		if (old.size > 0) changes.push({ about: with_(roots), name, old, fresh, isNew: false, went });
		else if (went.size > 0) changes.push({ about: with_(roots), name, old: new Map(), fresh, isNew: true, went });
	}
	yield;
	const none: ReadonlySet<string> = new Set();
	for (const { text, said } of puts) {
		const fresh = new Set([...said.values.keys()].filter((value) => !known.has(value)));
		// What another line of the page still says of the same: `Puerto: 7461.`, above `el puerto pasó al 7538`.
		const old = new Map<string, boolean>();
		if (fresh.size > 0)
			for (const other of rest)
				if (isAbout(other.roots, said.roots))
					for (const [value, isHard] of other.values) if (!said.values.has(value)) old.set(value, isHard);
		// And what it says itself of before that no line went with: `ahora 7538, antes 7461`.
		if (BEFORE.test(fold(text)))
			for (const [value, isHard] of said.values) if (!fresh.has(value)) old.set(value, isHard);
		const isNew = old.size === 0 && !outs.some(({ roots }) => isAbout(said.roots, roots));
		changes.push({ about: with_(said.roots), name, old, fresh, isNew, went: none });
		yield;
	}
	return { changes, isAll: put.length <= CHANGES_MAX && out.length <= CHANGES_MAX };
}

/** Whether most of what a line with `some` words is about is in `all`. */
function isAbout(some: ReadonlySet<string>, all: ReadonlySet<string>): boolean {
	if (some.size === 0) return false;
	let shared = 0;
	for (const word of some) if (all.has(word)) shared++;
	return shared * 2 >= some.size && shared > 0;
}
