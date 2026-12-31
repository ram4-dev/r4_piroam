import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { it } from "node:test";
import { cifras, leeme, plantilla } from "../cifras.ts";

const NUMBERS = /\d[\d.,]*/g;

it("the README is what the data says", () => {
	assert.equal(
		readFileSync(new URL("../README.md", import.meta.url), "utf8"),
		leeme(),
		"npm run informe -- --escribir",
	);
});

it("no number of the data is typed by hand", () => {
	// What a person did decide or read elsewhere: versions, issues, the rules' own limits, the list's order.
	const own = [
		...["#183", "#92", "1.11.0", "cada 250 ms", "300 ms", "cada 20 ms", "10 s", "50 ms", "60 ms", "en 3 s", "2 s"],
		...["unos 15 s", "hasta 60 s", "ram4-dev", "r4_piroam", "p95"],
	];
	let text = plantilla()
		.replace(/\{\{[^}]+\}\}/g, "")
		.replace(/```[\s\S]*?```/g, "")
		.replace(/^\d+\. /gm, "")
		.replace(/^La corta tarda .*$/m, "");
	for (const known of own) {
		assert.ok(text.includes(known), `"${known}" is no longer there`);
		text = text.replaceAll(known, "");
	}
	assert.deepEqual(text.match(NUMBERS) ?? [], []);
});

it("every number of the report is used", () => {
	const text = plantilla();
	for (const name of Object.keys(cifras()))
		if (!/^(sellar|archivar)\.|^carrera\./.test(name)) assert.ok(text.includes(`{{${name}}}`), name);
});
