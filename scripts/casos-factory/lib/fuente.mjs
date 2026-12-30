// The code the cases come from: a checkout of this repository, its plugins imported as they are, never copied.

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const HERE = fileURLToPath(new URL("..", import.meta.url));
const BALANCER = "plugins/pi-balancer";
const VERDICTS = "plugins/pi-verdicts";

/** The modules of the checkout at `root`, and Pi Roam and Chord as those plugins find them. */
export async function load(root) {
	const from = (path) => import(pathToFileURL(join(root, path)).href);
	const installed = join(root, BALANCER, "node_modules/@earendil-works");
	if (!existsSync(join(installed, "pi-roam/package.json")))
		throw new Error(`${BALANCER} has no Pi Roam: link it first, as CONTRIBUTING.md says («Preparar el entorno»)`);
	// The very files the plugins import: another copy would be other modules, with other contracts.
	const packed = (name) => JSON.parse(readFileSync(join(installed, name, "package.json"), "utf8"));
	const pi = (name, path) => {
		const { exports } = packed(name);
		const [, last] = /([^/]+)$/.exec(path);
		const file = exports[path]?.import ?? exports[path.replace(last, "*")].import.replace("*", last);
		return import(pathToFileURL(realpathSync(join(installed, name, file))).href);
	};
	const modules = {
		...{ choose: "choose", limits: "limits", governed: "governed", dispatch: "dispatch", contract: "contract" },
		...{ store: "store", queue: "queue", taken: "taken", placer: "placer", file: "file", measure: "measure" },
	};
	const loaded = await Promise.all(
		Object.entries(modules).map(async ([name, file]) => [name, await from(`${BALANCER}/${file}.ts`)]),
	);
	return {
		root,
		piRoam: packed("pi-roam").version,
		...Object.fromEntries(loaded),
		verdict: await from(`${VERDICTS}/verdict.ts`),
		publish: await from(`${VERDICTS}/publish.ts`),
		v1: await pi("pi-roam", "./v1"),
		server: await pi("pi-roam", "./v1/server"),
		sessions: await pi("pi-roam", "./v1/sessions"),
		environments: await pi("pi-roam", "./v1/environments"),
		chord: await pi("chord", "."),
		sqlite: await pi("chord", "./sqlite/node"),
	};
}

/** The files that run for a function, by the first part of its name. */
const FILES = {
	choose: [`${BALANCER}/choose.ts`],
	limits: [`${BALANCER}/limits.ts`],
	governed: [`${BALANCER}/governed.ts`],
	dispatch: [`${BALANCER}/dispatch.ts`],
	"dispatch.file": [`${BALANCER}/file.ts`],
	queue: [`${BALANCER}/store.ts`],
	"queue.words": [`${BALANCER}/placer.ts`],
	"queue.changed": [`${BALANCER}/placer.ts`],
	"queue.keep": [`${BALANCER}/queue.ts`],
	"queue.run": [`${BALANCER}/queue.ts`],
	holds: [`${BALANCER}/taken.ts`],
	verdict: [`${VERDICTS}/verdict.ts`],
	publish: [`${VERDICTS}/publish.ts`],
};
export const filesOf = (fn) => FILES[fn] ?? FILES[fn.split(".")[0]];

const IMPORT = /^(?:import|export)\s(?!type\s)[^;"]*?(?:from\s+)?"(\.{1,2}\/[^"]+)"/gm;
/** `files` and every one of the plugin's they import, types apart. */
export function closure(root, files) {
	const all = new Set();
	const add = (file) => {
		if (all.has(file)) return;
		all.add(file);
		for (const [, to] of readFileSync(join(root, file), "utf8").matchAll(IMPORT))
			add(relative(root, resolve(root, dirname(file), to)));
	};
	files.forEach(add);
	return [...all].sort();
}

const git = (root, ...args) => execFileSync("git", ["-C", root, ...args], { encoding: "utf8" }).trim();

/** The last commit that changed what runs for each function. Throws where git can't tell. */
export function commits(root) {
	if (git(root, "rev-parse", "--is-shallow-repository") === "true")
		throw new Error("a shallow clone doesn't tell which commit a file is from: git fetch --unshallow");
	const known = new Map();
	return (fn) => {
		const files = closure(root, filesOf(fn));
		const key = files.join("\n");
		if (!known.has(key)) {
			const dirty = git(root, "status", "--porcelain", "--", ...files);
			if (dirty !== "") throw new Error(`not committed, so no commit has it:\n${dirty}`);
			known.set(key, git(root, "log", "-1", "--format=%H", "--", ...files));
		}
		return known.get(key);
	};
}
