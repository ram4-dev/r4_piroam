// The cases RStack Factory's core is compared with: inputs and what the TypeScript of this repository answers to them.
//
//   node scripts/casos-factory/casos.mjs generar [--salida -|<carpeta>] [--fuente <checkout>]
//   node scripts/casos-factory/casos.mjs comparar [<casos.ndjson>] [--fuente <checkout>] [--detalle]
//   node scripts/casos-factory/casos.mjs contestar < entradas.ndjson
//   node scripts/casos-factory/casos.mjs cobertura
//
// How to use them: README.md, beside this file.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { parseArgs } from "node:util";
import { canon, parse } from "./lib/canon.mjs";
import { commits, HERE, load } from "./lib/fuente.mjs";
import { functions } from "./lib/funciones.mjs";

const ENTRIES = ["choose", "dispatch", "governed", "holds", "limits", "queue", "verdicts"];

const { values, positionals } = parseArgs({
	allowPositionals: true,
	options: { salida: { type: "string" }, fuente: { type: "string" }, detalle: { type: "boolean", default: false } },
});
const [act, file = join(HERE, "casos.ndjson")] = positionals;
const root = resolve(values.fuente ?? join(HERE, "../.."));

/** Every case's input, by id. */
async function entries() {
	const all = (await Promise.all(ENTRIES.map((name) => import(`./entradas/${name}.mjs`)))).flatMap(
		(each) => each.default,
	);
	const sorted = all.sort((a, b) => (a.id < b.id ? -1 : 1));
	const twice = sorted.find(({ id }, at) => id === sorted[at - 1]?.id);
	if (twice !== undefined) throw new Error(`two cases are ${twice.id}`);
	return sorted;
}

/**
 * The cases as `source` answers them now. The output is what JSON gives back, so what is compared is what is written.
 * One it has no answer for (it throws, or answers what JSON hasn't) goes to `failed`; without it nothing is answered.
 */
async function answered(source, { commit, failed } = {}) {
	const all = functions(source);
	const cases = [];
	for (const { id, fn, rule, edge, input } of await entries()) {
		const given = JSON.parse(canon(input));
		try {
			const output = JSON.parse(canon(await all[fn](given)));
			cases.push({
				...{ id, fn, rule, edge, input: given, output },
				...(commit && { commit: commit(fn) }),
			});
		} catch (error) {
			if (failed === undefined) throw new Error(`${id}: ${error.message}`, { cause: error });
			failed(id, error);
		}
	}
	return cases;
}

const acts = {
	async generar() {
		const source = await load(root);
		const cases = await answered(source, { commit: commits(root) });
		const text = cases.map((each) => `${canon(each)}\n`).join("");
		if (values.salida === "-") return void process.stdout.write(text);
		const manifest = {
			casos: cases.length,
			commits: [...new Set(cases.map(({ commit }) => commit))].sort(),
			piRoam: source.piRoam,
			sha256: createHash("sha256").update(text).digest("hex"),
			version: 1,
		};
		const to = resolve(values.salida ?? HERE);
		writeFileSync(join(to, "casos.ndjson"), text);
		writeFileSync(join(to, "manifiesto.json"), `${JSON.stringify(manifest, null, "\t")}\n`);
		console.log(`${cases.length} casos · sha256 ${manifest.sha256}`);
	},

	async comparar() {
		const before = new Map(
			readFileSync(file, "utf8")
				.trimEnd()
				.split("\n")
				.map((line) => parse(line))
				.map((each) => [each.id, each]),
		);
		const written = new Map([...before.values()].map(({ id, commit }) => [id, commit]));
		const broken = new Map();
		const now = await answered(await load(root), {
			failed: (id, error) => broken.set(id, error.message.split("\n")[0]),
		});
		let commitOf = () => undefined;
		try {
			const of = commits(root);
			for (const { fn } of now) of(fn);
			commitOf = of;
		} catch {
			// Changed and not committed yet: what it answers can be compared all the same.
		}
		const told = { cambió: 0, nuevo: 0, falta: 0, falla: 0 };
		const tell = (what, id, more = []) => {
			told[what]++;
			console.log([`${what.padEnd(6)} ${id}`, ...more].join("\n"));
		};
		for (const { id, input, output } of now) {
			const was = before.get(id);
			before.delete(id);
			if (was === undefined) {
				tell("nuevo", id);
				continue;
			}
			const parts = Object.entries({ input, output }).filter(([part, value]) => canon(was[part]) !== canon(value));
			if (parts.length === 0) continue;
			tell(
				"cambió",
				id,
				parts.flatMap(([part, value]) => differences(was[part], value, part)),
			);
		}
		for (const [id, why] of broken) {
			before.delete(id);
			tell("falla", id, [`         ${why}`]);
		}
		for (const id of before.keys()) tell("falta", id);
		const { cambió: changed, nuevo: added, falta: missing, falla: failing } = told;
		// The same answers from newer code: nothing to look at, but the commit written isn't its last any more.
		const older = now.filter(({ id, fn }) => commitOf(fn) !== undefined && written.get(id) !== commitOf(fn)).length;
		if (older > 0) console.log(`${older} casos salen hoy de otro commit: \`generar\` lo actualiza`);
		console.log(
			`${now.length + failing} casos: ${changed} cambiaron, ${added} nuevos, ${missing} faltan, ${failing} fallan`,
		);
		if (changed + added + missing + failing > 0) process.exitCode = 1;
	},

	/** One JSON a line, `{ id, fn, input }`; one answer a line, in order: `{ id, output }`, or `{ id, error }`. */
	async contestar() {
		const all = functions(await load(root));
		for await (const line of createInterface({ input: process.stdin, crlfDelay: Number.POSITIVE_INFINITY })) {
			if (line.trim() === "") continue;
			let id = null;
			let answer;
			try {
				id = idIn(line);
				const { fn, input } = parse(line);
				if (!Object.hasOwn(all, fn)) throw new Error(`no function is "${fn}": ${Object.keys(all).join(", ")}`);
				answer = canon({ id, output: await all[fn](input) });
			} catch (error) {
				answer = canon({ id, error: error.message });
			}
			process.stdout.write(`${answer}\n`);
		}
	},

	async cobertura() {
		const { covered } = await import("./lib/cobertura.mjs");
		console.log(await covered(root, async () => answered(await load(root))));
	},
};

/** The id of a line, also when a number of it can't be read as written. */
function idIn(line) {
	try {
		return JSON.parse(line).id ?? null;
	} catch {
		return null;
	}
}

/** Where two values differ, a line each. */
function differences(before, now, at) {
	const isBoth = [before, now].every((each) => each !== null && typeof each === "object");
	if (isBoth && Array.isArray(before) === Array.isArray(now)) {
		const keys = [...new Set([...Object.keys(before), ...Object.keys(now)])];
		return keys.flatMap((key) => differences(before[key], now[key], `${at}.${key}`));
	}
	const shown = (value) => (value === undefined ? "(no está)" : canon(value));
	if (shown(before) === shown(now)) return [];
	const short = (text) => (values.detalle || text.length <= 160 ? text : `${text.slice(0, 160)}…`);
	return [`         ${at}: ${short(shown(before))} → ${short(shown(now))}`];
}

if (!Object.hasOwn(acts, act ?? "")) {
	console.error(`uso: casos.mjs ${Object.keys(acts).join(" | ")}`);
	process.exit(2);
}
await acts[act]();
