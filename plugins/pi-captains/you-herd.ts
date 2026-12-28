// Which sheep of a flock are drawn behind its owner's chat, where there is little room free of the cards. Pure.

import { type SheepMove, sheepMove } from "./lobby-moves.ts";
import type { Sheep } from "./sheep.ts";

/** So many have room over the cards, on a phone too. */
export const MOST_SHEEP = 30;
/** Who is drawn first where they are more: what waits, what went wrong, what moves; and last, what does nothing. */
const FIRST: readonly SheepMove[] = ["front", "apart", "herded", "stands", "pen", "grazes", "lies"];

/** `all`, in their order, each with whether it is left out (`out`). */
export function shownOf<S extends { readonly sheep: Sheep }>(
	all: readonly S[],
): readonly (S & { readonly out: boolean })[] {
	const rank = ({ sheep }: S) => FIRST.indexOf(sheepMove(sheep));
	const shown = new Set(all.toSorted((a, b) => rank(a) - rank(b)).slice(0, MOST_SHEEP));
	return all.map((each) => ({ ...each, out: !shown.has(each) }));
}
