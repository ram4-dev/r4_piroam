import assert from "node:assert/strict";
import { it } from "node:test";
import { emsOf, standsUp } from "../you-fit.ts";

it("tells about how wide a few words are", () => {
	assert.ok(emsOf("1.250.000") < emsOf("125000000"));
	assert.ok(emsOf("MMMM") > emsOf("iiii") * 2);
	// A family is one letter, however many it is made of.
	assert.equal(emsOf("👩‍👩‍👧"), emsOf("字"));
	assert.equal(emsOf(""), 1);
});

it("stands the bars side by side where what they say has room, and lays them where it doesn't", () => {
	const bars = (count: number, value: string, label: string) =>
		Array.from({ length: count }, () => ({ value, label }));
	assert.ok(standsUp(bars(3, "48", "Day 1")));
	assert.ok(standsUp(bars(7, "120", "Mon")));
	assert.ok(!standsUp(bars(8, "1,250", "Mon")));
	assert.ok(!standsUp(bars(3, "48", "1 septiembre")));
});
