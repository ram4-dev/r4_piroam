// A Pi for one case, under the real queue, places and choice: their store runs on a real Chord host in memory; what they
// ask Pi for (its machines, what each has, which sessions work) is answered from the case. The clock is the case's.

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const PI = "pi";
const OWNER = "duenio";
/** Where who asks is: a place of Pi, that may have machines Pi itself hasn't. */
export const ASKER = { principal: { kind: "person", person: OWNER, name: "" }, workspace: "casa" };
const turn = () => new Promise((resolve) => setImmediate(resolve));

/** What `reportError` prints of an error that is a bug, and no answer. */
const BUG = /^\S+ [\w ]+: [^:]+: (?:Type|Range|Reference|Syntax)Error\b/;

/**
 * Runs `work` with the time `clock.now` says, one at a time. Nothing takes long in it, however slow this machine is: a
 * case says itself what doesn't answer. `clock.faults`: what the world was asked and has no answer for. One, or a bug
 * the code went on from, and there is no answer: it would be this world's word, not the plugins'.
 */
export async function withClock(work) {
	const [now, error, { timeout }, { RSTACK_DISPATCH: named }] = [Date.now, console.error, AbortSignal, process.env];
	const clock = { now: 0, faults: [] };
	Date.now = () => clock.now;
	AbortSignal.timeout = () => new AbortController().signal;
	// What it reports it goes on from, and the case shows what came of it.
	console.error = (line) => {
		if (process.env.CASOS_DEBUG !== undefined) error(line);
		if (BUG.test(line)) clock.faults.push(line.split("\n")[0].replace(/^\S+ /, ""));
	};
	delete process.env.RSTACK_DISPATCH;
	try {
		const answer = await work(clock);
		if (clock.faults.length > 0) throw new Error(clock.faults[0]);
		return answer;
	} finally {
		Date.now = now;
		AbortSignal.timeout = timeout;
		console.error = error;
		if (named !== undefined) process.env.RSTACK_DISPATCH = named;
	}
}

/** The balancer's store as Pi serves it, on a host of its own. */
async function openStore({ v1, chord, sqlite, store, file }) {
	const context = v1.BACKGROUND_CONTEXT;
	const db = await chord.openStore(chord.sqliteBackend(await sqlite.openNodeSqliteDatabase(":memory:")), context);
	const failed = [];
	const host = chord.createHost({ store: db, onError: (error) => failed.push(error) });
	// rstack's file, read as `server.ts` does.
	const Files = v1.plugin("acme.casos").local("files", {
		version: 1,
		params: {},
		members: { now: v1.method(v1.obj({}), v1.str()) },
	});
	const beside = v1.defineFacet((facet) =>
		facet.serve(Files, (_params, self) => {
			const rows = self.liveQuery(self.get(store.BalancerStore, {}).file.all, {}, { first: 1 });
			return { now: async () => JSON.stringify(file.fileOf(rows.value.rows)) };
		}),
	);
	const facet = v1.defineFacet((each) => store.serveStore(each));
	const report = await host.load(
		[
			{ name: "ram4.balancer", facet },
			{ name: "acme.casos", facet: beside },
		],
		context,
	);
	if (report.failed.length > 0) throw report.failed[0].error;
	const call = (Type, name, args) => host.root(async (ctx) => (await ctx.get(Type, {}))[name](args, ctx), context);
	const ref = new Proxy(
		{},
		{ get: (_target, name) => (name === "then" ? undefined : (args) => call(store.BalancerStore, name, args)) },
	);
	return {
		ref,
		fileNow: async () => JSON.parse(await call(Files, "now", {})),
		close: async () => {
			await host.close(context);
			await db.close(context);
			if (failed.length > 0) throw new Error(`the store failed: ${JSON.stringify(failed)}`);
		},
	};
}

/** The name of a machine's system, where the case gives none. */
const HOST = "equipo";
/** What a Linux machine says when it has `measured` (`sayable`). `identity`, `null`: it has none to tell. */
function told({ id, identity = id, host = HOST, measured, usedGb = 0 }) {
	const [kb, share] = [
		(gb) => Math.round(gb * 1024 ** 2),
		(value) => `some avg10=0.00 avg60=${value} avg300=0.00 total=0`,
	];
	const { cores, cpuPercent, ramGb, ramTotalGb, swapTotalGb, swapUsedGb, diskGb, promisedGb } = measured;
	const idle = Math.round((100 - cpuPercent) * 10);
	const parts = {
		os: ["Linux"],
		host: [host],
		cores: [cores],
		disk: ["Filesystem 1024-blocks Used Available Capacity Mounted on", `/dev/a 1 1 ${kb(diskGb)} 1% /`],
		id: [identity ?? "uninitialized"],
		load: [`${measured.loadPerCore * cores} 0.00 0.00 1/1 1`],
		pressure: [share(measured.memoryPressure ? 10 : 0)],
		...(measured.cpuWaitPercent === null ? {} : { waiting: [share(measured.cpuWaitPercent)] }),
		memory: [
			...[`MemTotal: ${kb(ramTotalGb)} kB`, `MemAvailable: ${kb(ramGb)} kB`],
			...[`SwapTotal: ${kb(swapTotalGb)} kB`, `SwapFree: ${kb(swapTotalGb) - kb(swapUsedGb)} kB`],
		],
		cpu: ["cpu 0 0 0 0 0 0 0 0", `cpu ${1000 - idle} 0 0 ${idle} 0 0 0 0`],
		// One heavy command: what it was let have, and what of it it uses already.
		heavy: [["run", 1, 1, (promisedGb + usedGb) * 1024, 0, usedGb * 1024, 0, "obra", "-"].join("\t")],
	};
	const text = Object.entries(parts)
		.map(([name, lines]) => [`@${name}`, ...lines, ""].join("\n"))
		.join("");
	return text;
}

/**
 * Whether a Linux machine can say that it has `measured`: read by the balancer, it is that, to the tenth. One that says
 * what can't be (more RAM free than it has) can: what comes of it is the balancer's.
 */
export function sayable({ measure }, machine) {
	const { measured, usedGb = 0, identity = machine.id, host = HOST } = machine;
	const numbers = [...Object.values(measured), usedGb].filter((value) => typeof value === "number");
	if (numbers.some((value) => value < 0 || value > 1_000_000 || value !== Math.round(value * 10) / 10)) return false;
	if (measured.cpuPercent > 100 || measured.cpuWaitPercent > 100) return false;
	let read;
	try {
		read = measure.readMeasure(told(machine));
	} catch {
		return true;
	}
	const same = (one, other) =>
		JSON.stringify(Object.entries(one).sort()) === JSON.stringify(Object.entries(other).sort());
	return (
		same(read.measured, measured) &&
		read.heavy[0]?.usedGb === usedGb &&
		read.identity === (identity === null ? null : `${identity}|${host}`)
	);
}

/**
 * The world of one case: `root`, what the balancer's code is called with; `store`; `server`, what its `Placer` acts
 * with; and what the case changes: `machines`, `sessions`, `settings`.
 */
export async function world(source, clock) {
	const { v1, server: pi, sessions: kinds, environments, contract } = source;
	const store = await openStore(source);
	const home = mkdtempSync(join(tmpdir(), "casos-"));
	/** By id, as Pi lists them: what `queue.run` takes of each (`funciones.mjs`). */
	const machines = new Map();
	/** By id: `{ busy, machine, archived, gone, answered, run }`. */
	const sessions = new Map();
	const settings = { config: contract.NO_CONFIG, busy: {}, page: 100 };
	const still = (value) => ({ value, start: () => {}, stop: async () => {}, closed: new Promise(() => {}) });
	const watchable = (value) => ({ value, watch: async () => still(value) });

	const things = {
		pi: async () => PI,
		owner: async () => OWNER,
		answerOf: async ({ thing }) => (machines.has(thing) ? { kind: environments.Machine.name, implements: "" } : null),
		archivedOf: async ({ workspaces }) =>
			workspaces.flatMap((workspace) => {
				const one = sessions.get(workspace);
				return one === undefined || one.gone ? [] : [{ workspace, archived: one.archived === true }];
			}),
		factsOf: async ({ rows }) =>
			rows.flatMap((row) => {
				const one = sessions.get(row);
				if (one === undefined) return [];
				return [{ row, summary: one.run === undefined ? null : { answeredAt: one.answeredAt ?? 0, run: one.run } }];
			}),
	};
	/** The sessions at work, a page at a time as Pi lists them. */
	const busyList = () => {
		const rows = [...sessions].filter(([, { busy }]) => busy).map(([row]) => ({ row }));
		let shown = settings.page;
		const list = {
			get value() {
				return { rows: rows.slice(0, shown), moreAfter: shown < rows.length };
			},
			watch: async () => still(list.value),
		};
		const more = async () => {
			shown += settings.page;
		};
		return { list, more };
	};
	const answers = {
		[source.store.BalancerStore.name]: () => store.ref,
		[v1.SelectionList.name]: busyList,
		[v1.ThingsList.name]: ({ workspace }) => ({
			list: watchable({ rows: [{ kind: kinds.AgentKind.name, thing: workspace }] }),
		}),
		[kinds.AgentKind.contract.name]: ({ thing }) => {
			const machine = sessions.get(thing)?.machine ?? null;
			return { location: { value: machine === null ? null : { machine, folder: "/trabajo" } } };
		},
		[environments.Machines.name]: ({ workspace }) => ({
			machines: watchable({
				rows: [...machines]
					.filter(([, { below = false, seen = true }]) => (workspace === PI ? !below : seen))
					.map(([machine, { name, access = "use", agentsWork = true }]) => ({
						machine,
						name,
						access,
						agentsWork,
					})),
			}),
		}),
		[pi.Things.name]: () => things,
		[pi.OneThing.name]: () => ({ thing: watchable(contract.BalancerKind.name) }),
		[contract.BalancerKind.contract.name]: async () => ({
			granted: new Set(["read"]),
			config: { value: settings.config },
			file: { value: await store.fileNow() },
			spread: { value: false },
			busy: { value: settings.busy },
			worktrees: { value: false },
		}),
		// Of Pi's own, in no API: `placedLocation` asks it.
		"pi.environments.keeper": () => ({
			place: async ({ machine, path }) => {
				const { noFolder = null } = machines.get(machine);
				if (noFolder !== null) throw new Error(noFolder);
				return path;
			},
		}),
	};
	const context = v1.BACKGROUND_CONTEXT;
	const root = Object.assign(Object.create(context), {
		value: (key) => context.value(key),
		get: async (Type, params) => {
			const answer = answers[Type.name];
			if (answer === undefined) {
				clock.faults.push(`the cases have no ${Type.name}: lib/mundo.mjs has to answer it`);
				throw new Error(clock.faults[0]);
			}
			return answer(params);
		},
	});
	let running = 0;
	const server = {
		home,
		host: {
			root: async (work) => {
				running++;
				try {
					return await work(root);
				} finally {
					running--;
				}
			},
		},
		keep: {
			reach: async (id) => ({
				platform: "posix",
				home: "/",
				env: {
					exec: async (_command, { onOutput }) => {
						const machine = machines.get(id);
						if (machine.measured === null) return { ok: false, error: new Error(machine.problem) };
						onOutput(told(machine), context, { stream: "stdout" });
						return { ok: true, value: { exitCode: 0 } };
					},
				},
			}),
		},
	};
	return {
		...{ root, store: store.ref, fileNow: store.fileNow, server, machines, sessions, settings, clock },
		/** Until what goes on beside the queue is over. */
		settled: async () => {
			for (let quiet = 0; quiet < 20; quiet = running === 0 ? quiet + 1 : 0) await turn();
		},
		/** rstack's file as it is on disk from now on; `null`: none. */
		write: async (text) => {
			const path = source.dispatch.dispatchPath(home, {}).path;
			if (text === null) return rmSync(path, { force: true });
			await mkdir(join(path, ".."), { recursive: true });
			writeFileSync(path, text);
		},
		close: async () => {
			rmSync(home, { recursive: true, force: true });
			await store.close();
		},
	};
}
