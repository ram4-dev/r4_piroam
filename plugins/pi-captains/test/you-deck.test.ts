import assert from "node:assert/strict";
import { it } from "node:test";
import type { Piece, PieceRow } from "../you-contract.ts";
import { countOf, dealt, deckOf, END, isDue, putBack, putOff, turnedTo } from "../you-deck.ts";
import { inOrder } from "../you-pieces.ts";

let clock = 0;
const row = (id: string, piece: Partial<Piece> = {}, more: Partial<PieceRow> = {}): PieceRow => {
	clock += 1;
	const at = clock as PieceRow["bornAt"];
	return {
		...{ piece: { id, kind: "number", title: id, value: "1", ...piece }, rev: `${id}-${clock}` },
		...{ bornAt: at, changedAt: at, answer: null, seen: false, later: false, ...more },
	};
};
const asks: Partial<Piece> = { kind: "question", actions: ["Yes", "No"] };
const answered = { what: "Yes", person: "p" as never, name: "Ana", at: 1 as never };

it("what waits goes first, then what went wrong, then what there is to look at; what was seen stays out", () => {
	const rows = inOrder([
		row("look"),
		row("seen", {}, { seen: true }),
		row("wrong", { kind: "trouble" }),
		row("job", { kind: "job", stage: "doing" }),
		row("done", asks, { answer: answered }),
		row("ask", asks),
	]);
	assert.deepEqual(deckOf(rows), { ids: ["ask", "wrong", "look", END], front: "ask" });
	assert.deepEqual(deckOf([]), { ids: [END], front: END });
	// An unanswered question is due however often it was seen; a job stuck is something that went wrong.
	assert.ok(isDue(row("a", asks, { seen: true })));
	assert.ok(isDue(row("b", { kind: "job", stage: "stuck" })));
});

it("what comes while they look at one goes behind it, and never takes its place", () => {
	const before = [row("a", asks), row("b", asks), row("c")];
	const deck = turnedTo(deckOf(before), "a");
	const first = dealt(deck, before, [...before, row("new", asks)]);
	assert.deepEqual(first, { deck: { ids: ["a", "b", "new", "c", END], front: "a" }, came: ["new"] });
	const later = dealt(turnedTo(first.deck, "c"), before, [
		...before,
		row("new", asks),
		row("newer", asks),
		row("pic"),
	]);
	assert.deepEqual(later.deck, { ids: ["a", "b", "new", "c", "newer", "pic", END], front: "c" });
	assert.deepEqual(later.came, ["newer", "pic"]);
	// At the end, it comes in before the end, which stays in front.
	const end = dealt({ ids: ["c", END], front: END }, [before[2]!], [before[2]!, row("late", asks)]);
	assert.deepEqual(end.deck, { ids: ["c", "late", END], front: END });
});

it("the same pieces again move nothing, and one in front stays though it was taken away", () => {
	const rows = [row("a", asks), row("b"), row("c")];
	const deck = turnedTo(deckOf(rows), "b");
	assert.deepEqual(dealt(deck, rows, rows), { deck, came: [] });
	assert.deepEqual(dealt(deck, rows, []).deck, { ids: ["b", END], front: "b" });
	// Answered, by them or on another device, it stays where it was.
	const now = [{ ...rows[0]!, answer: answered }, rows[1]!, rows[2]!];
	assert.deepEqual(dealt(deck, rows, now), { deck, came: [] });
});

it("one that asks again comes again, behind the one in front", () => {
	const old = [row("a", asks, { answer: answered }), row("b"), row("c")];
	const deck = { ids: ["a", "b", "c", END], front: "b" };
	const again = dealt(deck, old, [row("a", asks), old[1]!, old[2]!]);
	assert.deepEqual(again, { deck: { ids: ["b", "a", "c", END], front: "b" }, came: ["a"] });
	// In front, it changes there.
	const front = turnedTo(deck, "a");
	assert.deepEqual(dealt(front, old, [row("a", asks), old[1]!, old[2]!]), { deck: front, came: [] });
});

it("one is put off to the end, and put back where it was", () => {
	const deck = { ids: ["a", "b", "c", END], front: "a" };
	const off = putOff(deck, "a");
	assert.deepEqual(off, { ids: ["b", "c", "a", END], front: "b" });
	assert.deepEqual(putBack(off, "a", 0), deck);
	// The last one: the end comes in front.
	assert.deepEqual(putOff({ ids: ["a", END], front: "a" }, "a"), { ids: ["a", END], front: END });
	assert.deepEqual(putOff(deck, END), deck);
});

it("says which of its kind the one in front is", () => {
	const rows = [row("a", asks), row("b", asks), row("c"), row("d")];
	const known = new Map(rows.map((each) => [each.piece.id, each]));
	const deck = deckOf(inOrder(rows));
	assert.deepEqual(countOf(deck, known, "b"), { at: 2, of: 2 });
	assert.deepEqual(countOf(deck, known, "a"), { at: 1, of: 2 });
});
