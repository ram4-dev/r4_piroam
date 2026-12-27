// Runs each case with the collies' skills on and off, on a real model, and has another run judge what the collie did
// against the case's marks, without knowing which it was. Spends of the subscription `claude` is signed in to.

import { spawn } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { emptyConfig } from "../collie-memory/aislar.ts";
import { openBridge, type Quota } from "../collie-memory/bridge.ts";
import { openWorld } from "../collie-memory/world.ts";
import { CASES, type Case } from "./casos.ts";

const { values: asked } = parseArgs({
	options: {
		solo: { type: "string" },
		variantes: { type: "string", default: "con,sin" },
		repeticiones: { type: "string", default: "2" },
		modelo: { type: "string", default: "claude-opus-5-6" },
		esfuerzo: { type: "string", default: "medium" },
		tope: { type: "string", default: "3" },
		"cupo-semana": { type: "string", default: "0.5" },
		salida: { type: "string", default: join(import.meta.dirname, "corridas.jsonl") },
	},
});
const model = { model: asked.modelo, effort: asked.esfuerzo };
const LIMIT_MS = 480_000;
const VARIANTS = ["con", "sin"] as const;

const work = mkdtempSync(join(tmpdir(), "cs-"));
process.env.REAL_HOME ??= process.env.HOME ?? "";
process.env.HOME = join(work, "home");
mkdirSync(process.env.HOME);

/** The same plugin with every skill off from the start, as its owner would switch them. */
function allOff(folder: string): void {
	const path = join(folder, "skills-desk.ts");
	const code = readFileSync(path, "utf8");
	const changed = code
		.replace("empty: { off: [] }", "empty: { off: [...SKILLS] }")
		.replace("import { CollieSkills }", "import { CollieSkills, SKILLS }");
	if (!/off: \[\.\.\.SKILLS\]/.test(changed) || !/CollieSkills, SKILLS/.test(changed))
		throw new Error("skills-desk.ts is another now");
	writeFileSync(path, changed);
}

/** Asks the model once, with nothing of this machine in the request. */
function askOnce(system: string, text: string): Promise<{ result: string; usd: number }> {
	const folder = mkdtempSync(join(tmpdir(), "cj-"));
	return new Promise((resolve, reject) => {
		const cli = spawn(
			"claude",
			[
				...["-p", "--model", model.model, "--effort", "low", "--system-prompt", system, "--tools", ""],
				...["--setting-sources", "", "--strict-mcp-config", "--disable-slash-commands", "--output-format", "json"],
			],
			{ cwd: folder, env: { ...process.env, HOME: process.env.REAL_HOME, ...emptyConfig(join(folder, "config")) } },
		);
		const timer = setTimeout(() => cli.kill("SIGKILL"), LIMIT_MS);
		let out = "";
		cli.stdout.on("data", (part) => {
			out += part;
		});
		cli.on("close", () => {
			clearTimeout(timer);
			rmSync(folder, { recursive: true, force: true });
			try {
				const { result, total_cost_usd: usd, is_error } = JSON.parse(out);
				if (is_error) throw new Error(result);
				resolve({ result, usd });
			} catch (error) {
				reject(error);
			}
		});
		cli.stdin.end(text);
	});
}

const JUDGE =
	"Corregís el trabajo de un agente que dirige a otros. Te dan lo que sabía, lo que le pidieron, los scripts que corrió y su respuesta final, y una lista de puntos. " +
	"De cada punto decidís si se cumple, por lo que está escrito y no por lo que supongas. Ante la duda, no se cumple. " +
	'Contestás solo un JSON: {"puntos":[true,false,…]}, en el orden de la lista.';

async function judge(each: Case, codes: readonly string[], answer: string) {
	// That it read a skill would tell which one it was.
	const shown = codes.filter((code) => !/read_skill/.test(code) || /__(issue|start|edit_page|write)\b/.test(code));
	const { result, usd } = await askOnce(
		JUDGE,
		[
			`# Lo que sabía\n${JSON.stringify(each.memory, null, 1)}`,
			...(each.before === undefined ? [] : [`# Lo que le dijeron antes\n${each.before.says}`]),
			`# Lo que le pidieron\n${each.ask.text}`,
			`# Los scripts que corrió\n${shown.map((code) => code.replace(/^.*read_skill.*$/gm, "")).join("\n---\n")}`,
			`# Su respuesta final\n${answer}`,
			`# Los puntos\n${each.marks.map((mark, n) => `${n + 1}. ${mark}`).join("\n")}`,
		].join("\n\n"),
	);
	const { puntos } = JSON.parse(/\{[\s\S]*\}/.exec(result)![0]) as { puntos: boolean[] };
	if (puntos.length !== each.marks.length) throw new Error("the judge skipped a mark");
	return { puntos, usd };
}

const quota: Quota = { fiveHour: 0, week: 0, overage: false };
const bridge = await openBridge(quota);
const worlds = {
	con: await openWorld(join(work, "con"), undefined),
	sin: await openWorld(join(work, "sin"), undefined, allOff),
};
const done = new Set(
	existsSync(asked.salida)
		? readFileSync(asked.salida, "utf8")
				.split("\n")
				.filter(Boolean)
				.map((line) => JSON.parse(line).key as string)
		: [],
);
let usd = 0;
let failed = 0;
try {
	for (let rep = 1; rep <= Number(asked.repeticiones); rep++)
		for (const each of CASES)
			for (const variant of VARIANTS) {
				const key = [each.id, variant, rep, model.model, model.effort].join("/");
				if (!asked.variantes.split(",").includes(variant)) continue;
				if (done.has(key) || (asked.solo !== undefined && !asked.solo.split(",").includes(each.id))) continue;
				if (
					usd >= Number(asked.tope) ||
					quota.fiveHour > 0.8 ||
					quota.week > Number(asked["cupo-semana"]) ||
					quota.overage ||
					failed >= 4
				) {
					console.log(`stopped before ${key}: ${usd.toFixed(2)} USD, ${JSON.stringify(quota)}, ${failed} failed`);
					continue;
				}
				const id = `${each.id}-${variant}-${rep}`;
				const script = each.before === undefined ? [] : [each.before.answer];
				const { url, talk, close } = bridge.talk(id, model, script, each.before?.summary ?? "");
				const collie = await worlds[variant].collie(id, url, each.memory);
				try {
					if (each.before !== undefined) {
						await collie.ask({ from: "owner", text: each.before.says }, LIMIT_MS);
						await collie.compact();
					}
					const answer = await Promise.race([collie.ask(each.ask, LIMIT_MS), talk.broken]);
					const { puntos, usd: judged } = await judge(each, talk.codes, answer);
					usd += judged;
					const read = [...talk.codes.join("\n").matchAll(/read_skill\(\{\s*name:\s*["']([\w-]+)/g)].map(
						(m) => m[1],
					);
					const points = puntos.filter(Boolean).length;
					const row = {
						key,
						case: each.id,
						variant,
						rep,
						...model,
						points,
						puntos,
						read,
						answer,
						codes: talk.codes,
					};
					appendFileSync(asked.salida, `${JSON.stringify({ ...row, spent: talk.spent })}\n`);
					console.log(`${key}: ${points}/${puntos.length} read [${read}] ${JSON.stringify(talk.spent)}`);
				} catch (error) {
					failed++;
					console.log(`! ${key}: ${error instanceof Error ? error.message : error}`);
				} finally {
					usd += talk.spent.usd;
					close();
					await collie.close();
				}
			}
} finally {
	bridge.close();
	await Promise.allSettled([worlds.con.close(), worlds.sin.close()]);
	rmSync(work, { recursive: true, force: true });
}
console.log(`${usd.toFixed(2)} USD at the list price, ${failed} failed, quota ${JSON.stringify(quota)}`);
process.exit(0);
