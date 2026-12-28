// Which sheep are drawn behind the owner's chat: all while they fit, and past that those that matter to them first.
import assert from "node:assert/strict";
import { it } from "node:test";
import type { Sheep } from "../sheep.ts";
import { MOST_SHEEP, shownOf } from "../you-herd.ts";

const flock = (...of: readonly (readonly [Sheep, number])[]) =>
	of.flatMap(([sheep, count]) => Array.from({ length: count }, (_, at) => ({ sheep, id: `${sheep}-${at}` })));

it("draws them all up to as many as have room", () => {
	const all = flock(["pastando", MOST_SHEEP]);
	assert.ok(shownOf(all).every(({ out }) => !out));
	assert.deepEqual(shownOf([]), []);
});

it("leaves out of a larger one those that do nothing, in the order it has them, and never one that waits", () => {
	const all = flock(["dormida", 20], ["pastando", 20], ["casco", 5], ["negra", 2], ["campana", 3]);
	const shown = shownOf(all);
	assert.deepEqual(
		shown.map(({ id }) => id),
		all.map(({ id }) => id),
	);
	const drawn = shown.filter(({ out }) => !out).map(({ sheep }) => sheep);
	assert.equal(drawn.length, MOST_SHEEP);
	const count = (sheep: Sheep) => drawn.filter((each) => each === sheep).length;
	assert.deepEqual(
		[count("campana"), count("negra"), count("casco"), count("pastando"), count("dormida")],
		[3, 2, 5, 20, 0],
	);
	assert.equal(shownOf(flock(["campana", 40])).filter(({ out }) => !out).length, MOST_SHEEP);
});
