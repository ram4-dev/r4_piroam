// Looks in every plugin there is for the names that give code a machine: one that uses a new one, or a new plugin, fails
// here until somebody reads it and says in `paths.ts` whether it goes through the cage.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { DOORS, OURS, PI, REVIEWED, type Read, unknownPlugins } from "../paths.ts";

const LEFT_OUT = ["node_modules", "test", "scripts", "fixtures", "evals", "referee", "docs"];
const uses = (door: string, text: string): number =>
	text.match(new RegExp(door.startsWith("node:") ? `"${door}(/promises)?"` : `\\b${door}\\b`, "g"))?.length ?? 0;

/** How many times each door is named in `folder`. */
function doorsOf(folder: string): Record<string, number> {
	const texts: string[] = [];
	const walk = (at: string) => {
		for (const entry of readdirSync(at, { withFileTypes: true }))
			if (entry.isDirectory()) {
				if (!LEFT_OUT.includes(entry.name)) walk(join(at, entry.name));
			} else if (/\.tsx?$/.test(entry.name) && !entry.name.endsWith(".d.ts"))
				texts.push(readFileSync(join(at, entry.name), "utf8"));
	};
	walk(folder);
	return Object.fromEntries(
		DOORS.map((door) => [door, texts.reduce((sum, text) => sum + uses(door, text), 0)] as const).filter(
			([, times]) => times > 0,
		),
	);
}

function check(base: string, known: Readonly<Record<string, Read>>, but: readonly string[] = []) {
	const found = Object.fromEntries(
		readdirSync(base, { withFileTypes: true })
			.filter((entry) => entry.isDirectory() && !but.includes(entry.name))
			.map(({ name }) => [name, doorsOf(join(base, name))] as const)
			.filter(([, doors]) => Object.keys(doors).length > 0),
	);
	const said = Object.fromEntries(Object.entries(known).map(([name, { doors }]) => [name, [...doors]]));
	const names = Object.fromEntries(Object.entries(found).map(([name, doors]) => [name, Object.keys(doors)]));
	assert.deepEqual(names, said, "a plugin reaches machines in a way nobody read: see paths.ts");
	return found;
}

type Times = Record<string, Record<string, number>>;
const ROADS = new URL("roads.json", import.meta.url);
const roads = JSON.parse(readFileSync(ROADS, "utf8")) as { version: string; pi: Times; ours: Times };
/** One more use of a door that a plugin already had is one more to read. */
const more = (found: Times, read: Times): string[] =>
	Object.entries(found).flatMap(([name, doors]) =>
		Object.entries(doors)
			.filter(([door, times]) => times > (read[name]?.[door] ?? 0))
			.map(([door, times]) => `${name}: ${door}, ${read[name]?.[door] ?? 0} → ${times}`),
	);
/** Read them first; then JAULA_ROADS=write notes the new ones. */
function told(found: Times, which: "pi" | "ours", version = roads.version): void {
	if (process.env.JAULA_ROADS === "write") {
		roads[which] = found;
		roads.version = version;
		writeFileSync(ROADS, `${JSON.stringify(roads, null, "\t")}\n`);
	} else if (version === roads.version) assert.deepEqual(more(found, roads[which]), [], "uses that nobody read");
}

const ours = fileURLToPath(new URL("../../", import.meta.url));

it("knows every way Pi's own plugins have to a machine", () => {
	const at =
		process.env.JAULA_PI ?? fileURLToPath(new URL("../node_modules/@earendil-works/pi-roam/", import.meta.url));
	const { version } = JSON.parse(readFileSync(join(at, "package.json"), "utf8")) as { version: string };
	// Of another version of Pi, only which plugin uses what.
	told(check(join(at, "plugins"), PI), "pi", version);
});

it("knows every way this repository's plugins have", () => {
	told(check(ours, OURS, ["pi-jaula"]), "ours");
	const names = readdirSync(ours)
		.map((name) => join(ours, name, "plugin.json"))
		.filter((file) => existsSync(file))
		.map((file) => JSON.parse(readFileSync(file, "utf8")).name as string);
	assert.deepEqual([...REVIEWED].sort(), names.sort());
});

it("tells of one more use of what a plugin already used, and of a connection of its own", () => {
	const at = mkdtempSync(join(tmpdir(), "roads-"));
	try {
		writeFileSync(join(at, "a.ts"), "reachMachine(x);");
		const before = { a: doorsOf(at) };
		assert.deepEqual(more({ a: doorsOf(at) }, before), []);
		writeFileSync(join(at, "b.ts"), "reachMachine(y); new Connection({ command: [piEnvDaemons().local] });");
		assert.deepEqual(more({ a: doorsOf(at) }, before), [
			"a: reachMachine, 1 → 2",
			"a: new Connection, 0 → 1",
			"a: piEnvDaemons, 0 → 1",
		]);
	} finally {
		rmSync(at, { recursive: true });
	}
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
