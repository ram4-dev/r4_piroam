// Whether the examples help: some answers are held apart, never shown as examples, and each is asked with and without
// them. With few, any number would be luck: then it says so, and asks nobody.

import { type Asked, chosen, mayTeach, sentOf } from "./examples.ts";
import type { Answer } from "./feedback.contract.ts";
import { isImportant, type Label } from "./labels.ts";

/** In all; held apart, and of each side among those; and left to be examples. */
export const ENOUGH = { all: 100, apart: 30, side: 8, rest: 50 } as const;
export type Arm = {
	readonly right: number;
	/** They mattered, and it said they didn't. */
	readonly lost: number;
	/** They didn't, and it said they did. */
	readonly extra: number;
	/** It gave none of the answers there are: its service's rule would stay. */
	readonly none: number;
};
export type Verdict = "better" | "worse" | "same";
export type Measured = { readonly count: number; readonly without: Arm; readonly with: Arm; readonly verdict: Verdict };
export type Split = { readonly apart: readonly Answer[]; readonly rest: readonly Answer[] };

/** The newest are held apart, as what comes next will be; none of their conversations is among the rest. */
export function split(all: readonly Answer[]): Split | undefined {
	const seen = new Set<string>();
	const usable = all
		.filter(mayTeach)
		.toSorted((a, b) => b.came - a.came || (a.id < b.id ? -1 : 1))
		.filter(({ message }) => !seen.has(message) && seen.add(message) !== undefined);
	if (usable.length < ENOUGH.all) return undefined;
	const apart = usable.slice(0, ENOUGH.apart);
	const theirs = new Set(apart.map(({ conversation }) => conversation));
	const rest = usable.slice(apart.length).filter(({ conversation }) => !theirs.has(conversation));
	const yes = apart.filter(({ important }) => important).length;
	const enough = Math.min(yes, apart.length - yes) >= ENOUGH.side && rest.length >= ENOUGH.rest;
	return enough ? { apart, rest } : undefined;
}
export const askedOf = (row: Answer): Asked => ({
	...{ source: row.source, sender: row.sender, conversation: row.conversation, sent: sentOf(row) },
});
type Pair = { readonly row: Answer; readonly without: Label | undefined; readonly with: Label | undefined };
const isRight = ({ important }: Answer, label: Label | undefined) =>
	label !== undefined && isImportant(label) === important;
function armOf(pairs: readonly { row: Answer; label: Label | undefined }[]): Arm {
	const count = (fn: (row: Answer, label: Label | undefined) => boolean) =>
		pairs.filter(({ row, label }) => fn(row, label)).length;
	return {
		right: count(isRight),
		lost: count((row, label) => label !== undefined && row.important && !isImportant(label)),
		extra: count((row, label) => label !== undefined && !row.important && isImportant(label)),
		none: count((_row, label) => label === undefined),
	};
}
/** How often luck alone gives a difference as big, when only `one` and `other` of the pairs changed (an exact sign test). */
export function luck(one: number, other: number): number {
	const n = one + other;
	let sum = 0;
	let each = 0.5 ** n;
	for (let k = 0; k <= Math.min(one, other); k += 1) {
		sum += each;
		each = (each * (n - k)) / (k + 1);
	}
	return Math.min(1, 2 * sum);
}
/** Better only if it is no luck and loses none more of those that matter; worse, as soon as it loses more. */
export function measured(pairs: readonly Pair[]): Measured {
	const without = armOf(pairs.map(({ row, without: label }) => ({ row, label })));
	const having = armOf(pairs.map(({ row, with: label }) => ({ row, label })));
	const better = pairs.filter(({ row, ...each }) => isRight(row, each.with) && !isRight(row, each.without)).length;
	const worse = pairs.filter(({ row, ...each }) => !isRight(row, each.with) && isRight(row, each.without)).length;
	const sure = luck(better, worse) <= 0.1;
	const verdict: Verdict =
		having.lost > without.lost || (sure && worse > better) ? "worse" : sure && better > worse ? "better" : "same";
	return { count: pairs.length, without, with: having, verdict };
}
/** Asks each twice. `undefined`: it couldn't go on to the end, and half a comparison is none. */
export async function compare(
	{ apart, rest }: Split,
	ask: (row: Answer, examples: readonly Answer[]) => Promise<{ readonly label: Label | undefined } | undefined>,
	step: (done: number) => void,
): Promise<Measured | undefined> {
	const pairs: Pair[] = [];
	for (const row of apart) {
		const without = await ask(row, []);
		const having = without === undefined ? undefined : await ask(row, chosen(rest, askedOf(row)));
		if (without === undefined || having === undefined) return undefined;
		pairs.push({ row, without: without.label, with: having.label });
		step(pairs.length);
	}
	return measured(pairs);
}
