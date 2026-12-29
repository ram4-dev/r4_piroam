import assert from "node:assert/strict";
import { it } from "node:test";
import { emsOf } from "../you-fit.ts";

it("tells about how wide a few words are", () => {
	assert.ok(emsOf("1.250.000") < emsOf("125000000"));
	assert.ok(emsOf("MMMM") > emsOf("iiii") * 2);
	// A family is one letter, however many it is made of.
	assert.equal(emsOf("👩‍👩‍👧"), emsOf("字"));
	assert.equal(emsOf(""), 1);
});
