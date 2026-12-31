import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type Facts, isTyped, RULES } from "../regla.ts";

/** The server's last sign of life at 10 s, its fall right after, and the next one's start at 12 s. */
const fall: Facts = {
	...{ reason: "model_error", sentBoot: "a", nowBoot: "b", outputTokens: 0, mark: "none" },
	...{ aliveAt: 10_000, endedAt: 10_300, bootedAt: 12_000 },
};
const rule = RULES["arranque + sin tokens + nadie arriba"];

describe("whether a failure was the server's fall", () => {
	it("is, between its last sign of life and the next one's start", () => {
		for (const each of [RULES.arranque, RULES["arranque + sin tokens"], RULES["arranque + sin tokens + 10 s"], rule])
			assert.equal(each(fall), true);
	});

	it("isn't while the server is the same, or nobody knows which one sent it", () => {
		assert.equal(rule({ ...fall, nowBoot: "a" }), false);
		assert.equal(rule({ ...fall, sentBoot: "" }), false);
	});

	it("isn't when the model answered something, or the run ended for another reason", () => {
		assert.equal(rule({ ...fall, outputTokens: 3 }), false);
		assert.equal(rule({ ...fall, reason: "no_model" }), false);
	});

	it("isn't one from before the fall, nor from after the next start: the design's 10 s take both for one", () => {
		for (const endedAt of [9_000, 14_000]) {
			assert.equal(rule({ ...fall, endedAt }), false);
			assert.equal(RULES["arranque + sin tokens + 10 s"]({ ...fall, endedAt }), true);
		}
	});

	it("isn't when the worker noted that its server was there", () => {
		const noted = RULES["arranque + sin tokens + sin nota del worker"];
		assert.equal(noted(fall), true);
		assert.equal(noted({ ...fall, mark: "server-there" }), false);
		assert.equal(noted({ ...fall, nowBoot: "a" }), false);
	});

	it("needs none of that when Durable says it", () => {
		assert.deepEqual(
			["interrupted", "restart_limit", "model_error"].map((reason) => isTyped({ reason })),
			[...[true, true, false]],
		);
	});
});
