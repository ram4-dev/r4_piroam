import { edges, HOUR, MINUTE } from "./base.mjs";

const place = (id, more = {}) => ({ id, machine: "maquina-a", at: 0, session: "", ...more });
const input = (now, places, sessions = {}, more = {}) => ({ now, places, sessions, leads: [], ...more });
const count = (id, ...rest) => ({ id: `holds.${id}`, fn: "holds.count", input: input(...rest) });
const edge = (id, rule, at, places, sessions) =>
	edges(`holds.${id}`, "holds.count", rule, [at - 1, at, at + 1], (now) => input(now, places, sessions));
const busy = { busy: true, machine: "maquina-a", run: "running" };
const idle = { busy: false, machine: "maquina-a", run: "idle" };

export default [
	...edge("opening", "hold-opening-2min", 2 * MINUTE, [place("x")]),
	...edge("waiting-for-work", "hold-waiting-5min", 5 * MINUTE, [place("x", { session: "s-1" })], { "s-1": idle }),
	...edge("fresh", "hold-fresh-3min", 3 * MINUTE, [place("x", { session: "s-1" })], { "s-1": busy }),
	...edge("fresh-without-work", "hold-fresh-3min", 3 * MINUTE, [place("x", { session: "s-1" })], { "s-1": idle }),
	...edge("need", "need-60min", HOUR, [place("x", { session: "s-1", ramGb: 6, held: false })], { "s-1": idle }),
	...edge("need-at-work", "need-60min", HOUR, [place("x", { session: "s-1", ramGb: 6 })], { "s-1": busy }),
	count("nothing", 0, []),
	count("clock-behind", 0, [place("x", { at: MINUTE }), place("y", { at: 3 * MINUTE })]),
	count("one-at-work-counts-once", MINUTE, [place("x", { session: "s-1" })], { "s-1": busy }),
	count("where-it-works-not-where-it-was-opened", MINUTE, [place("x", { session: "s-1" })], {
		"s-1": { ...busy, machine: "maquina-b" },
	}),
	count("at-work-with-no-place-kept", 0, [], { "s-1": busy, "s-2": busy, "s-3": { ...busy, machine: "maquina-b" } }),
	count("at-work-nowhere", 0, [], { "s-1": { ...busy, machine: null } }),
	count("idle-with-no-place-kept", 0, [], { "s-1": idle }),
	// Over: it needs no place any more.
	...Object.entries({
		answered: { ...idle, answeredAt: 1 },
		failed: { ...idle, run: "failed" },
		stopped: { ...idle, run: "stopped" },
		archived: { ...idle, archived: true },
		gone: { ...idle, gone: true },
		"not-told-yet": { busy: false, machine: "maquina-a" },
		"at-work-though-it-answered-before": { ...busy, answeredAt: 1 },
	}).map(([name, one]) => count(`over.${name}`, MINUTE, [place("x", { session: "s-1", ramGb: 6 })], { "s-1": one })),
	count("over.need-alone", 10 * MINUTE, [place("x", { session: "s-1", ramGb: 6, held: false })], {
		"s-1": { ...idle, answeredAt: 1 },
	}),
	// Captains and architects.
	count("lead-at-work", MINUTE, [place("x", { session: "s-1" })], { "s-1": busy, "s-2": busy }, { leads: ["s-1"] }),
	count("lead-without-work", MINUTE, [place("x", { session: "s-1" })], { "s-1": idle }, { leads: ["s-1"] }),
	// What a fresh one is taken to use, 1 GB, isn't promised twice.
	...[0.5, 1, 1.5, 6].map((ramGb) => count(`need-of-${ramGb}`, MINUTE, [place("x", { ramGb })])),
	count("need-of-one-never-made", 2 * MINUTE + 1, [place("x", { ramGb: 6 })]),
	count("needs-add-up", MINUTE, [
		place("x", { ramGb: 3 }),
		place("y", { ramGb: 4 }),
		place("z", { ramGb: 5, machine: "maquina-b" }),
	]),
	count("many-pages", 0, [], Object.fromEntries(Array.from({ length: 7 }, (_, at) => [`s-${at}`, busy])), { page: 3 }),
	count(
		"all-at-once",
		4 * MINUTE,
		[
			place("abriendo", { at: 3 * MINUTE }),
			place("vencida"),
			place("sin-trabajo", { session: "s-1" }),
			place("trabajando", { session: "s-2", machine: "maquina-b" }),
			place("terminada", { session: "s-3" }),
		],
		{ "s-1": idle, "s-2": { ...busy, machine: "maquina-b" }, "s-3": { ...idle, answeredAt: 1 }, "s-4": busy },
	),
	count("invalid.no-machine", 0, [{ id: "x" }]),
	count("invalid.session-pi-says-nothing-of", 0, [place("x", { session: "s-1" })]),
	count("invalid.needs-for-no-session", 0, [place("x", { ramGb: 6, held: false })]),
	count("invalid.two-of-one-id", 0, [place("x"), place("x")]),
	count("invalid.gone-at-work", 0, [], { "s-1": { ...busy, gone: true } }),
	count("invalid.answered-but-not-known", 0, [], { "s/1": { busy: false, machine: null, answeredAt: 1 } }),
];
