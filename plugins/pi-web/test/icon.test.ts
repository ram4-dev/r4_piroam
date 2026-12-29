import assert from "node:assert/strict";
import { it } from "node:test";
import { iconOf } from "../icon.ts";

it("an icon is one emoji, whole, or two letters", () => {
	for (const whole of ["🎮", "🇦🇷", "👨‍👩‍👧‍👦", "🏴󠁧󠁢󠁳󠁣󠁴󠁿", "👍🏽", "WW", "É1", "a", ""]) assert.equal(iconOf(whole), whole);
	assert.equal(iconOf(" 👨‍👩‍👧🎮 "), "👨‍👩‍👧");
	assert.equal(iconOf("Web"), "We");
	assert.equal(iconOf("W🎮"), "W");
});
