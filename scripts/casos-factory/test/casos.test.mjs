// The cases as another repository reads them: what is written, what it covers, and the mode that answers.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
	cpSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { before, describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { closure, filesOf } from "../lib/fuente.mjs";

const HERE = fileURLToPath(new URL("..", import.meta.url));
const CLI = join(HERE, "casos.mjs");
const run = (args, input = "") => spawnSync(process.execPath, [CLI, ...args], { encoding: "utf8", input });
const answers = (lines) => {
	const ran = run(
		["contestar"],
		lines.map((line) => (typeof line === "string" ? line : JSON.stringify(line))).join("\n"),
	);
	assert.equal(ran.status, 0, ran.stderr);
	return ran.stdout
		.trim()
		.split("\n")
		.map((line) => JSON.parse(line));
};

let text;
let cases;
let manifest;
before(() => {
	text = readFileSync(join(HERE, "casos.ndjson"), "utf8");
	cases = text
		.trimEnd()
		.split("\n")
		.map((line) => JSON.parse(line));
	manifest = JSON.parse(readFileSync(join(HERE, "manifiesto.json"), "utf8"));
});

describe("the set", () => {
	test("has the functions the issue names, each case with the commit it came from", () => {
		const has = new Set(cases.map(({ fn }) => fn.split(".")[0]));
		for (const fn of ["choose", "limits", "governed", "dispatch", "verdict", "queue", "holds", "publish"])
			assert.ok(has.has(fn), fn);
		for (const { id, commit } of cases) {
			assert.match(commit, /^[0-9a-f]{40}$/, id);
			assert.ok(manifest.commits.includes(commit), id);
		}
	});

	test("is the one its hash says, and one with a changed byte isn't", () => {
		const hash = (of) => createHash("sha256").update(of).digest("hex");
		assert.equal(hash(text), manifest.sha256);
		assert.notEqual(hash(`${text} `), manifest.sha256);
		assert.equal(cases.length, manifest.casos);
	});

	test("is what the code answers now, byte by byte, run twice", () => {
		const [one, two] = [run(["generar", "--salida", "-"]), run(["generar", "--salida", "-"])];
		assert.equal(one.status, 0, one.stderr);
		assert.equal(one.stdout, two.stdout);
		const bare = (of) => of.replaceAll(/"commit":"[0-9a-f]{40}"/g, "");
		assert.equal(bare(one.stdout), bare(text));
	});

	test("is plain: sorted, each id once, keys in order, numbers with one reading", () => {
		const ids = cases.map(({ id }) => id);
		assert.deepEqual(ids, [...new Set(ids)].sort());
		const inOrder = (value, at) => {
			if (typeof value === "number") {
				assert.ok(Number.isFinite(value) && !Object.is(value, -0), at);
				assert.ok(!Number.isInteger(value) || Number.isSafeInteger(value), at);
				assert.doesNotMatch(String(value), /e/, at);
			} else if (value !== null && typeof value === "object") {
				for (const [key, each] of Object.entries(value)) inOrder(each, `${at}.${key}`);
			}
		};
		for (const each of cases) inOrder(each, each.id);
		// The keys as written: `JSON.parse` would put those like a number first.
		for (const line of text.trimEnd().split("\n").slice(0, 50))
			assert.match(line, /^\{"commit":.*"fn":.*"id":.*"input":.*"output":/);
	});

	test("names no real machine, repository, person or place", () => {
		// Where the file is, and the variable that names it, are the code's own.
		const said = text.replaceAll(/RSTACK_DISPATCH|\.config\/rstack\//g, "");
		const no = (what) => assert.deepEqual(said.match(what)?.slice(0, 3) ?? [], []);
		no(/\b\d{1,3}(?:\.\d{1,3}){3}\b/);
		no(/[\w.]+@[\w-]+\.\w+/);
		no(/\/home\/|\/Users\/|\/tmp\/|\.ts\.net|ram4|earendil|rstack/i);
		const [names, machines] = [new Set(), new Set()];
		const walk = (value) => {
			if (value === null || typeof value !== "object") return;
			for (const [key, each] of Object.entries(value)) {
				if (key === "repo" && typeof each === "string") names.add(each.split(/[/ ]/)[0].toLowerCase());
				if ((key === "machine" || key === "name") && typeof each === "string") machines.add(each);
				walk(each);
			}
		};
		for (const each of cases) walk(each);
		const allowed = [
			"",
			"acme",
			"*",
			"a",
			"otra",
			"acme-2",
			"ac-me",
			"acme.sa",
			"_acme",
			"-acme",
			"0a9",
			"90",
			"9acme",
			"sin-barra",
			"a".repeat(39),
		];
		// Made up, or a letter alone.
		const made = /^ ?(?:m[aá]quina[ -]\w-?|ｍａｑｕｉｎａ-a|id-\w|.{0,2})$/iu;
		assert.deepEqual(
			[...machines].filter((name) => !made.test(name)),
			[],
		);
		for (const owner of names) assert.ok(allowed.includes(owner), owner);
	});
});

/** Every reason a machine is left out for in `choose.ts`, `limits.ts` and `placer.ts`. */
const REASONS = {
	barredCaptain: /^only a collie's, by dispatch\.json$/,
	barredAbsent: /^not in dispatch\.json$/,
	barredInvalid: /^dispatch\.json was never valid/,
	never: /^excluded$/,
	changed: /^another machine answers under this name now/,
	off: /^not let in yet$/,
	paused: /^paused$/,
	access: /^its agents may not work there from here$/,
	role: /^takes no verifier$/,
	repo: /^not a machine for /,
	otherRepos: /^only for the repos that name it$/,
	complexity: /^takes acme\/\S+ up to low complexity$/,
	otherComplexity: /^takes other work up to /,
	separate: /^its worker ran there$/,
	lacks: /^can't open /,
	neverFits: /GB never fit there: it has /,
	heldKept: /^kept for one that has waited long$/,
	heldFirst: /^another session waits for it first$/,
	heldFailed: /^a session could not be opened there a moment ago$/,
	full: /^full: \d+ of \d+ sessions$/,
	unmeasured: /^it could not be measured$/,
	problem: /^connection refused$/,
	ram: /^[\d.]+ GB of RAM available, needs /,
	ramPromised: /^[\d.]+ GB of RAM available of [\d.]+, the rest promised, needs /,
	swap: /^\d+% of its swap in use/,
	disk: /GB of disk free, needs /,
	busyCpu: /^busy: CPU at \d+% \(over \d+%\)$/,
	busyRam: /^busy: [\d.]+ GB of RAM available \(under /,
	busyBoth: /^busy: CPU .* and .* GB of RAM/,
	brakeMemory: /^short of memory for the last minute/,
	brakeLoad: /tasks per core$/,
	brakeWait: /% of the time$/,
	cpu: /^CPU at \d+%, takes more up to /,
};
/** What they decide is a number, and no time comes back in it. */
const NUMERIC = ["limits.cpuStrain", "limits.usualMinRam", "limits.newMachine", "governed.governed", "holds.count"];
/** Every number of the design's «Placement» table, by the rule its cases say they try. */
const NUMBERS = [
	...[
		"cpu-wait-60",
		"load-per-core-2",
		"swap-50",
		"swap-little-left-25",
		"min-ram-1",
		"min-ram-1.5",
		"min-ram-size-8",
	],
	...["min-disk-3", "urgent-2h", "pause-60s", "expires-24h", "patience-30min", "kept-10min", "kept-again-60min"],
	...["hold-opening-2min", "hold-waiting-5min", "hold-fresh-3min"],
];

describe("what it covers", () => {
	test("every reason to leave a machine out", () => {
		const whys = new Set();
		const walk = (value) => {
			if (value === null || typeof value !== "object") return;
			if (typeof value.machine === "string" && typeof value.why === "string") whys.add(value.why);
			for (const each of Object.values(value)) walk(each);
		};
		for (const { output } of cases) walk(output);
		// In a queue's row they come after the machine's name.
		const said = [...whys].flatMap((why) => [why, ...why.split("; ").map((each) => each.replace(/^[^:]+: /, ""))]);
		const missing = Object.entries(REASONS).filter(([, reason]) => !said.some((why) => reason.test(why)));
		assert.deepEqual(
			missing.map(([name]) => name),
			[],
		);
	});

	test("every number of the table at it, one less and one more, and the decision changes there", () => {
		const tries = Map.groupBy(
			cases.filter(({ rule }) => rule !== undefined),
			({ id }) => id.slice(0, id.lastIndexOf(".")),
		);
		// Without its numbers: a time or a percent told back is no decision.
		const decided = ({ output }) =>
			JSON.stringify(output, (_key, value) => (typeof value === "number" ? 0 : value)).replaceAll(
				/\d+(\.\d+)?/g,
				"0",
			);
		const shape = (each) => (NUMERIC.includes(each.fn) ? JSON.stringify(each.output) : decided(each));
		const flat = [];
		for (const [id, three] of tries) {
			assert.deepEqual(three.map(({ edge }) => edge).sort(), ["above", "at", "below"], id);
			if (new Set(three.map(shape)).size === 1) flat.push(id);
		}
		assert.deepEqual(flat, [], "these edges change nothing");
		for (const rule of NUMBERS)
			assert.ok(
				[...tries.values()].some(([one]) => one.rule === rule),
				rule,
			);
	});

	test("all the problems of a file at once, and inputs that are no input", () => {
		const parsed = cases.filter(({ fn }) => fn === "dispatch.parse");
		assert.ok(Math.max(...parsed.map(({ output }) => output.problems?.length ?? 0)) >= 20);
		for (const fn of ["choose", "governed"])
			assert.ok(
				cases.some((each) => each.fn.startsWith(fn) && each.output?.invalid !== undefined),
				fn,
			);
	});
});

describe("the mode that answers", () => {
	test("answers every case of the set as the set says, in order", () => {
		const given = answers(cases.map(({ id, fn, input }) => ({ id, fn, input })));
		assert.deepEqual(
			given.map(({ id }) => id),
			cases.map(({ id }) => id),
		);
		for (const [at, { output }] of given.entries()) assert.deepEqual(output, cases[at].output, cases[at].id);
	});

	test("answers what no case has, and says what it can't read without stopping", () => {
		const { input } = cases.find(({ fn }) => fn === "limits.usualMinRam");
		const [mine, unknown, broken, ambiguous, last] = answers([
			{ id: "x", fn: "limits.usualMinRam", input: { ...input, ramTotalGb: 7.25 } },
			{ id: "y", fn: "nada", input: {} },
			"{no",
			'{"id":"z","fn":"limits.usualMinRam","input":{"ramTotalGb":9007199254740993}}',
			{ id: "w", fn: "verdict.verdictOf", input: { text: "" } },
		]);
		assert.deepEqual(mine, { id: "x", output: 1 });
		assert.match(unknown.error, /nada/);
		assert.equal(broken.id, null);
		assert.match(ambiguous.error, /9007199254740993/);
		assert.deepEqual(last, { id: "w", output: null });
	});
});

/** They name the second of two repositories alike, which is another one the other way round. */
const INSIDE = ["dispatch.parse.all-wrong", "dispatch.parse.repo.twice"];

/** JSON with the keys of every object the other way round: as written, since an object would put those like numbers first. */
const turned = (value) => {
	if (value === null || typeof value !== "object") return JSON.stringify(value);
	if (Array.isArray(value)) return `[${value.map(turned).join(",")}]`;
	const keys = Object.keys(value).reverse();
	return `{${keys.map((key) => `${JSON.stringify(key)}:${turned(value[key])}`).join(",")}}`;
};
/** The same of the JSON inside a text: rstack's file. */
const turnedInside = (value) => {
	if (typeof value === "string" && value.startsWith("{")) {
		try {
			return turned(JSON.parse(value));
		} catch {
			return value;
		}
	}
	if (value === null || typeof value !== "object") return value;
	if (Array.isArray(value)) return value.map(turnedInside);
	return Object.fromEntries(Object.entries(value).map(([key, each]) => [key, turnedInside(each)]));
};

describe("no answer goes by", () => {
	const same = (lines, but = []) => {
		const given = answers(lines);
		const other = given.filter(({ output }, at) => JSON.stringify(output) !== JSON.stringify(cases[at].output));
		assert.deepEqual(
			other.map(({ id }) => id),
			but,
		);
	};

	test("the order of an object's keys", () => {
		const lines = cases.map(
			({ id, fn, input }) => `{"input":${turned(input)},"fn":"${fn}","id":${JSON.stringify(id)}}`,
		);
		assert.ok(lines.some((line, at) => !line.includes(JSON.stringify(cases[at].input))));
		same(lines);
	});

	test("the order of the keys in rstack's file, but to say which of two alike is the second", () => {
		same(
			cases.map(({ id, fn, input }) => ({ id, fn, input: turnedInside(input) })),
			INSIDE,
		);
	});

	test("what the made-up Pi can't know: that is no input, found before anything runs", () => {
		const base = cases.find(({ id }) => id === "queue.run.waits-and-opens").input;
		const [machine] = base.machines;
		const measured = (more) => ({ ...base, machines: [{ ...machine, measured: { ...machine.measured, ...more } }] });
		const step = (one) => ({ ...base, steps: [...base.steps, { at: 0, ...one }] });
		const last = `/steps/${base.steps.length}`;
		const tries = [
			[measured({ cpuPercent: 33.33 }), "/machines/0/measured"],
			[measured({ ramGb: 1.05 }), "/machines/0/measured"],
			[measured({ promisedGb: 0.01 }), "/machines/0/measured"],
			[measured({ cpuWaitPercent: 100.1 }), "/machines/0/measured"],
			[measured({ diskGb: 1e15 }), "/machines/0/measured"],
			[step({ do: "say", machine: "nadie", says: { measured: null, problem: "x" } }), `${last}/machine`],
			[step({ do: "say", machine: machine.id, says: { usedGb: 0.05 } }), `${last}/says/measured`],
			[step({ do: "folders", machine: "nadie", noFolder: "x" }), `${last}/machine`],
			[step({ do: "gone", machine: "nadie" }), `${last}/machine`],
			[step({ do: "ask", id: "a", wanted: {}, machine: "" }), `${last}/machine`],
			[step({ do: "ask", id: "a", wanted: {}, comes: "noFolder" }), `${last}/failure`],
		];
		const given = answers(tries.map(([input], id) => ({ id, fn: "queue.run", input })));
		assert.deepEqual(
			given.map(({ output }) => output),
			tries.map(([, invalid]) => ({ invalid })),
		);
		const [half] = answers(['{"id":"m","fn":"verdict.verdictOf","input":{"text":"\\ud800"}}']);
		assert.match(half.error, /half a character/);
		// Words of V8's, or of `lib/mundo.mjs`: in no answer.
		for (const { id, output } of cases)
			assert.doesNotMatch(
				JSON.stringify(output),
				/Cannot |undefined|is not a|NaN|Unexpected|the cases have no|not heard/,
				id,
			);
	});
});

describe("when the code changes", () => {
	test("says which cases changed, and only those", (t) => {
		const dir = mkdtempSync(join(tmpdir(), "casos-"));
		t.after(() => rmSync(dir, { recursive: true, force: true }));
		const [first, second, ...rest] = cases;
		const before = [{ ...first, output: "otra cosa" }, ...rest, { ...second, id: "zz.no-longer" }];
		const file = join(dir, "antes.ndjson");
		writeFileSync(file, `${before.map((each) => JSON.stringify(each)).join("\n")}\n`);
		const ran = run(["comparar", file]);
		assert.equal(ran.status, 1, ran.stderr);
		assert.match(ran.stdout, new RegExp(`cambió +${first.id}`));
		assert.match(ran.stdout, new RegExp(`nuevo +${second.id}`));
		assert.match(ran.stdout, /falta +zz\.no-longer/);
		assert.match(ran.stdout, /1 cambiaron, 1 nuevos, 1 faltan, 0 fallan/);
		assert.equal(run(["comparar", join(HERE, "casos.ndjson")]).status, 0);
	});

	test("names those it has no answer for, and goes on", (t) => {
		const dir = mkdtempSync(join(tmpdir(), "casos-"));
		t.after(() => rmSync(dir, { recursive: true, force: true }));
		for (const name of ["pi-balancer", "pi-verdicts"]) {
			const [from, to] = [join(HERE, "../../plugins", name), join(dir, "plugins", name)];
			cpSync(from, to, { recursive: true, filter: (path) => !/[\\/](?:node_modules|test)$/.test(path) });
			mkdirSync(join(to, "node_modules"));
			symlinkSync(
				realpathSync(join(from, "node_modules/@earendil-works")),
				join(to, "node_modules/@earendil-works"),
				"dir",
			);
		}
		const file = join(dir, "plugins/pi-balancer/limits.ts");
		const code = readFileSync(file, "utf8");
		const [now, then] = [
			"ramTotalGb !== undefined && ramTotalGb <= 8 ? 1 : 1.5;",
			'ramTotalGb === undefined ? Number.POSITIVE_INFINITY : ramTotalGb === 0 ? (() => { throw new Error("se rompió"); })() : ramTotalGb <= 8 ? 1 : 1.5;',
		];
		assert.ok(code.includes(now));
		writeFileSync(file, code.replace(now, then));
		const ran = run(["comparar", "--fuente", dir]);
		assert.equal(ran.status, 1, ran.stderr);
		assert.match(ran.stdout, /falla +limits\.usualMinRam\.size-0\n +se rompió/);
		assert.match(ran.stdout, /falla +limits\.usualMinRam\.size-unknown\n +a number with no plain form/);
		assert.match(ran.stdout, new RegExp(`${cases.length} casos: .* 0 nuevos, 0 faltan, [1-9]\\d* fallan`));
		const wrote = run(["generar", "--fuente", dir, "--salida", dir]);
		assert.notEqual(wrote.status, 0);
	});

	test("the commit of a case is of a file that runs for it", () => {
		const root = join(HERE, "../..");
		for (const fn of ["queue.words", "queue.changed", "queue.run"])
			assert.ok(closure(root, filesOf(fn)).includes("plugins/pi-balancer/placer.ts"), fn);
	});
});
