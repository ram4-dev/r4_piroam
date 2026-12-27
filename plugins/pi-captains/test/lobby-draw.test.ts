// Each collie and each sheep has a drawing of its own in the Lobby's sheets, whose order is no other's.
import assert from "node:assert/strict";
import { it } from "node:test";
import { COLLIES } from "../avatar.ts";
import { cellOf, signOf } from "../lobby-draw.ts";
import { SHEEP } from "../sheep.ts";

it("has a drawing for each collie and each sheep", () => {
	for (const [kind, looks] of [
		["collie", COLLIES],
		["sheep", SHEEP],
	] as const) {
		const cells = looks.map((look) => cellOf({ kind, look }));
		assert.ok(
			cells.every((cell) => cell >= 0 && cell < 14),
			`${kind}: ${cells}`,
		);
		// Those that wait for somebody else are the plain one, each with a sign of its own over it.
		const drawn = looks.map((look, at) => `${cells[at]} ${signOf(look) ?? ""}`);
		assert.equal(new Set(drawn).size, looks.length, kind);
	}
});
