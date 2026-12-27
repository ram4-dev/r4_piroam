import assert from "node:assert/strict";
import { it } from "node:test";
import { checkValue } from "@earendil-works/pi-roam/v1";
import { fromChoice, GlassAmount } from "../amount.ts";
import { isAccident, shortOf } from "../keep-end.ts";

it("who had one of the three choices keeps it", () => {
	const { through } = GlassAmount.default;
	assert.deepEqual(fromChoice("auto"), GlassAmount.default);
	assert.deepEqual(fromChoice("full"), { through, eases: false });
	assert.deepEqual(fromChoice("solid"), { through: 0, eases: true });
	for (const old of ["auto", "full", "solid", null])
		assert.equal(checkValue(GlassAmount.schema, fromChoice(old)), undefined);
});

it("the slider goes from 0 to 100 and no further", () => {
	for (const [through, fits] of [
		[0, true],
		[100, true],
		[-1, false],
		[101, false],
		[1.5, false],
	] as const)
		assert.equal(checkValue(GlassAmount.schema, { through, eases: true }) === undefined, fits, String(through));
});

it("only a chat a little short of its end is put there", () => {
	const chat = { scrollHeight: 2000, clientHeight: 800 };
	assert.equal(shortOf({ ...chat, scrollTop: 1160 }, false), 40);
	assert.equal(shortOf({ ...chat, scrollTop: -40 }, true), 40);
	assert.deepEqual([0, 3, 40, 80, 81, 600].map(isAccident), [false, false, true, true, false, false]);
});
