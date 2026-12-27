// The order a person goes through the pieces of their chat with a collie ("You"), one at a time. It is set as they come
// in and then stays: nothing that happens meanwhile moves what is under their finger. Pure, for the page.

import type { PieceRow } from "./you-contract.ts";
import { type Group, groupOf } from "./you-pieces.ts";

/** What comes after the last piece: how everything is going. No piece may be called so (`readPiece`). */
export const END = "";

/** `front`: the one they have in front of them, always one of `ids`, which end in `END`. */
export type Deck = { readonly ids: readonly string[]; readonly front: string };

const idOf = ({ piece }: PieceRow) => piece.id;

/** Whether a piece is still to be gone through: it waits for them, or they didn't see it or what was said besides. */
export function isDue(row: PieceRow): boolean {
	const group = groupOf(row);
	return group === "waits" || (!row.seen && (group !== "state" || row.piece.also !== undefined));
}

/** The deck of `rows`, which come in the order to look at them (`inOrder`). */
export function deckOf(rows: readonly PieceRow[]): Deck {
	const ids = [...rows.filter(isDue).map(idOf), END];
	return { ids, front: ids[0] ?? END };
}

export const placeOf = ({ ids, front }: Deck): number => ids.indexOf(front);
export const turnedTo = (deck: Deck, front: string): Deck => (deck.ids.includes(front) ? { ...deck, front } : deck);

/**
 * The deck once `rows` came after `before`: what is gone leaves it, and what is new or asks again comes in behind the
 * one in front: what waits, behind the others that do; the rest, at the end. `came`: those, for the page to say so.
 */
export function dealt(
	deck: Deck,
	before: readonly PieceRow[],
	rows: readonly PieceRow[],
): { readonly deck: Deck; readonly came: readonly string[] } {
	const now = new Map(rows.map((row) => [idOf(row), row]));
	const was = new Map(before.map((row) => [idOf(row), row]));
	const came = rows.filter((row) => {
		if (!isDue(row) || idOf(row) === deck.front) return false;
		const old = was.get(idOf(row));
		return !deck.ids.includes(idOf(row)) || (old !== undefined && !isDue(old));
	});
	const coming = new Set(came.map(idOf));
	// The one in front stays though it is gone, or the page would turn by itself.
	let ids = deck.ids.filter((id) => id === END || id === deck.front || (now.has(id) && !coming.has(id)));
	const waits = (id: string | undefined) => {
		const row = id === undefined ? undefined : now.get(id);
		return row !== undefined && groupOf(row) === "waits";
	};
	for (const row of came) {
		const last = ids.length - 1;
		let at = last;
		if (groupOf(row) === "waits") {
			at = Math.min(ids.indexOf(deck.front) + 1, last);
			while (at < last && waits(ids[at])) at++;
		}
		ids = ids.toSpliced(at, 0, idOf(row));
	}
	return { deck: { ids, front: deck.front }, came: came.map(idOf) };
}

/** `id` put off to the end, and the next one in front if it was. */
export function putOff(deck: Deck, id: string): Deck {
	const at = deck.ids.indexOf(id);
	if (at < 0 || id === END) return deck;
	const rest = deck.ids.toSpliced(at, 1);
	const ids = rest.toSpliced(-1, 0, id);
	const next = ids[at] === id ? ids[at + 1] : ids[at];
	return { ids, front: deck.front === id ? (next ?? END) : deck.front };
}

/** `id` back at `place`, in front. */
export function putBack(deck: Deck, id: string, place: number): Deck {
	const rest = deck.ids.filter((each) => each !== id);
	return { ids: rest.toSpliced(Math.min(place, rest.length - 1), 0, id), front: id };
}

/** How the piece in front is counted: which of those of its group in the deck it is. */
export function countOf(deck: Deck, rows: ReadonlyMap<string, PieceRow>, id: string) {
	const group = (each: string): Group | undefined => {
		const row = rows.get(each);
		return row === undefined ? undefined : groupOf(row);
	};
	const same = deck.ids.filter((each) => each !== END && group(each) === group(id));
	return { at: same.indexOf(id) + 1, of: same.length };
}
