import { CONFIG, edges, HOUR, MEASURED, MINUTE, RULE, SECOND, TIENDA } from "./base.mjs";

// --- The order

const row = (id, at, rank, urgent = false) => ({ id, at, rank, urgent });
const order = (id, now, rows) => ({ id: `queue.order.${id}`, fn: "queue.order", input: { now, rows } });
const ordered = [
	...edges(
		"queue.order.urgent-by-waiting",
		"queue.order",
		"urgent-2h",
		[2 * HOUR - 1, 2 * HOUR, 2 * HOUR + 1],
		(now) => ({
			...{ now, rows: [row("nueva", HOUR, 1), row("vieja", 0, 2)] },
		}),
	),
	order("as-they-came", 0, [row("c", 0, 3), row("a", 0, 1), row("b", 0, 2)]),
	order("urgent-first", 0, [row("a", 0, 1), row("b", 0, 2, true), row("c", 0, 3), row("d", 0, 4, true)]),
	order("asked-and-late-are-alike", 3 * HOUR, [row("pedida", 3 * HOUR, 2, true), row("tarde", 0, 1)]),
	order("even-as-given", 0, [row("b", 0, 1), row("a", 0, 1)]),
	order("clock-behind", 0, [row("futura", 9 * HOUR, 1)]),
	order("none", 0, []),
];

// --- A machine kept for those that waited long

const keep = (id, takes) => ({ id: `queue.keep.${id}`, fn: "queue.keep", input: { takes } });
const take = (at, ...ids) => ({ at, ids: ids.length === 0 ? ["maquina-a"] : ids });
const kept = [
	...edges(
		"queue.keep.ten-minutes",
		"queue.keep",
		"kept-10min",
		[10 * MINUTE - 1, 10 * MINUTE, 10 * MINUTE + 1],
		(at) => ({
			takes: [take(0), take(at)],
		}),
	),
	...edges("queue.keep.again", "queue.keep", "kept-again-60min", [HOUR - 1, HOUR, HOUR + 1], (at) => ({
		takes: [take(0), take(at)],
	})),
	keep(
		"an-hour-and-a-half",
		[30, 35, 39, 40, 50, 89, 90, 99, 100].map((minute) => take(minute * MINUTE)),
	),
	keep("each-by-itself", [take(0), take(20 * MINUTE), take(20 * MINUTE, "maquina-b"), take(25 * MINUTE, "maquina-b")]),
	keep("by-any-of-its-ids", [take(0, "id-1", "id-2"), take(20 * MINUTE, "id-2"), take(20 * MINUTE, "id-3", "id-1")]),
	keep("clock-back", [take(HOUR), take(55 * MINUTE), take(45 * MINUTE), take(0)]),
];

// --- What is done with the rows

const enqueue = (at, id, more = {}) => ({
	at,
	do: "enqueue",
	id,
	urgent: false,
	why: "sin lugar",
	fits: ["maquina-a"],
	...more,
});
const give = (at, id, more = {}) => ({
	at,
	do: "give",
	id,
	machine: "maquina-a",
	reason: "la única",
	ramGb: 0,
	...more,
});
const back = (at, id, more = {}) => ({ at, do: "takeBack", id, why: "no abrió", counts: true, last: false, ...more });
const three = [enqueue(1, "a"), enqueue(2, "b"), enqueue(3, "c")];
const stored = Object.entries({
	"enqueue-twice-is-once": [enqueue(1, "a"), enqueue(5, "a", { urgent: true, why: "otra cosa" })],
	"enqueue-goes-last": [...three, { at: 4, do: "cancel", id: "a" }, enqueue(5, "a")],
	"seen-changes-why": [enqueue(1, "a"), { at: 2, do: "seen", id: "a", why: "llena", fits: [] }],
	"seen-of-none": [{ at: 2, do: "seen", id: "a", why: "llena", fits: [] }],
	"give-keeps-its-place": [enqueue(1, "a"), give(2, "a")],
	"give-keeps-what-it-needs": [enqueue(1, "a"), give(2, "a", { ramGb: 5.5 })],
	"give-twice-is-no": [enqueue(1, "a"), give(2, "a"), give(3, "a", { machine: "maquina-b" })],
	"give-of-none-is-no": [give(2, "a")],
	"take-back-counts": [enqueue(1, "a"), give(2, "a", { ramGb: 5 }), back(3, "a")],
	"take-back-no-try": [enqueue(1, "a"), give(2, "a"), back(3, "a", { counts: false })],
	"take-back-goes-last": [...three, give(4, "a"), back(5, "a", { last: true })],
	"take-back-stays-where-it-was": [...three, give(4, "a"), back(5, "a")],
	"take-back-of-one-that-waits": [enqueue(1, "a"), back(2, "a")],
	"cancel-one-that-waits": [enqueue(1, "a"), { at: 2, do: "cancel", id: "a" }],
	"cancel-too-late": [enqueue(1, "a"), give(2, "a"), { at: 3, do: "cancel", id: "a" }],
	"cancel-none": [{ at: 3, do: "cancel", id: "a" }],
	"unqueue-made": [enqueue(1, "a"), give(2, "a", { ramGb: 3 }), { at: 3, do: "unqueue", id: "a", held: true }],
	"unqueue-given-back": [enqueue(1, "a"), give(2, "a", { ramGb: 3 }), { at: 3, do: "unqueue", id: "a", held: false }],
	"unqueue-one-that-waits": [enqueue(1, "a"), { at: 3, do: "unqueue", id: "a", held: false }],
	"move-first": [...three, { at: 4, do: "move", id: "c", to: "first" }],
	"move-up": [...three, { at: 4, do: "move", id: "c", to: "up" }],
	"move-down": [...three, { at: 4, do: "move", id: "a", to: "down" }],
	"move-up-the-first": [...three, { at: 4, do: "move", id: "a", to: "up" }],
	"move-down-the-last": [...three, { at: 4, do: "move", id: "c", to: "down" }],
	"move-none": [...three, { at: 4, do: "move", id: "z", to: "first" }],
	// Those above an urgent one are urgent too, and one moved below every urgent one no more.
	"move-above-an-urgent-one": [
		...three,
		enqueue(4, "u", { urgent: true }),
		{ at: 5, do: "move", id: "c", to: "first" },
	],
	"move-an-urgent-one-down": [...three, enqueue(4, "u", { urgent: true }), { at: 5, do: "move", id: "u", to: "down" }],
	"move-between-late-ones": [...three, { at: 3 * HOUR, do: "move", id: "c", to: "up" }],
	"hold-and-made": [
		{ at: 1, do: "hold", id: "x", machine: "maquina-a", ramGb: 4 },
		{ at: 2, do: "made", id: "x", session: "s-1" },
		{ at: 3, do: "drop", ids: ["x"] },
	],
	"hold-and-dropped": [
		{ at: 1, do: "hold", id: "x", machine: "maquina-a", ramGb: 4 },
		{ at: 2, do: "drop", ids: ["x", "y"] },
	],
	"made-of-none": [{ at: 2, do: "made", id: "x", session: "s-1" }],
	invalid: [{ at: 2, do: "move", id: "x", to: "last" }],
}).map(([name, steps]) => ({ id: `queue.store.${name}`, fn: "queue.store", input: { steps } }));

// --- All of it together: the choice, the queue and the places

const FULL = { ...MEASURED, ramGb: 1 };
const FREE = MEASURED;
const ON = (...ids) => ({ ...CONFIG, machines: Object.fromEntries(ids.map((id) => [id, RULE])) });
const a = { name: "maquina-a", measured: FULL };
const b = { name: "maquina-b", measured: FULL };
const ask = (at, id, more = {}) => ({ at, do: "ask", id, wanted: {}, ...more });
const look = (at) => ({ at, do: "look" });
const say = (at, measured, machine = "id-a") => ({ at, do: "say", machine, says: { measured } });
const silent = (at) => ({ at, do: "say", machine: "id-a", says: { measured: null, problem: "connection refused" } });
const input = (
	steps,
	{
		machines = { "id-a": a },
		config = ON(...(Array.isArray(machines) ? machines.map(({ id }) => id) : Object.keys(machines))),
		file = null,
		busy = {},
	} = {},
) => ({
	...{ start: 0, config, busy, file, steps },
	// As Pi lists them; here, most have only an id each.
	machines: Array.isArray(machines) ? machines : Object.entries(machines).map(([id, one]) => ({ id, ...one })),
});
const run = (id, steps, more) => ({ id: `queue.run.${id}`, fn: "queue.run", input: input(steps, more) });
const edge = (id, rule, at, steps, more) =>
	edges(`queue.run.${id}`, "queue.run", rule, [at - 1, at, at + 1], (now) => input(steps(now), more));
const both = { "id-a": a, "id-b": b };
const FILE = JSON.stringify({
	machines: { "maquina-a": { roles: ["worker"] } },
	queue: { hours: 1, pauseSeconds: 10 },
});

/** Two names of one machine, `id-a` first unless `turned`: which is the way in. */
const twoNames = (id, one, other, { steps = [ask(0, "uno")], rules = [{}, {}], turned = false } = {}) => {
	const names = [
		{ id: "id-a", ...a, measured: FREE, identity: "la-misma", ...one },
		{ id: "id-b", ...b, measured: FREE, identity: "la-misma", ...other },
	];
	const machines = { "id-a": { ...RULE, ...rules[0] }, "id-b": { ...RULE, ...rules[1] } };
	const config = { ...CONFIG, machines };
	return run(`two-names.${id}`, steps, { machines: turned ? names.toReversed() : names, config });
};
const nowhere = { measured: null, problem: "connection refused" };
const sayIs = (at, says) => ({ at, do: "say", machine: "id-a", says });
const listed = [
	// Even in everything, the first as Pi lists them; ids that look like numbers too, that an object would put in order.
	...[
		["10", "9"],
		["9", "10"],
	].map((ids) =>
		run(`listed.${ids.join("-")}`, [ask(0, "uno")], {
			machines: ids.map((id) => ({
				id,
				name: id === "9" ? "maquina-n" : "maquina-d",
				measured: FREE,
				identity: "la-misma",
			})),
		}),
	),
	run("listed.discarded-in-that-order", [ask(0, "uno")], {
		machines: ["c", "a", "b"].map((letter) => ({ id: `id-${letter}`, name: `maquina-${letter}`, measured: FULL })),
	}),
	// The way in: let in counts more than working for who asks, and that more than answering.
	...[false, true].flatMap((turned) => [
		twoNames(
			`let-in-before-usable${turned ? ".turned" : ""}`,
			{ access: "read" },
			{},
			{
				...{ rules: [{}, { receives: "off" }], turned },
			},
		),
		twoNames(`usable-before-not${turned ? ".turned" : ""}`, { agentsWork: false }, {}, { turned }),
		twoNames(
			`answers-before-silent${turned ? ".turned" : ""}`,
			{},
			{},
			{
				...{ steps: [ask(0, "uno"), sayIs(31 * SECOND, nowhere), ask(32 * SECOND, "dos")], turned },
			},
		),
		twoNames(
			`usable-silent-before-not-that-answers${turned ? ".turned" : ""}`,
			{},
			{ access: "none" },
			{
				...{ steps: [ask(0, "uno"), sayIs(31 * SECOND, nowhere), ask(32 * SECOND, "dos")], turned },
			},
		),
		twoNames(
			`let-in-silent-before-usable-that-answers${turned ? ".turned" : ""}`,
			{ access: "read" },
			{},
			{
				...{ rules: [{}, { receives: "off" }], turned },
				steps: [ask(0, "uno"), sayIs(31 * SECOND, nowhere), ask(32 * SECOND, "dos")],
			},
		),
	]),
	// Machines made from one image have one id: with another name of its system it is another.
	twoNames(
		"one-id-two-systems",
		{ host: "uno" },
		{ host: "dos" },
		{
			...{ rules: [{ maxSessions: 1 }, { maxSessions: 1 }], steps: [ask(0, "uno"), ask(1, "dos"), ask(2, "tres")] },
		},
	),
	// A place below may have machines that Pi hasn't: the file, by name, says nothing of them.
	...Object.entries({ "with-the-file": FILE, "without-file": null }).map(([name, file]) =>
		run(`below.${name}`, [ask(0, "uno")], {
			machines: { "id-a": { ...a, measured: FREE, below: true }, "id-b": { ...b, measured: FULL } },
			file,
		}),
	),
	run("not-seen-is-not-told", [ask(0, "uno")], {
		machines: { "id-a": { ...a, measured: FREE, seen: false }, "id-b": { ...b, measured: FULL } },
	}),

	// Who answers now, against who answered before. Asked who they are, those not let in are only every ten minutes.
	...Object.entries({
		"another-system-name": [{ identity: "una", host: "uno" }, { host: "dos" }],
		"that-told-none": [{ identity: null }, { identity: "una" }],
		"that-tells-none-any-more": [{ identity: "una" }, { identity: null }],
	}).map(([name, [before, after]]) =>
		run(`answers-now.${name}`, [ask(0, "uno"), sayIs(1, after), ask(31 * SECOND, "dos"), ask(32 * SECOND, "tres")], {
			machines: { "id-a": { ...a, measured: FREE, ...before } },
		}),
	),
	run("answers-now.another-nobody-set", [ask(0, "uno"), sayIs(1, { identity: "otra" }), ask(11 * MINUTE, "dos")], {
		...{ machines: { "id-a": { ...a, measured: FREE, identity: "una" } }, config: CONFIG },
	}),
	run("answers-now.another-off", [ask(0, "uno"), sayIs(1, { identity: "otra" }), ask(11 * MINUTE, "dos")], {
		machines: { "id-a": { ...a, measured: FREE, identity: "una" } },
		config: { ...CONFIG, machines: { "id-a": { ...RULE, receives: "off" } } },
	}),
	// What a machine says that can't be isn't believed: the words are the balancer's.
	...Object.entries({
		"more-free-than-it-has": { ramGb: 99 },
		"no-cores": { cores: 0 },
		"no-memory": { ramTotalGb: 0, ramGb: 0 },
	}).map(([name, more]) =>
		run(`says-what-cannot-be.${name}`, [ask(0, "uno")], {
			machines: { "id-a": { ...a, measured: { ...FREE, ...more } } },
		}),
	),
];

/** Rules that others hid: each case has only one of them to tell. */
const never = { comes: "never" };
const apart = [
	// How long one waits is from when it was asked for.
	...edge("expires-from-when-it-was-asked", "expires-24h", 25 * HOUR, (at) => [ask(HOUR, "uno"), look(at)]),
	run("a-day-gone-by-but-not-for-it", [ask(HOUR, "uno"), say(24.5 * HOUR, FREE), look(24.5 * HOUR)]),
	run("given-is-not-over-though-its-day-ends", [
		...[ask(0, "uno", never), say(23 * HOUR, FREE), look(24 * HOUR - 30 * SECOND), look(24 * HOUR + 30 * SECOND)],
	]),
	run("given-is-not-looked-for-again", [
		...[
			ask(0, "uno", never),
			ask(0, "dos"),
			say(MINUTE, FREE),
			look(MINUTE),
			say(2 * MINUTE, FULL),
			look(2 * MINUTE + 1),
		],
	]),
	run("given-holds-up-nobody", [ask(0, "uno", never), say(MINUTE, FREE), look(MINUTE), ask(MINUTE + 1, "dos")]),
	run("asked-again-once-given", [ask(0, "uno", never), say(MINUTE, FREE), look(MINUTE), ask(MINUTE + 1, "uno")]),
	run("asked-again-once-its-machine-is-gone", [
		...[ask(0, "uno", never), say(MINUTE, FREE), look(MINUTE)],
		...[{ at: MINUTE + 1, do: "gone", machine: "id-a" }, ask(MINUTE + 2, "uno")],
	]),
	run("does-not-wait-behind-one", [ask(0, "uno"), ask(1, "dos", { waits: false })]),
	// The same ticket for another session, with the queue looked at in between or not.
	run("the-same-ticket-again.after-opening", [
		...[ask(0, "uno"), ask(1, "dos"), say(MINUTE, FREE), look(MINUTE), look(MINUTE + 1), ask(MINUTE + 2, "uno")],
		...[look(2 * MINUTE), look(3 * MINUTE), look(4 * MINUTE)],
	]),
	run("the-same-ticket-again.with-no-look", [
		...[ask(0, "uno"), say(MINUTE, FREE), look(MINUTE), say(MINUTE + 1, FULL), ask(2 * MINUTE, "uno")],
		...[say(3 * MINUTE, FREE), look(3 * MINUTE), look(4 * MINUTE), look(5 * MINUTE + 1)],
	]),
	run("the-same-ticket-again.after-cancelling", [
		...[ask(0, "uno"), ask(1, "dos", { urgent: true }), look(2), { at: 3, do: "cancel", id: "uno" }, look(4)],
		...[ask(5, "uno"), look(6)],
	]),
	run("says-only-what-it-may-use", [ask(0, "uno")], {
		machines: { "id-a": a, "id-b": b, "id-c": { name: "maquina-c", measured: FREE } },
		config: { ...CONFIG, machines: { "id-a": RULE, "id-b": RULE, "id-c": { ...RULE, paused: true } } },
	}),
	run(
		"kept-is-one-it-may-use",
		[
			ask(0, "grande", { machine: "maquina-a", wanted: { ramGb: 14 } }),
			ask(1, "chica", { wanted: { ramGb: 5 } }),
			look(31 * MINUTE),
		],
		{ machines: { "id-a": a, "id-b": { ...b, measured: { ...FULL, ramGb: 5 } } } },
	),
	// A file names a machine whichever answers to it.
	run("answers-now.another-with-the-file", [ask(0, "uno"), sayIs(1, { identity: "otra" }), ask(31 * SECOND, "dos")], {
		machines: { "id-a": { ...a, measured: FREE, identity: "una" } },
		file: FILE,
	}),
	...["id-b", "maquina-b"].map((machine) =>
		twoNames(`asked-by-the-second.${machine}`, {}, {}, { steps: [ask(0, "uno", { machine })] }),
	),
	twoNames(
		"rests-by-either",
		{ measured: FULL },
		{ measured: FULL },
		{
			steps: [
				...[ask(0, "uno", { comes: "fails", failure: "it broke" }), say(MINUTE, FREE), say(MINUTE, FREE, "id-b")],
				...[look(MINUTE), { at: 2 * MINUTE, do: "cancel", id: "uno" }, ask(2 * MINUTE, "dos")],
			],
		},
	),
	// The clock may go back: a Pi restored elsewhere.
	run("clock-goes-back.pause", [ask(0, "uno"), ask(1, "dos"), say(HOUR, FREE), look(HOUR), look(HOUR - 2 * MINUTE)]),
	run("clock-goes-back.given", [ask(HOUR, "uno", never), say(2 * HOUR, FREE), look(2 * HOUR), look(HOUR)]),
	run(
		"clock-goes-back.told",
		[
			...[ask(0, "uno"), look(HOUR)],
			{ at: HOUR - 5 * MINUTE, do: "session", session: "s-1", is: { busy: true, machine: "id-a", run: "running" } },
			look(HOUR - 5 * MINUTE),
		],
		{ config: { ...CONFIG, machines: { "id-a": { ...RULE, maxSessions: 1 } } } },
	),
	run(
		"without-the-folder-is-no-try",
		[
			...[ask(0, "uno", { folder: "/trabajo", ...never }), ask(1, "dos", { machine: "maquina-b" })],
			...[say(MINUTE, FREE), say(MINUTE, FREE, "id-b"), look(MINUTE), look(3 * MINUTE + 1)],
		],
		{ machines: { "id-a": { ...a, noFolder: "no such folder" }, "id-b": b } },
	),
	...edge("the-folder-comes-back", "without-2min", 3 * MINUTE, (at) => [
		...[ask(0, "uno", { folder: "/trabajo", comes: "noFolder", failure: "it was deleted" }), say(MINUTE, FREE)],
		...[look(MINUTE), { at: MINUTE + 1, do: "folders", machine: "id-a", noFolder: null }, look(at)],
	]),
	run("fails-though-it-has-the-folder", [
		...[ask(0, "uno", { folder: "/trabajo", comes: "fails", failure: "it broke" }), say(MINUTE, FREE), look(MINUTE)],
	]),
	run("fails-five-times", [
		...[ask(0, "uno", { comes: "fails", failure: "it broke" }), say(MINUTE, FREE)],
		...Array.from({ length: 7 }, (_, at) => look((1 + at * 6) * MINUTE)),
	]),
	// Ruled out for ten minutes in a row, not in all.
	run("refused-then-not-then-refused", [
		...[ask(0, "uno", { wanted: { ramGb: 5 } }), say(MINUTE, { ...FULL, ramTotalGb: 4 }), look(MINUTE)],
		...[say(8 * MINUTE, FULL), look(8 * MINUTE), say(9 * MINUTE, { ...FULL, ramTotalGb: 4 }), look(9 * MINUTE)],
		look(12 * MINUTE),
	]),
];

/** What no Pi could be told or do, each beside a step that would answer something. */
const bad = Object.entries({
	step: [{ at: 0, do: "nada" }],
	"say-of-none": [ask(0, "uno"), say(1, FREE, "id-z")],
	"gone-twice": [
		{ at: 0, do: "gone", machine: "id-a" },
		{ at: 1, do: "gone", machine: "id-a" },
	],
	"folders-of-none": [{ at: 0, do: "folders", machine: "id-z", noFolder: null }],
	"says-hundredths": [ask(0, "uno"), say(1, { ...FREE, cpuPercent: 33.33 })],
	"says-pressed-with-plenty": [say(1, { ...FREE, memoryPressure: true })],
	"says-less-cpu-than-its-load": [say(1, { ...FREE, loadPerCore: 0.5 })],
	"says-below-0": [say(1, { ...FREE, diskGb: -1 })],
	"says-over-100": [say(1, { ...FREE, cpuPercent: 101 })],
	"silent-with-no-why": [say(1, null)],
	"identity-of-two-words": [sayIs(1, { identity: "dos palabras" })],
	"identity-that-means-none": [sayIs(1, { identity: "uninitialized" })],
	"fails-with-no-words": [ask(0, "uno", { comes: "fails" })],
	"words-for-nothing": [ask(0, "uno", { failure: "it broke" })],
	"folder-not-whole": [ask(0, "uno", { folder: "trabajo" })],
	"session-gone-at-work": [{ at: 0, do: "session", session: "s-1", is: { busy: true, machine: "id-a", gone: true } }],
}).map(([name, steps]) => run(`invalid.${name}`, steps));
bad.push(
	run("invalid.two-of-one-id", [], {
		machines: [
			{ id: "id-a", ...a },
			{ id: "id-a", ...b },
		],
	}),
	run("invalid.says-hundredths-from-the-start", [ask(0, "uno")], {
		machines: { "id-a": { ...a, measured: { ...FREE, cpuPercent: 33.33 } } },
	}),
	run("invalid.silent-with-no-why-from-the-start", [ask(0, "uno")], {
		machines: { "id-a": { ...a, measured: null } },
	}),
);

const together = [
	run("opens-at-once", [ask(0, "uno")], { machines: { "id-a": { ...a, measured: FREE } } }),
	run("refused-by-a-rule", [ask(0, "uno", { wanted: { role: "verifier" } })], {
		config: { ...CONFIG, machines: { "id-a": { ...RULE, roles: ["worker"] } } },
	}),
	run("does-not-wait", [ask(0, "uno", { waits: false }), look(MINUTE)]),
	run("waits-and-opens", [
		ask(0, "uno"),
		ask(1, "dos"),
		say(61 * SECOND, FREE),
		look(61 * SECOND),
		look(62 * SECOND),
		look(122 * SECOND),
	]),
	run("asked-twice-is-one", [ask(0, "uno"), ask(1, "uno", { wanted: { ramGb: 2 } })]),
	run("urgent-goes-first", [ask(0, "uno"), ask(1, "dos", { urgent: true }), say(MINUTE, FREE), look(MINUTE)]),
	run("cancelled", [ask(0, "uno"), { at: 1, do: "cancel", id: "uno" }, say(MINUTE, FREE), look(MINUTE)]),
	...edge("pause", "pause-60s", MINUTE, (at) => [ask(0, "uno"), say(31 * SECOND, FREE), look(at)]),
	...edge("pause-between-two", "pause-60s", 2 * MINUTE, (at) => [
		...[ask(0, "uno"), ask(0, "dos"), say(MINUTE, FREE), look(MINUTE), look(at)],
	]),
	...edge(
		"pause-of-the-file",
		"file-pause-10s",
		41 * SECOND,
		(at) => [...[ask(0, "uno"), ask(0, "dos"), say(31 * SECOND, FREE), look(31 * SECOND), look(at)]],
		{ file: FILE },
	),
	...edge("expires", "expires-24h", 24 * HOUR, (at) => [ask(0, "uno"), look(at)]),
	// At the very hour there is room, and one over isn't given it though its end couldn't be told.
	...edge("expires-with-room", "expires-24h", 24 * HOUR, (at) => [
		ask(0, "uno", { hears: false }),
		say(HOUR, FREE),
		look(at),
	]),
	...edge("expires-by-the-file", "file-expires-1h", HOUR, (at) => [ask(0, "uno"), look(at)], { file: FILE }),
	...edge(
		"patience",
		"patience-30min",
		30 * MINUTE,
		(at) => [
			...[
				ask(0, "grande", { wanted: { ramGb: 14 } }),
				say(at, FREE),
				ask(at, "otra", { machine: "maquina-b" }),
				ask(at, "chica", { wanted: { role: "worker" } }),
			],
			...[look(at), look(at + MINUTE)],
		],
		{ machines: both },
	),
	...edge("patience-lets-by-until-then", "patience-30min", 30 * MINUTE, (at) => [
		...[
			ask(1, "grande", { wanted: { ramGb: 14 } }),
			ask(2, "chica", { wanted: { ramGb: 1 } }),
			say(at - MINUTE, FREE),
			look(at + 1),
		],
	]),
	run("kept-ten-minutes-then-lets-by", [
		...[ask(0, "grande", { wanted: { ramGb: 14 } }), ask(1, "chica"), look(31 * MINUTE), say(32 * MINUTE, FREE)],
		...[look(32 * MINUTE), look(41 * MINUTE - 1), look(41 * MINUTE)],
	]),
	// Of two it may use, the one with the most memory not promised.
	run(
		"kept-is-the-roomiest",
		[...[ask(0, "grande", { wanted: { ramGb: 14 } }), ask(1, "chica", { wanted: { ramGb: 5 } }), look(31 * MINUTE)]],
		{
			machines: {
				"id-a": { ...a, measured: { ...FULL, ramGb: 5 } },
				"id-b": { ...b, measured: { ...FULL, ramGb: 6 } },
			},
		},
	),
	run(
		"kept-is-the-roomiest-of-what-is-not-promised",
		[...[ask(0, "grande", { wanted: { ramGb: 14 } }), ask(1, "chica", { wanted: { ramGb: 5 } }), look(31 * MINUTE)]],
		{
			machines: {
				"id-a": { ...a, measured: { ...FULL, ramGb: 6, promisedGb: 3 } },
				"id-b": { ...b, measured: { ...FULL, ramGb: 5 } },
			},
		},
	),
	run(
		"kept-one-each",
		[
			...[
				ask(0, "g1", { wanted: { ramGb: 14 } }),
				ask(1, "g2", { wanted: { ramGb: 14 } }),
				ask(2, "g3", { wanted: { ramGb: 14 } }),
			],
			...[ask(3, "chica"), look(31 * MINUTE)],
		],
		{ machines: both },
	),
	run(
		"kept-is-one-that-answers",
		[...[ask(0, "grande", { wanted: { ramGb: 14 } }), ask(1, "chica"), silent(2), look(31 * MINUTE)]],
		{ machines: both },
	),
	run("kept-though-it-does-not-answer", [
		ask(0, "grande", { wanted: { ramGb: 14 } }),
		ask(1, "chica"),
		silent(2),
		look(31 * MINUTE),
	]),
	run("does-not-pass-one-that-could-use-it", [ask(0, "uno"), say(31 * SECOND, FREE), ask(31 * SECOND, "dos")]),
	run(
		"passes-one-that-could-not-use-it",
		[...[ask(0, "uno", { machine: "maquina-b" }), say(31 * SECOND, FREE), ask(31 * SECOND, "dos")]],
		{ machines: both },
	),
	run("passes-one-whose-plugin-is-away", [
		ask(0, "uno", { comes: "away" }),
		say(31 * SECOND, FREE),
		look(MINUTE),
		ask(MINUTE, "dos"),
	]),
	run(
		"three-to-a-machine-with-two-places",
		[
			...[
				ask(0, "uno"),
				ask(0, "dos"),
				ask(0, "tres"),
				say(MINUTE, FREE),
				look(MINUTE),
				look(2 * MINUTE),
				look(3 * MINUTE),
			],
			...[
				{
					at: 4 * MINUTE,
					do: "session",
					session: "s-uno",
					is: { busy: false, machine: "id-a", run: "idle", answeredAt: 1 },
				},
				look(4 * MINUTE),
			],
		],
		{ config: { ...CONFIG, machines: { "id-a": { ...RULE, maxSessions: 2 } } } },
	),
	run(
		"an-architect-takes-no-place",
		[
			ask(0, "uno", { wanted: { role: "architect" } }),
			ask(1, "dos", { wanted: { role: "architect" } }),
			ask(2, "tres"),
			ask(3, "cuatro"),
		],
		{
			machines: { "id-a": { ...a, measured: FREE } },
			config: { ...CONFIG, machines: { "id-a": { ...RULE, maxSessions: 1 } } },
		},
	),
	run(
		"what-it-asked-for-is-promised",
		[ask(0, "uno", { wanted: { ramGb: 6 } }), ask(1, "dos", { wanted: { ramGb: 6 } })],
		{
			machines: { "id-a": { ...a, measured: FREE } },
		},
	),
	run("two-names-of-one-machine", [ask(0, "uno"), ask(1, "dos")], {
		machines: {
			"id-a": { ...a, measured: FREE, identity: "la-misma" },
			"id-b": { ...b, measured: FREE, identity: "la-misma" },
		},
		config: { ...CONFIG, machines: { "id-a": { ...RULE, maxSessions: 1 }, "id-b": { ...RULE, maxSessions: 1 } } },
	}),
	run(
		"verifier-off-its-workers-machine",
		[
			ask(0, "uno", { wanted: { role: "verifier", workerMachine: "maquina-a" } }),
			ask(1, "dos", { wanted: { role: "verifier", workerMachine: "id-b" } }),
			ask(2, "tres", { wanted: { role: "worker", workerMachine: "id-b" } }),
			ask(3, "cuatro", { wanted: { role: "verifier", workerMachine: "maquina-z" } }),
		],
		{
			machines: { "id-a": { ...a, measured: FREE }, "id-b": { ...b, measured: FREE } },
			config: { ...ON("id-a", "id-b"), separateVerifier: true },
		},
	),
	run("repo-that-is-none", [ask(0, "uno", { wanted: { repo: "acme tienda" } })]),
	run("keeps-to-its-repo", [ask(0, "uno", { wanted: { repo: TIENDA, complexity: "high" } })], {
		machines: { "id-a": { ...a, measured: FREE }, "id-b": { ...b, measured: FREE } },
		config: { ...ON("id-a", "id-b"), repos: [{ repo: TIENDA, machines: { "id-b": "high", "id-a": "low" } }] },
	}),
	run("busy-by-what-a-person-said", [ask(0, "uno")], {
		machines: { "id-a": { ...a, measured: { ...FREE, cpuPercent: 60 } } },
		busy: { "id-a": { cpuPercent: 50, ramGb: null } },
	}),
	run("not-seen-by-who-asks", [ask(0, "uno")], {
		machines: {
			"id-a": { ...a, measured: FREE, agentsWork: false },
			"id-b": { ...b, measured: FREE, access: "read" },
		},
	}),
	run("two-machines-of-one-name", [ask(0, "uno", { machine: "maquina-a" }), ask(1, "dos", { machine: "id-b" })], {
		machines: { "id-a": { ...a, measured: FREE }, "id-b": { ...b, name: "Maquina-A", measured: FREE } },
	}),
	// What a person said of a machine holds by any of its names.
	...Object.entries({ never: { receives: "never" }, off: { receives: "off" }, paused: { paused: true } }).map(
		([name, rule]) =>
			run(`two-names-of-one-machine.one-${name}`, [ask(0, "uno")], {
				machines: {
					"id-a": { ...a, measured: FREE, identity: "la-misma" },
					"id-b": { ...b, measured: FREE, identity: "la-misma" },
				},
				config: { ...CONFIG, machines: { "id-a": RULE, "id-b": { ...RULE, ...rule } } },
			}),
	),
	run("machines-with-no-identity-are-each-one", [ask(0, "uno"), ask(1, "dos")], {
		machines: { "id-a": { ...a, measured: FREE, identity: null }, "id-b": { ...b, measured: FREE, identity: null } },
	}),
	// Another machine answers: it loses the places kept there, and a person has to let it in again.
	run(
		"another-machine-answers",
		[
			...[ask(0, "uno"), { at: 1, do: "say", machine: "id-a", says: { measured: FREE, identity: "otra" } }],
			...[ask(29 * SECOND, "dos"), ask(31 * SECOND, "tres"), ask(32 * SECOND, "cuatro")],
		],
		{ machines: { "id-a": { ...a, measured: FREE, identity: "la-de-antes" } } },
	),
	run("heavy-command.uses-nothing-yet", [ask(0, "uno")], {
		machines: { "id-a": { ...a, measured: { ...FREE, promisedGb: 10 } } },
	}),
	// What sessions asked for and what the command they run uses is the same memory.
	run(
		"heavy-command.is-what-was-asked-for",
		[ask(0, "uno", { wanted: { ramGb: 6 } }), ask(1, "dos", { wanted: { ramGb: 6 } })],
		{
			machines: { "id-a": { ...a, measured: { ...FREE, promisedGb: 1 }, usedGb: 4 } },
		},
	),
	run(
		"the-file-breaks-and-the-last-holds",
		[
			ask(0, "uno"),
			{ at: 1, do: "file", text: "{" },
			ask(2, "dos"),
			{ at: 3, do: "file", text: null },
			ask(4, "tres", { machine: "maquina-b" }),
		],
		{ machines: { "id-a": { ...a, measured: FREE }, "id-b": { ...b, measured: FREE } }, file: FILE },
	),

	// Given its machine and nobody comes, or it fails there.
	...edge("nobody-comes", "given-2min", 3 * MINUTE, (at) => [
		ask(0, "uno", { comes: "never" }),
		say(MINUTE, FREE),
		look(MINUTE),
		look(at),
	]),
	run("nobody-comes-five-times", [
		...[ask(0, "uno", { comes: "never" }), say(MINUTE, FREE)],
		...Array.from({ length: 12 }, (_, at) => look((1 + at * 1.5) * MINUTE)),
	]),
	run("fails-and-the-machine-rests", [
		...[
			ask(0, "uno", { comes: "fails", failure: "it broke" }),
			say(MINUTE, FREE),
			look(MINUTE),
			ask(2 * MINUTE, "dos"),
		],
	]),
	...edge("rests", "rest-5min", 6 * MINUTE, (at) => [
		...[
			ask(0, "uno", { comes: "fails", failure: "it broke" }),
			say(MINUTE, FREE),
			look(MINUTE),
			{ at: 2 * MINUTE, do: "cancel", id: "uno" },
			ask(at, "dos"),
		],
	]),
	run("fails-with-no-queue", [ask(0, "uno", { comes: "fails", failure: "it broke", waits: false }), ask(1, "dos")], {
		machines: { "id-a": { ...a, measured: FREE } },
	}),
	// The end that can't be told is tried again, five times in all; meanwhile it is given no machine.
	run("nobody-hears-its-end", [
		...[ask(0, "uno", { hears: false }), look(24 * HOUR + 1), say(24 * HOUR + 2, FREE)],
		...[1, 2, 3, 4, 5].map((minute) => look(24 * HOUR + minute * MINUTE)),
	]),
	// Nor one that had its five tries.
	run("nobody-comes-nor-hears", [
		...[ask(0, "uno", { comes: "never", hears: false }), say(MINUTE, FREE)],
		...Array.from({ length: 14 }, (_, at) => look((1 + at * 1.5) * MINUTE)),
	]),
	run(
		"its-machine-is-gone",
		[
			...[ask(0, "uno", { machine: "maquina-b" }), { at: 1, do: "gone", machine: "id-b" }],
			...[look(MINUTE), look(10 * MINUTE), look(11 * MINUTE)],
		],
		{ machines: both },
	),
	...edge("refused-for-long", "refused-10min", 11 * MINUTE, (at) => [
		...[ask(0, "uno", { wanted: { ramGb: 5 } }), say(MINUTE, { ...FULL, ramTotalGb: 4 }), look(MINUTE), look(at)],
	]),
	run(
		"without-the-folder",
		[
			...[ask(0, "uno", { folder: "/trabajo" }), say(MINUTE, FREE, "id-b"), look(MINUTE), look(2 * MINUTE)],
			...[ask(2 * MINUTE, "dos", { machine: "maquina-b" }), say(3 * MINUTE, FREE), look(3 * MINUTE)],
		],
		{ machines: { "id-a": a, "id-b": { ...b, noFolder: "no such folder" } } },
	),
	...edge(
		"without-the-folder-looked-at-again",
		"without-2min",
		3 * MINUTE,
		(at) => [
			...[ask(0, "uno", { folder: "/trabajo" }), say(MINUTE, FREE, "id-b"), look(MINUTE)],
			...[{ at: MINUTE + 1, do: "folders", machine: "id-b", noFolder: null }, look(at)],
		],
		{ machines: { "id-a": a, "id-b": { ...b, noFolder: "no such folder" } } },
	),
	run(
		"the-second-has-the-folder",
		[...[ask(0, "uno", { folder: "/trabajo" }), say(MINUTE, FREE), say(MINUTE, FREE, "id-b"), look(MINUTE)]],
		{ machines: { "id-a": { ...a, noFolder: "no such folder" }, "id-b": b } },
	),
	// It was there when the machine was chosen: that is no try, and the machine doesn't rest.
	run("the-folder-goes-before-it-opens", [
		...[
			ask(0, "uno", { folder: "/trabajo", comes: "noFolder", failure: "it was deleted" }),
			say(MINUTE, FREE),
			look(MINUTE),
			look(2 * MINUTE),
		],
		...[{ at: 2 * MINUTE, do: "cancel", id: "uno" }, ask(2 * MINUTE, "dos")],
	]),
	run("no-machine-has-the-folder", [ask(0, "uno", { folder: "/trabajo" })], {
		machines: { "id-a": { ...a, measured: FREE, noFolder: "no such folder" } },
	}),
	...edge("told-again", "told-60s", MINUTE, (at) => [
		...[ask(0, "uno"), look(1), say(2, { ...FULL, ramGb: 1.2 }), look(31 * SECOND), look(at + 1)],
	]),
	...listed,
	...apart,
	...bad,
];

const changed = Object.entries({ on: "on", off: "off", never: "never" }).map(([name, receives]) => ({
	...{ id: `queue.changed.${name}`, fn: "queue.changed" },
	input: {
		config: { ...CONFIG, machines: { "id-a": { ...RULE, receives }, "id-b": RULE } },
		changed: ["id-a", "id-z"],
	},
}));
const words = [
	[],
	[{ machine: "maquina-a", why: "paused" }],
	[
		{ machine: "maquina-a", why: "paused" },
		{ machine: "maquina-b", why: "excluded" },
	],
].map((discarded, at) => ({ id: `queue.words.${at}`, fn: "queue.words", input: { discarded } }));

export default [...ordered, ...kept, ...stored, ...together, ...changed, ...words];
