// Looks in every plugin there is for the names that give code a machine: one that uses a new one, or a new plugin, fails
// here until somebody reads it and says in `paths.ts` whether it goes through the cage.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { DOORS, OURS, PI, REVIEWED, type Read, unknownPlugins } from "../paths.ts";

const LEFT_OUT = ["node_modules", "test", "scripts", "fixtures", "evals", "referee", "docs"];
const uses = (door: string, text: string) =>
	door.startsWith("node:") ? new RegExp(`"${door}(/promises)?"`).test(text) : new RegExp(`\\b${door}\\b`).test(text);

function doorsOf(folder: string): string[] {
	const texts: string[] = [];
	const walk = (at: string) => {
		for (const entry of readdirSync(at, { withFileTypes: true }))
			if (entry.isDirectory()) {
				if (!LEFT_OUT.includes(entry.name)) walk(join(at, entry.name));
			} else if (/\.tsx?$/.test(entry.name) && !entry.name.endsWith(".d.ts"))
				texts.push(readFileSync(join(at, entry.name), "utf8"));
	};
	walk(folder);
	return DOORS.filter((door) => texts.some((text) => uses(door, text)));
}

function check(base: string, known: Readonly<Record<string, Read>>, but: readonly string[] = []) {
	const found = Object.fromEntries(
		readdirSync(base, { withFileTypes: true })
			.filter((entry) => entry.isDirectory() && !but.includes(entry.name))
			.map(({ name }) => [name, doorsOf(join(base, name))] as const)
			.filter(([, doors]) => doors.length > 0),
	);
	const said = Object.fromEntries(Object.entries(known).map(([name, { doors }]) => [name, [...doors]]));
	assert.deepEqual(found, said, "a plugin reaches machines in a way nobody read: see paths.ts");
}

const ours = fileURLToPath(new URL("../../", import.meta.url));

it("knows every way Pi's own plugins have to a machine", () => {
	const at =
		process.env.JAULA_PI ?? fileURLToPath(new URL("../node_modules/@earendil-works/pi-roam/", import.meta.url));
	check(join(at, "plugins"), PI);
});

it("knows every way this repository's plugins have", () => {
	check(ours, OURS, ["pi-jaula"]);
	const names = readdirSync(ours)
		.map((name) => join(ours, name, "plugin.json"))
		.filter((file) => existsSync(file))
		.map((file) => JSON.parse(readFileSync(file, "utf8")).name as string);
	assert.deepEqual([...REVIEWED].sort(), names.sort());
});

it("tells of a plugin nobody read", () => {
	const all = [
		{ name: "pi.tools", title: "Coding tools" },
		{ name: "ram4.captains", title: "Collies" },
		{ name: "ram4.new", title: "New" },
		{ name: "someone.else", title: "Else" },
	];
	assert.deepEqual(unknownPlugins(all), ["New", "Else"]);
});
