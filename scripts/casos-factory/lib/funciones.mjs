// The functions the cases are of, by name: each takes the JSON of a case and answers JSON, by calling the plugins' own
// code. None decides anything here: they only turn what JSON has no form for (a Map, `undefined`, a class) into it.

import { ASKER, sayable, withClock, world } from "./mundo.mjs";

/** The functions over the code `source` has (`fuente.mjs`): `{ [fn]: (input) => output }`. */
export function functions(source) {
	const { v1, contract, choose: choice, limits, dispatch, placer, publish } = source;
	const { arr, bool, checkValue, int, lit, map, num, nul, obj, oneOf, opt, str, union } = v1;
	const maybe = (schema) => union([schema, nul()]);
	const none = (value) => value ?? null;
	const own = (all, key) => (Object.hasOwn(all, key) ? all[key] : undefined);

	const { Busy, Config, FileView, MachineRule, Measured, Most, Role } = contract;
	const Wanted = obj(contract.WANTED_NOW);
	const Barred = oneOf("captain", "absent", "invalid");
	const Candidate = obj({
		...{ ids: arr(str(), { min: 1 }), name: str(), rule: MachineRule, busy: arr(Busy), barred: maybe(Barred) },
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
				source.governed.governed(config, file, rows, (machine) => own(ramTotalGb, machine)),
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
				let view;
				try {
					view = dispatch.viewOf(text);
				} catch (error) {
					return { ok: false, problems: problemsOf(error.message) };
				}
				return viewShown(view);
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
			said: async (repo, sha) => own(own(said, repo) ?? {}, sha),
			say: async (repo, sha, conclusion, words) => {
				puts.push({ repo, sha, conclusion, ...words });
				said[repo][sha] = [...(own(said[repo], sha) ?? []), conclusion];
			},
			queue: async () => queue,
		};
	};
	const Said = map(map(arr(Conclusion)));

	const Row = obj({ id: str(), urgent: bool(), rank: num(), at: int() });
	const { MachineId } = source.environments;
	const Session = {
		...{ busy: bool(), machine: maybe(MachineId), archived: opt(bool()), gone: opt(bool()) },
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
		"queue.store": [obj({ steps: arr(StoreStep(v1, MachineId)) }), storeSteps],
		"queue.run": [RunInput(), runSteps, runWrong],
		"holds.count": [
			obj({
				...{ now: int(), page: opt(int({ min: 1 })), leads: arr(str()), sessions: map(obj(Session)) },
				// `session`, `""`: none was made yet. `held: false`: its place was given back, what it needs is still kept.
				places: arr(
					obj({
						...{ id: str(), machine: MachineId, at: int(), session: str() },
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
			({ sessions, places }) =>
				first([
					...Object.entries(sessions).map(([session, one]) => sessionWrong(one, `/sessions/${pointer(session)}`)),
					...places.map(({ id, session, held }, at) => {
						if (places.findIndex((each) => each.id === id) !== at) return `/places/${at}/id`;
						// One that Pi says nothing of, or that needs memory for no session: no Pi has it.
						if (session !== "" && !Object.hasOwn(sessions, session)) return `/places/${at}/session`;
						return held === false && session === "" ? `/places/${at}/held` : undefined;
					}),
				]),
		],
	};

	function RunInput() {
		/**
		 * `identity` and `host`: who it says it is, its id where it isn't given, `null` for none, and its system's name.
		 * `problem`: why it doesn't answer, where `measured` is `null`. `usedGb`: what its heavy command uses already.
		 */
		const Id = str({ min: 1, max: 200, pattern: WORD });
		const says = {
			...{ measured: maybe(Measured), problem: opt(str()), usedGb: opt(num()) },
			...{ identity: opt(maybe(str({ pattern: WORD }))), host: opt(str({ pattern: WORD })) },
		};
		const Machine = obj({
			...{ id: Id, name: str(), ...says, access: opt(source.environments.MachineAccess), agentsWork: opt(bool()) },
			/** Of a place below Pi, which Pi hasn't; and whether who asks sees it. */
			...{ below: opt(bool()), seen: opt(bool()) },
			/** How Pi says that a folder isn't there; left out, or `null`: it has them all. */
			noFolder: opt(maybe(str())),
		});
		const at = int();
		const Ticket = str({ min: 1, max: 200, pattern: "^[^#]+$" });
		return obj({
			// The machines as Pi lists them: what goes by an order goes by this one.
			...{ start: int(), config: Config, busy: map(Busy), file: maybe(str()), machines: arr(Machine) },
			steps: arr(
				union([
					// What isn't said again stays.
					obj({ at, do: lit("say"), machine: Id, says: obj({ ...says, measured: opt(says.measured) }) }),
					obj({ at, do: lit("gone"), machine: Id }),
					obj({ at, do: lit("folders"), machine: Id, noFolder: maybe(str()) }),
					obj({
						...{ at, do: lit("ask"), id: Ticket, urgent: opt(bool()), waits: opt(bool()), wanted: Wanted },
						...{ machine: contract.OPEN.machine, folder: contract.OPEN.folder },
						/**
						 * What its asker does with its machine: opens it, never comes, fails to make the session, finds no folder
						 * by then, on any machine; `away`: its plugin isn't there.
						 */
						comes: opt(oneOf("opens", "never", "fails", "noFolder", "away")),
						/** How it is said that it fails, or that there is no folder: only for those two. */
						failure: opt(str()),
						/** `false`: its asker can't be told its end. */
						hears: opt(bool()),
						/** Whether the session made has work at once. */
						works: opt(bool()),
					}),
					obj({ at, do: lit("look") }),
					obj({ at, do: lit("session"), session: str({ min: 1 }), is: obj(Session) }),
					obj({ at, do: lit("cancel"), id: Ticket }),
					obj({ at, do: lit("file"), text: maybe(str()) }),
				]),
			),
		});
	}

	/** What no Pi could be told, or do: found before anything runs, so that no answer is of the world made for it. */
	function runWrong({ machines, steps }) {
		const now = new Map();
		const machineWrong = (one, path) => {
			if (one.measured === null) return one.problem === undefined ? `${path}/problem` : undefined;
			return sayable(source, one) ? undefined : `${path}/measured`;
		};
		for (const [at, one] of machines.entries()) {
			if (now.has(one.id)) return `/machines/${at}/id`;
			const wrong = machineWrong(one, `/machines/${at}`);
			if (wrong !== undefined) return wrong;
			now.set(one.id, one);
		}
		for (const [at, step] of steps.entries()) {
			const path = `/steps/${at}`;
			let wrong;
			if (["say", "gone", "folders"].includes(step.do)) {
				if (!now.has(step.machine)) return `${path}/machine`;
				if (step.do === "gone") now.delete(step.machine);
				if (step.do === "say") {
					now.set(step.machine, { ...now.get(step.machine), ...step.says });
					wrong = machineWrong(now.get(step.machine), `${path}/says`);
				}
			} else if (step.do === "session") wrong = sessionWrong(step.is, `${path}/is`);
			else if (step.do === "ask" && ["fails", "noFolder"].includes(step.comes) !== (step.failure !== undefined))
				wrong = `${path}/failure`;
			if (wrong !== undefined) return wrong;
		}
		return undefined;
	}

	/** The queue, the choice and the places together, step by step: what each step answered and what was left. */
	function runSteps({ start, config, busy, file, machines, steps }) {
		return inWorld({ start }, async (at) => {
			Object.assign(at.settings, { config, busy });
			await at.write(file);
			for (const one of machines) at.machines.set(one.id, { ...one });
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
			const make = (id) => async (location) => {
				const { comes, failure, works } = asked.get(id);
				if (comes === "fails") throw new Error(failure);
				const { machine } = location.kind === "folder" ? location.location : location;
				// A second one of the same ticket is another session.
				let name = `s-${id}`;
				for (let number = 2; at.sessions.has(name); number++) name = `s-${id}#${number}`;
				at.sessions.set(name, { busy: works, machine, run: "idle" });
				note("opened", { session: name, machine });
				return name;
			};
			const origin = "acme.origen";
			const waiter = {
				origin,
				granted: async (id, root) => {
					const { comes, failure, wanted } = asked.get(id);
					note("granted", id);
					await looked;
					if (comes === "never") return;
					if (comes === "noFolder") for (const one of at.machines.values()) one.noFolder = failure;
					await place.place(ASKER, wanted, make(id), root, { ...ticket(id), origin });
				},
				ended: async (id, how, why) => {
					note("ended", { id, how, why });
					// What it says of it goes nowhere but to the console.
					if (!asked.get(id).hears) throw new Error("not heard");
				},
				moved: async (id, { place, why }) => note("moved", { id, place, why }),
			};
			const ticket = (id) => ({ id, name: id, by: "quien pide", urgent: asked.get(id).urgent });
			const queue = new source.queue.Queue(place, () => [waiter]);
			const acts = {
				say: async ({ machine, says }) => void Object.assign(at.machines.get(machine), says),
				gone: async ({ machine }) => void at.machines.delete(machine),
				folders: async ({ machine, noFolder }) => void Object.assign(at.machines.get(machine), { noFolder }),
				session: async ({ session, is }) => void at.sessions.set(session, is),
				file: async ({ text }) => void (await at.write(text)),
				cancel: ({ id }) => at.store.cancel({ id }),
				look: async () => {
					const look = queue.pass(at.root);
					looked = look.catch(() => {});
					await look;
				},
				ask: async ({ id, waits = true, wanted, machine, folder, ...more }) => {
					const waiting = (await at.store.waiting({})).some((row) => row.id === id);
					// Asked again while it waits, it is the one that was asked for first.
					if (!waiting)
						asked.set(id, {
							...{ comes: "opens", hears: true, works: true, ...more },
							wanted: { ...wanted, ...(machine && { machine }), ...(folder && { folder }) },
						});
					const by = { ...ticket(id), origin: asked.get(id).comes === "away" ? "acme.otro" : origin };
					const {
						session: _session,
						folder: _folder,
						...said
					} = await place.place(ASKER, asked.get(id).wanted, make(id), at.root, waits ? by : undefined);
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
					// A bug is no answer: only what the plugins say in words is.
					if (BUGS.some((Bug) => error instanceof Bug)) throw error;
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
		Object.entries({ ...pure, ...slow }).map(([fn, [schema, run, wrong = () => undefined]]) => [
			fn,
			// What isn't an input is refused before anything runs, first as Pi refuses it, by the plugins' own schemas:
			// where the first thing wrong is. How that is said is the schema library's.
			async (input) => {
				const refused = checkValue(schema, input);
				const at = refused === undefined ? wrong(input) : refused.slice(0, refused.indexOf(": "));
				return at === undefined ? run(input) : { invalid: at };
			},
		]),
	);
}

/** What is told by a machine in a line of its own: no spaces, nor what separates its parts. */
const WORD = "^[\\w-]+$";
const BUGS = [TypeError, RangeError, ReferenceError, SyntaxError];
const first = (all) => all.find((each) => each !== undefined);
const pointer = (key) => key.replaceAll("~", "~0").replaceAll("/", "~1");
/** A session Pi couldn't tell of: gone and at work, or that answered with nothing known of it. */
const sessionWrong = ({ busy, gone, run, answeredAt }, path) => {
	if (gone && busy) return `${path}/gone`;
	return answeredAt !== undefined && run === undefined ? `${path}/answeredAt` : undefined;
};

/** Without what is only of this Node: how its parser words it. */
const problemsOf = (message) =>
	message
		.split("\n")
		.map((line) => line.replace(/^ {2}- /, "").replace(/^not JSON: .*$/, "not JSON"))
		.sort();
const by = (key, all) => [...all].sort((a, b) => (a[key] < b[key] ? -1 : 1));
const viewShown = (view) => ({ ...view, machines: by("name", view.machines), repos: by("repo", view.repos) });
/** The file as the balancer has it, its problems as `dispatch.parse` gives them. */
const fileShown = (file) =>
	file === null
		? null
		: {
				...file,
				problem: file.problem === null ? null : problemsOf(file.problem),
				dispatch: file.dispatch === null ? null : viewShown(file.dispatch),
			};

function StoreStep({ arr, bool, int, lit, num, obj, oneOf, str, union }, MachineId) {
	const [at, id] = [int(), str()];
	return union([
		obj({ at, do: lit("enqueue"), id, urgent: bool(), why: str(), fits: arr(MachineId) }),
		obj({ at, do: lit("seen"), id, why: str(), fits: arr(MachineId) }),
		obj({ at, do: lit("give"), id, machine: MachineId, reason: str(), ramGb: num() }),
		obj({ at, do: lit("takeBack"), id, why: str(), counts: bool(), last: bool() }),
		obj({ at, do: lit("cancel"), id }),
		obj({ at, do: lit("unqueue"), id, held: bool() }),
		obj({ at, do: lit("move"), id, to: oneOf("first", "up", "down") }),
		obj({ at, do: lit("hold"), id, machine: MachineId, ramGb: num() }),
		obj({ at, do: lit("made"), id, session: str() }),
		obj({ at, do: lit("drop"), ids: arr(str()) }),
	]);
}
