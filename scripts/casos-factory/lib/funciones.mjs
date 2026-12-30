// The functions the cases are of, by name: each takes the JSON of a case and answers JSON, by calling the plugins' own
// code. None decides anything here: they only turn what JSON has no form for (a Map, `undefined`, a class) into it.

import { withClock, world } from "./mundo.mjs";

/** The functions over the code `source` has (`fuente.mjs`): `{ [fn]: (input) => output }`. */
export function functions(source) {
	const { v1, contract, choose: choice, limits, dispatch, placer, publish } = source;
	const { arr, bool, checkValue, int, lit, map, num, nul, obj, oneOf, opt, str, union } = v1;
	const maybe = (schema) => union([schema, nul()]);
	const none = (value) => value ?? null;

	const { Busy, Config, FileView, MachineRule, Measured, Most, Role } = contract;
	const Wanted = obj(contract.WANTED_NOW);
	const Barred = oneOf("captain", "absent", "invalid");
	const Candidate = obj({
		...{ ids: arr(str()), name: str(), rule: MachineRule, busy: arr(Busy), barred: maybe(Barred) },
		...{ changed: bool(), access: bool(), measured: maybe(Measured), problem: maybe(str()) },
		...{ sessions: int(), fresh: int(), promised: num() },
		...{ most: opt(Most), held: opt(str()), lacks: opt(str()), ramTotalGb: opt(num()) },
	});
	const id = ({ ids }) => ids[0];

	const pure = {
		"choose.choose": [
			obj({ config: Config, machines: arr(Candidate), wanted: Wanted, worker: arr(str()) }),
			({ config, machines, wanted, worker }) => {
				const all = choice.choose(config, machines, wanted, worker);
				return {
					ranked: all.ranked.map(id),
					discarded: all.discarded,
					later: all.later.map(id),
					reason: choice.reason(all),
				};
			},
		],
		"choose.anyway": [
			obj({ config: Config, machines: arr(Candidate) }),
			({ config, machines }) => none(choice.anyway(config, machines)?.ids[0]),
		],
		"choose.fullness": [obj({ machine: Candidate }), ({ machine }) => choice.fullness(machine)],
		"choose.takesPlace": [obj({ role: opt(Role) }), ({ role }) => choice.takesPlace(role)],

		"limits.constants": [
			obj({}),
			() => ({
				cpuWaitPercent: limits.CPU_WAIT_PERCENT,
				loadPerCore: limits.LOAD_PER_CORE,
				minFree: limits.MIN_FREE,
				most: limits.MOST,
				newMachine: contract.NEW_MACHINE,
				queue: limits.QUEUE,
			}),
		],
		"limits.limitOf": [obj({ maxSessions: union([int(), lit("auto"), nul()]) }), (rule) => limits.limitOf(rule)],
		"limits.usualMinRam": [obj({ ramTotalGb: opt(num()) }), ({ ramTotalGb }) => limits.usualMinRam(ramTotalGb)],
		"limits.newMachine": [obj({ ramTotalGb: opt(num()) }), ({ ramTotalGb }) => limits.newMachine(ramTotalGb)],
		"limits.cpuStrain": [
			obj({ measured: Measured, most: opt(Most) }),
			({ measured, most }) => limits.cpuStrain(measured, most),
		],
		"limits.swapping": [
			obj({ measured: Measured, most: opt(Most) }),
			({ measured, most }) => limits.swapping(measured, most),
		],
		"limits.braked": [
			obj({ measured: Measured, most: opt(Most) }),
			({ measured, most }) => limits.braked(measured, most),
		],
		"limits.fromV1": [obj({ config: contract.ConfigV1 }), ({ config }) => limits.fromV1(config)],
		"limits.configToV1": [obj({ config: Config }), ({ config }) => limits.configToV1(config)],

		"governed.governed": [
			obj({
				...{ config: Config, file: maybe(FileView), rows: arr(obj({ machine: str(), name: str() })) },
				ramTotalGb: map(num()),
			}),
			({ config, file, rows, ramTotalGb }) =>
				source.governed.governed(config, file, rows, (machine) => ramTotalGb[machine]),
		],

		"dispatch.parse": [
			obj({ text: str() }),
			({ text }) => {
				let read;
				try {
					read = dispatch.parseDispatch(text);
				} catch (error) {
					return { ok: false, problems: problemsOf(error.message) };
				}
				return {
					ok: true,
					...read,
					// Both come in the order of the file's keys, which another language's object may not keep.
					machines: by("name", read.machines),
					repos: by(
						"repo",
						[...read.repos].map(([repo, most]) => ({ repo, machines: Object.fromEntries(most) })),
					),
				};
			},
		],
		"dispatch.view": [
			obj({ text: str() }),
			({ text }) => {
				const view = dispatch.viewOf(text);
				return { ...view, machines: by("name", view.machines), repos: by("repo", view.repos) };
			},
		],
		"dispatch.path": [obj({ home: str(), env: map(str()) }), ({ home, env }) => dispatch.dispatchPath(home, env)],

		"verdict.verdictOf": [obj({ text: str() }), ({ text }) => none(source.verdict.verdictOf(text))],
		"verdict.pullOf": [obj({ typed: str() }), ({ typed }) => none(source.verdict.pullOf(typed))],

		"queue.words": [obj({ discarded: arr(contract.Discarded) }), ({ discarded }) => placer.whyOf(discarded)],
		"queue.keep": [
			obj({ takes: arr(obj({ at: int(), ids: arr(str()) })) }),
			({ takes }) => {
				const keeping = new source.queue.Keeping();
				return takes.map(({ at, ids }) => keeping.take(ids, at));
			},
		],
		"queue.changed": [
			obj({ config: Config, changed: arr(str()) }),
			({ config, changed }) => placer.withChanges(config, changed),
		],
	};

	const Conclusion = oneOf("success", "failure", "neutral");
	/** GitHub as `github-app.ts` shows it, with what each commit was told; one left out isn't there. */
	const app = (said, queue = []) => {
		const puts = [];
		return {
			puts,
			said: async (repo, sha) => said[repo]?.[sha],
			say: async (repo, sha, conclusion, words) => {
				puts.push({ repo, sha, conclusion, ...words });
				said[repo][sha] = [...(said[repo][sha] ?? []), conclusion];
			},
			queue: async () => queue,
		};
	};
	const Said = map(map(arr(Conclusion)));

	const Row = obj({ id: str(), urgent: bool(), rank: num(), at: int() });
	const Session = {
		...{ busy: bool(), machine: maybe(str()), archived: opt(bool()), gone: opt(bool()) },
		...{ run: opt(oneOf("idle", "running", "failed", "stopped")), answeredAt: opt(int()) },
	};

	/** Those that run with a clock, and what must be waited for. */
	const slow = {
		"publish.publish": [
			obj({ repos: arr(str()), said: Said, passed: bool(), sha: str(), run: str(), report: str() }),
			async ({ repos, said, passed, sha, run, report }) => {
				const github = app(structuredClone(said));
				return { done: await publish.publish(github, repos, { passed, sha }, run, report), puts: github.puts };
			},
		],
		"publish.followQueue": [
			obj({ repo: str(), said: Said, queue: arr(obj({ commit: str(), head: str() })) }),
			async ({ repo, said, queue }) => {
				const github = app(structuredClone(said), queue);
				return { count: await publish.followQueue(github, repo), puts: github.puts };
			},
		],

		"queue.order": [
			obj({ now: int(), rows: arr(Row) }),
			({ now, rows }) =>
				withClock((clock) => {
					clock.now = now;
					return source.store.inOrder(rows).map((row) => ({ id: row.id, urgent: source.store.isUrgent(row) }));
				}),
		],
		"dispatch.file": [
			obj({ reads: arr(obj({ text: maybe(str()), named: opt(bool()) })) }),
			({ reads }) =>
				inWorld({}, async (at) => {
					const states = [];
					for (const { text, named = false } of reads) {
						await at.write(text);
						const { path } = dispatch.dispatchPath(at.server.home, {});
						const read = await dispatch.readDispatch(path);
						await at.store.noteFile({ path: "/dispatch.json", named, read });
						states.push(fileShown(await at.fileNow()));
					}
					return states;
				}),
		],
		"queue.store": [obj({ steps: arr(StoreStep(v1)) }), storeSteps],
		"queue.run": [RunInput(), runSteps],
		"holds.count": [
			obj({
				...{ now: int(), page: opt(int({ min: 1 })), leads: arr(str()), sessions: map(obj(Session)) },
				// `session`, `""`: none was made yet. `held: false`: its place was given back, what it needs is still kept.
				places: arr(
					obj({
						...{ id: str(), machine: str(), at: int(), session: str() },
						...{ ramGb: opt(num()), held: opt(bool()) },
					}),
				),
			}),
			({ now, page, leads, sessions, places }) =>
				inWorld({}, async (at) => {
					for (const { id, machine, at: since, session, ramGb = 0, held = true } of places) {
						at.clock.now = since;
						await at.store.hold({ id, machine, ramGb });
						if (session !== "") await at.store.made({ id, session });
						if (!held) await at.store.drop({ ids: [id] });
					}
					for (const session of leads) await at.store.lead({ session });
					for (const [session, one] of Object.entries(sessions)) at.sessions.set(session, one);
					if (page !== undefined) at.settings.page = page;
					at.clock.now = now;
					const before = await at.store.all({});
					const taken = await source.taken.takenNow(at.root);
					const after = await at.store.all({});
					const dropped = (name) => {
						const left = new Set(after[name].map(({ id }) => id));
						return before[name].flatMap(({ id }) => (left.has(id) ? [] : [id])).sort();
					};
					return {
						taken: Object.fromEntries(taken),
						dropped: { holds: dropped("holds"), needs: dropped("needs") },
					};
				}),
		],
	};

	function RunInput() {
		/** `identity`: who it says it is, its id where it isn't given; `usedGb`: what its heavy command uses already. */
		const says = { measured: maybe(Measured), problem: opt(str()), identity: opt(maybe(str())), usedGb: opt(num()) };
		const Machine = obj({
			...{ name: str(), ...says },
			...{ access: opt(oneOf("use", "look")), agentsWork: opt(bool()), folders: opt(bool()) },
		});
		const at = int();
		return obj({
			...{ start: int(), config: Config, busy: map(Busy), file: maybe(str()), machines: map(Machine) },
			steps: arr(
				union([
					obj({ at, do: lit("say"), machine: str(), says: obj(says) }),
					obj({ at, do: lit("gone"), machine: str() }),
					obj({ at, do: lit("folders"), machine: str(), has: bool() }),
					obj({
						...{ at, do: lit("ask"), id: str(), urgent: opt(bool()), waits: opt(bool()), wanted: Wanted },
						...{ machine: opt(str()), folder: opt(str()) },
						/**
						 * What its asker does with its machine: opens it, never comes, fails to make the session, finds no folder
						 * by then; `away`: its plugin isn't there.
						 */
						comes: opt(oneOf("opens", "never", "fails", "noFolder", "away")),
						/** `false`: its asker can't be told its end. */
						hears: opt(bool()),
						/** Whether the session made has work at once. */
						works: opt(bool()),
					}),
					obj({ at, do: lit("look") }),
					obj({ at, do: lit("session"), session: str(), is: obj(Session) }),
					obj({ at, do: lit("cancel"), id: str() }),
					obj({ at, do: lit("file"), text: maybe(str()) }),
				]),
			),
		});
	}

	/** The queue, the choice and the places together, step by step: what each step answered and what was left. */
	function runSteps({ start, config, busy, file, machines, steps }) {
		return inWorld({ start }, async (at) => {
			Object.assign(at.settings, { config, busy });
			await at.write(file);
			for (const [machine, one] of Object.entries(machines))
				at.machines.set(machine, { access: "use", agentsWork: true, ...one });
			const asked = new Map();
			/** What was told and made in a step, each kind in its order: between two kinds there is none, they run beside. */
			let events = {};
			const note = (kind, what) => {
				events[kind] = [...(events[kind] ?? []), what];
			};
			/** Over once the look is: what it opens beside itself never gets ahead of what it is still telling. */
			let looked = Promise.resolve();
			const place = new placer.Placer(
				() => at.server,
				(row) => asked.get(row.id)?.comes !== "away",
			);
			const asker = { principal: { kind: "person", person: "duenio", name: "" }, workspace: "pi" };
			const make = (name, works) => async (location) => {
				if (asked.get(name.slice(2)).comes === "fails") throw new Error("it broke");
				const { machine } = location.kind === "folder" ? location.location : location;
				at.sessions.set(name, { busy: works, machine, run: "idle" });
				note("opened", { session: name, machine });
				return name;
			};
			const waiter = (origin) => ({
				origin,
				granted: async (id, root) => {
					const { comes, works, wanted } = asked.get(id);
					note("granted", id);
					await looked;
					if (comes === "never") return;
					if (comes === "noFolder") for (const one of at.machines.values()) one.folders = false;
					await place.place(asker, wanted, make(`s-${id}`, works), root, { ...ticket(id), origin });
				},
				ended: async (id, how, why) => {
					note("ended", { id, how, why });
					if (!asked.get(id).hears) throw new Error("nobody hears");
				},
				moved: async (id, { place, why }) => note("moved", { id, place, why }),
			});
			const ticket = (id) => ({ id, name: id, by: "quien pide", urgent: asked.get(id)?.urgent });
			const queue = new source.queue.Queue(place, () => [waiter("acme.origen")]);
			const acts = {
				say: async ({ machine, says }) => void Object.assign(at.machines.get(machine), says),
				gone: async ({ machine }) => void at.machines.delete(machine),
				folders: async ({ machine, has }) => void Object.assign(at.machines.get(machine), { folders: has }),
				session: async ({ session, is }) => void at.sessions.set(session, is),
				file: async ({ text }) => void (await at.write(text)),
				cancel: ({ id }) => at.store.cancel({ id }),
				look: async () => {
					const look = queue.pass(at.root);
					looked = look.catch(() => {});
					await look;
				},
				ask: async ({
					id,
					waits = true,
					comes = "opens",
					hears = true,
					works = true,
					urgent,
					wanted,
					machine,
					folder,
				}) => {
					const all = { ...wanted, ...(machine && { machine }), ...(folder && { folder }) };
					asked.set(id, { comes, hears, works, urgent, wanted: all });
					const origin = comes === "away" ? "acme.otro" : "acme.origen";
					const by = waits ? { ...ticket(id), origin } : undefined;
					const {
						session: _session,
						folder: _folder,
						...said
					} = await place.place(...[asker, all, make(`s-${id}`, works), at.root, by]);
					return said;
				},
			};
			const shown = [];
			for (const { at: now, do: what, ...args } of steps) {
				at.clock.now = now;
				events = {};
				let result;
				try {
					result = (await acts[what](args)) ?? null;
				} catch (error) {
					result = { error: error.message };
				}
				await at.settled();
				shown.push({ result, events, ...(await stateOf(at)) });
			}
			return shown;
		});
	}

	/** The queue's own acts on its rows, one by one: what each answered and the rows after it, the next first. */
	function storeSteps({ steps }) {
		return inWorld({}, async (at) => {
			const shown = [];
			for (const { at: now, do: name, ...args } of steps) {
				at.clock.now = now;
				const row = { origin: "acme.origen", name: args.id, by: "quien pide", asker: "{}", asked: "{}", extra: "" };
				const result = await at.store[name](name === "enqueue" ? { row: { ...row, ...args } } : args);
				shown.push({ result: result ?? null, ...(await stateOf(at)) });
			}
			return shown;
		});
	}

	async function stateOf(at) {
		const rows = await at.store.waiting({});
		const { holds, needs } = await at.store.all({});
		const known = new Set(rows.map(({ id }) => id));
		// A place kept with no ticket has an id made at random: it is told by its machine and session.
		const place = ({ id, ...rest }) => (known.has(id) ? { id, ...rest } : rest);
		const sorted = (all) => all.map(place).sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1));
		return {
			queue: rows.map(({ id, urgent, rank, at, why, fits, machine, given, reason, tries }) => ({
				...{ id, urgent, rank, at, why, fits, machine, given, reason, tries },
			})),
			holds: sorted(holds),
			needs: sorted(needs),
		};
	}

	function inWorld({ start = 0 }, work) {
		return withClock(async (clock) => {
			clock.now = start;
			const at = await world(source, clock);
			try {
				return await work(at);
			} finally {
				await at.close();
			}
		});
	}

	return Object.fromEntries(
		Object.entries({ ...pure, ...slow }).map(([fn, [schema, run]]) => [
			fn,
			// What isn't an input is refused as Pi refuses it, by the plugins' own schemas: where the first thing wrong is.
			// How that is said is the schema library's.
			async (input) => {
				const wrong = checkValue(schema, input);
				return wrong === undefined ? run(input) : { invalid: wrong.slice(0, wrong.indexOf(": ")) };
			},
		]),
	);
}

/** Without what is only of this Node: how its parser words it. */
const problemsOf = (message) =>
	message
		.split("\n")
		.map((line) => line.replace(/^ {2}- /, "").replace(/^not JSON: .*$/, "not JSON"))
		.sort();
const by = (key, all) => [...all].sort((a, b) => (a[key] < b[key] ? -1 : 1));
/** The file as the balancer has it, its problems as `dispatch.parse` gives them. */
const fileShown = (file) =>
	file === null ? null : { ...file, problem: file.problem === null ? null : problemsOf(file.problem) };

function StoreStep({ arr, bool, int, lit, num, obj, oneOf, str, union }) {
	const [at, id] = [int(), str()];
	return union([
		obj({ at, do: lit("enqueue"), id, urgent: bool(), why: str(), fits: arr(str()) }),
		obj({ at, do: lit("seen"), id, why: str(), fits: arr(str()) }),
		obj({ at, do: lit("give"), id, machine: str(), reason: str(), ramGb: num() }),
		obj({ at, do: lit("takeBack"), id, why: str(), counts: bool(), last: bool() }),
		obj({ at, do: lit("cancel"), id }),
		obj({ at, do: lit("unqueue"), id, held: bool() }),
		obj({ at, do: lit("move"), id, to: oneOf("first", "up", "down") }),
		obj({ at, do: lit("hold"), id, machine: str(), ramGb: num() }),
		obj({ at, do: lit("made"), id, session: str() }),
		obj({ at, do: lit("drop"), ids: arr(str()) }),
	]);
}
