import { CONFIG, edges, MEASURED, machine, OTRO, RULE, TIENDA } from "./base.mjs";

const choose = (machines, { wanted = {}, config = {}, worker = [] } = {}) => ({
	...{ config: { ...CONFIG, ...config }, machines, wanted, worker },
});
/** One machine, and what is asked of it. */
const only = (id, one, asked) => ({
	id: `choose.${id}`,
	fn: "choose.choose",
	input: choose([machine("maquina-a", one)], asked),
});
const edge = (id, rule, values, one, asked = () => ({})) =>
	edges(`choose.${id}`, "choose.choose", rule, values, (value) =>
		choose([machine("maquina-a", one(value))], asked(value)),
	);
const several = (id, machines, asked) => ({ id: `choose.${id}`, fn: "choose.choose", input: choose(machines, asked) });

const repos = [{ repo: "Acme/Tienda", machines: { "maquina-a": "low" } }];
const others = [
	{ repo: TIENDA, machines: { "maquina-b": "high" } },
	{ repo: "*/*", machines: { "maquina-a": "medium" } },
];
const verifier = { wanted: { role: "verifier" }, config: { separateVerifier: true }, worker: ["maquina-a"] };

/**
 * What keeps a machine out, in the order it is looked at: each as it changes a machine that could, and what is asked.
 * With two at once the first is the one told.
 */
const DEFECTS = [
	["barred", { barred: "absent" }],
	["never", { rule: { receives: "never" } }],
	["changed", { changed: true }],
	["off", { rule: { receives: "off" } }],
	["paused", { rule: { paused: true } }],
	["access", { access: false }],
	["role", { rule: { roles: ["worker"] } }, { wanted: { role: "verifier" } }],
	["complexity", {}, { wanted: { repo: TIENDA, complexity: "high" }, config: { repos } }],
	["separate", {}, verifier],
	["lacks", { lacks: "can't open /trabajo: no such folder" }],
	["neverFits", { measured: { ramTotalGb: 4, ramGb: 4 } }, { wanted: { ramGb: 3 } }],
	["held", { held: "kept for one that has waited long" }],
	["full", { rule: { maxSessions: 2 }, sessions: 2 }],
	["ram", { measured: { ramGb: 1 } }],
	["swap", { measured: { ramGb: 3, swapTotalGb: 2, swapUsedGb: 2 } }],
	["disk", { measured: { diskGb: 1 } }],
	["busy", { busy: [{ cpuPercent: 5, ramGb: null }] }],
	["brake", { measured: { cpuWaitPercent: 90 } }],
	["cpu", { rule: { maxCpuPercent: 5 } }],
];
const merged = (some) => {
	const [one, asked] = [
		{ rule: {}, measured: {} },
		{ wanted: {}, config: {}, worker: [] },
	];
	for (const [, { rule, measured, ...rest }, { wanted, config, worker } = {}] of some) {
		// The least of each measure is what every one of them needs.
		for (const [name, value] of Object.entries(measured ?? {}))
			one.measured[name] = name === "ramGb" ? Math.min(value, one.measured.ramGb ?? value) : value;
		// Two that set the same leave the first: a machine is `never` or `off`, not both.
		one.rule = { ...rule, ...one.rule };
		Object.assign(one, rest);
		Object.assign(asked.wanted, wanted);
		Object.assign(asked.config, config);
		if (worker !== undefined) asked.worker = worker;
	}
	return [one, asked];
};

export default [
	// One by one, two by two and all together.
	...DEFECTS.map((each) => only(`only.${each[0]}`, ...merged([each]))),
	...DEFECTS.slice(1).map((each, at) =>
		only(`first-told.${DEFECTS[at][0]}-${each[0]}`, ...merged([DEFECTS[at], each])),
	),
	...DEFECTS.map(([name], at) =>
		only(`from-here-on.${String(at).padStart(2, "0")}-${name}`, ...merged(DEFECTS.slice(at))),
	),
	only("only.nothing", {}),
	only("barred.captain", { barred: "captain" }),
	only("barred.invalid", { barred: "invalid" }),
	only("unmeasured.with-problem", { measured: null, problem: "connection refused" }),
	only("unmeasured.without", { measured: null }),

	// Roles.
	...["worker", "verifier", "validation", "architect"].flatMap((role) =>
		[["worker"], ["verifier", "validation"], []].map((roles) =>
			only(`role.${role}.takes-${roles.join("-") || "none"}`, { rule: { roles } }, { wanted: { role } }),
		),
	),
	only("role.architect.takes-no-place", { rule: { maxSessions: 1 }, sessions: 1 }, { wanted: { role: "architect" } }),
	only("role.architect.needs-ram-all-the-same", { measured: { ramGb: 1 } }, { wanted: { role: "architect" } }),

	// Repositories and complexity.
	...["low", "medium", "high"].flatMap((most) =>
		["low", "medium", "high", undefined].map((complexity) =>
			only(
				`complexity.up-to-${most}.asked-${complexity ?? "none"}`,
				{},
				{
					wanted: { repo: TIENDA, complexity },
					config: { repos: [{ repo: TIENDA, machines: { "maquina-a": most } }] },
				},
			),
		),
	),
	several("repo.any-case", [machine("maquina-a"), machine("maquina-b")], {
		...{ wanted: { repo: "ACME/tienda" }, config: { repos } },
	}),
	several("repo.without-exception-uses-all", [machine("maquina-a"), machine("maquina-b")], {
		...{ wanted: { repo: OTRO, complexity: "high" }, config: { repos } },
	}),
	several("repo.none-named-uses-all", [machine("maquina-a"), machine("maquina-b")], { config: { repos } }),
	several("repo.others.named", [machine("maquina-a"), machine("maquina-b")], {
		...{ wanted: { repo: TIENDA }, config: { repos: others } },
	}),
	several("repo.others.not-named", [machine("maquina-a"), machine("maquina-b")], {
		...{ wanted: { repo: OTRO, complexity: "high" }, config: { repos: others } },
	}),
	several("repo.others.no-repo", [machine("maquina-a"), machine("maquina-b")], { config: { repos: others } }),
	several("repo.others.asked-by-its-mark", [machine("maquina-a"), machine("maquina-b")], {
		...{ wanted: { repo: "*/*" }, config: { repos: others } },
	}),
	several("repo.no-machine", [machine("maquina-a")], {
		...{ wanted: { repo: TIENDA }, config: { repos: [{ repo: TIENDA, machines: {} }] } },
	}),
	only(
		"repo.by-another-id",
		{ ids: ["maquina-a", "maquina-a-otra-via"] },
		{ wanted: { repo: TIENDA }, config: { repos: [{ repo: TIENDA, machines: { "maquina-a-otra-via": "high" } }] } },
	),
	only(
		"repo.first-id-says",
		{ ids: ["maquina-a", "maquina-a-otra-via"] },
		{
			wanted: { repo: TIENDA, complexity: "high" },
			config: { repos: [{ repo: TIENDA, machines: { "maquina-a-otra-via": "high", "maquina-a": "low" } }] },
		},
	),
	only(
		"repo.first-exception-says",
		{},
		{
			wanted: { repo: TIENDA, complexity: "high" },
			config: {
				repos: [
					{ repo: TIENDA, machines: { "maquina-a": "low" } },
					{ repo: "ACME/TIENDA", machines: { "maquina-a": "high" } },
				],
			},
		},
	),

	// A verifier and its worker's machine.
	only("separate.not-asked", {}, { wanted: { role: "verifier" }, worker: ["maquina-a"] }),
	only("separate.another-machine", {}, { ...verifier, worker: ["maquina-b"] }),
	only("separate.nobody-says-where", {}, { ...verifier, worker: [] }),
	only(
		"separate.by-another-id",
		{ ids: ["maquina-a", "maquina-a-otra-via"] },
		{ ...verifier, worker: ["maquina-a-otra-via"] },
	),
	only("separate.a-worker-may", {}, { ...verifier, wanted: { role: "worker" } }),
	only("separate.a-validation-may", {}, { ...verifier, wanted: { role: "validation" } }),

	// Numbers.
	...edge("full", "max-sessions", [1, 2, 3], (sessions) => ({ rule: { maxSessions: 2 }, sessions })),
	only("full.auto", { sessions: 900 }),
	only("full.no-number", { rule: { maxSessions: null }, sessions: 900 }),
	...edge("ram.min-1", "min-ram-1", [1.9, 2, 2.1], (ramGb) => ({
		rule: { minRamGb: 1 },
		measured: { ramGb, ramTotalGb: 8 },
	})),
	...edge("ram.min-1.5", "min-ram-1.5", [2.4, 2.5, 2.6], (ramGb) => ({ measured: { ramGb } })),
	...edge(
		"ram.asked-5",
		"asked-ram",
		[6.4, 6.5, 6.6],
		(ramGb) => ({ measured: { ramGb } }),
		() => ({ wanted: { ramGb: 5 } }),
	),
	...edge("ram.promised", "promised-ram", [3.9, 4, 4.1], (promised) => ({ promised, measured: { ramGb: 6.5 } })),
	...edge("ram.fresh", "fresh-ram", [1, 2, 3], (fresh) => ({ fresh, measured: { ramGb: 4.5 } })),
	...edge(
		"ram.never-fits",
		"never-fits",
		[6.4, 6.5, 6.6],
		() => ({ measured: { ramGb: 8, ramTotalGb: 8 } }),
		(ramGb) => ({ wanted: { ramGb } }),
	),
	...edge(
		"ram.never-fits-silent",
		"never-fits",
		[6.4, 6.5, 6.6],
		() => ({ measured: null, ramTotalGb: 8 }),
		(ramGb) => ({ wanted: { ramGb } }),
	),
	only("ram.never-fits-size-unknown", { measured: null }, { wanted: { ramGb: 900 } }),
	only("ram.measured-size-first", { measured: { ramTotalGb: 16 }, ramTotalGb: 4 }, { wanted: { ramGb: 8 } }),
	only("ram.no-minimum", { rule: { minRamGb: null }, measured: { ramGb: 0 } }),
	only("ram.minimum-0", { rule: { minRamGb: 0 }, measured: { ramGb: 0 } }),
	only("ram.no-minimum-but-asked", { rule: { minRamGb: 0 }, measured: { ramGb: 0.5 } }, { wanted: { ramGb: 5 } }),
	only("ram.never-fits-is-only-of-what-was-asked", { measured: { ramGb: 2, ramTotalGb: 2 } }),
	only(
		"ram.never-fits-with-no-minimum",
		{ rule: { minRamGb: null }, measured: { ramGb: 8, ramTotalGb: 8 } },
		{ wanted: { ramGb: 8 } },
	),
	only("ram.asked-0", { measured: { ramGb: 1.5 } }, { wanted: { ramGb: 0 } }),
	only("ram.promised-more-than-there-is", { promised: 40, rule: { minRamGb: null } }),
	// Halves of a tenth, as each number rounds them.
	...[0.05, 0.15, 0.25, 0.35, 1.05, 1.15].map((promised) =>
		only(`ram.rounds.promised-${promised}`, { promised, measured: { ramGb: 2.5 } }),
	),
	only("ram.rounds.needed", { measured: { ramGb: 2.8 } }, { wanted: { ramGb: 1.25 } }),
	...edge("disk", "min-disk-3", [2.9, 3, 3.1], (diskGb) => ({ measured: { diskGb } })),
	only("disk.no-minimum", { rule: { minDiskGb: null }, measured: { diskGb: 0 } }),
	...edge("swap", "swap-50", [49, 50, 51], (swapUsedGb) => ({ measured: { ramGb: 4, swapTotalGb: 100, swapUsedGb } })),
	...edge("swap.rounds", "swap-50", [50.4, 50.5, 50.6], (swapUsedGb) => ({
		measured: { ramGb: 4, swapTotalGb: 100, swapUsedGb },
	})),
	...edge("swap.little-left", "swap-little-left-25", [3.9, 4, 4.1], (ramGb) => ({
		measured: { ramGb, swapTotalGb: 2, swapUsedGb: 2 },
	})),
	...edge("swap.own-most", "own-swap", [79, 80, 81], (swapUsedGb) => ({
		...{ most: { swapPercent: 80, cpuWaitPercent: 60 }, measured: { ramGb: 4, swapTotalGb: 100, swapUsedGb } },
	})),
	only("swap.not-looked-at", {
		most: { swapPercent: 0, cpuWaitPercent: 60 },
		measured: { ramGb: 3, swapTotalGb: 2, swapUsedGb: 2 },
	}),
	only("swap.brake-off-counts-all-the-same", {
		rule: { brake: false },
		measured: { ramGb: 3, swapTotalGb: 2, swapUsedGb: 2 },
	}),
	...edge("busy.cpu", "busy-cpu", [49, 50, 51], (cpuPercent) => ({
		busy: [{ cpuPercent: 50, ramGb: null }],
		measured: { cpuPercent },
	})),
	...edge("busy.ram", "busy-ram", [6.9, 7, 7.1], (ramGb) => ({
		busy: [{ cpuPercent: null, ramGb: 7 }],
		measured: { ramGb },
	})),
	...[
		["both", 62, 5.8],
		["only-cpu", 62, 9],
		["only-ram", 20, 5.8],
		["neither", 20, 9],
	].map(([name, cpuPercent, ramGb]) =>
		only(`busy.two.${name}`, { busy: [{ cpuPercent: 50, ramGb: 7 }], measured: { cpuPercent, ramGb } }),
	),
	only("busy.nothing-set", { busy: [{ cpuPercent: null, ramGb: null }], measured: { cpuPercent: 100 } }),
	only("busy.any-of-its-rules", {
		...{
			busy: [
				{ cpuPercent: 90, ramGb: null },
				{ cpuPercent: 50, ramGb: null },
			],
			measured: { cpuPercent: 62 },
		},
	}),
	only("busy.a-fresh-one-counts", {
		fresh: 1,
		busy: [{ cpuPercent: 50, ramGb: 7 }],
		measured: { cpuPercent: 40, ramGb: 7.5 },
	}),
	...edge("brake.wait", "cpu-wait-60", [59, 60, 61], (cpuWaitPercent) => ({ measured: { cpuWaitPercent } })),
	...edge("brake.load", "load-per-core-2", [1.9, 2, 2.1], (loadPerCore) => ({
		measured: { cpuWaitPercent: null, loadPerCore, cpuPercent: 100 },
	})),
	...edge("brake.own-most", "own-cpu-wait", [29, 30, 31], (cpuWaitPercent) => ({
		...{ most: { swapPercent: 50, cpuWaitPercent: 30 }, measured: { cpuWaitPercent } },
	})),
	only("brake.not-looked-at", { most: { swapPercent: 50, cpuWaitPercent: 0 }, measured: { cpuWaitPercent: 100 } }),
	only("brake.memory", { measured: { memoryPressure: true, ramGb: 4 } }),
	only("brake.off", { rule: { brake: false }, measured: { memoryPressure: true, cpuWaitPercent: 100, ramGb: 4 } }),
	...edge("cpu", "max-cpu", [49, 50, 51], (cpuPercent) => ({ rule: { maxCpuPercent: 50 }, measured: { cpuPercent } })),
	only("cpu.fresh-ones-count", { fresh: 2, rule: { maxCpuPercent: 59 } }),
	only("cpu.fresh-ones-up-to-100", { fresh: 9, rule: { maxCpuPercent: 99 } }),
	only("cpu.rounds", { fresh: 1, rule: { maxCpuPercent: 43 }, measured: { cores: 3, cpuPercent: 10.2 } }),

	// Which of those that can.
	several("order.priority", [
		machine("maquina-a", { rule: { priority: "last" }, measured: { cpuPercent: 0 } }),
		machine("maquina-b", { measured: { cpuPercent: 50 } }),
		machine("maquina-c", { rule: { priority: "high" }, measured: { cpuPercent: 90 } }),
		machine("maquina-d", { measured: { cpuPercent: 20 } }),
	]),
	several("order.least-full-by-ram", [
		machine("maquina-a", { measured: { cpuPercent: 0, ramGb: 3 } }),
		machine("maquina-b", { measured: { cpuPercent: 60 } }),
	]),
	several("order.least-full-by-places", [
		machine("maquina-a", { rule: { maxSessions: 4 }, sessions: 3 }),
		machine("maquina-b", { measured: { cpuPercent: 60 } }),
	]),
	several("order.least-full-by-wait", [
		machine("maquina-a", { measured: { cpuWaitPercent: 50 } }),
		machine("maquina-b", { sessions: 4 }),
	]),
	several("order.fresh-ones-count", [
		machine("maquina-a", { fresh: 2 }),
		machine("maquina-b", { measured: { cpuPercent: 30 } }),
	]),
	several("order.even-by-name", [machine("maquina-c"), machine("maquina-a"), machine("maquina-b")]),
	// By the units of UTF-16, not by the letters nor by the bytes of UTF-8.
	several(
		"order.even-by-name-units",
		["b", "B", "a", "ñ", "Z", "\u{1F600}", "\uFF21"].map((name, at) => machine(`maquina-${at}`, { name })),
	),
	several("order.discarded-as-given", [
		machine("maquina-c", { rule: { paused: true } }),
		machine("maquina-a", { measured: { ramGb: 1 } }),
		machine("maquina-b"),
		machine("maquina-d", { rule: { maxSessions: 1 }, sessions: 1 }),
	]),
	several("order.none", []),
	several("reason.only-of-its-priority", [
		machine("maquina-a", { rule: { priority: "high", maxSessions: 3 }, sessions: 1 }),
		machine("maquina-b"),
	]),
	several("reason.freest-of-its-priority", [machine("maquina-a"), machine("maquina-b"), machine("maquina-c")]),

	// What Pi wouldn't take as an input.
	...Object.entries({
		"role-unknown": { wanted: { role: "captain" } },
		"complexity-unknown": { wanted: { complexity: "huge" } },
		"repo-too-short": { wanted: { repo: "a" } },
		"ram-below-0": { wanted: { ramGb: -1 } },
		"field-unknown": { wanted: { rol: "worker" } },
		"config-without-repos": { config: { repos: undefined } },
	}).map(([name, asked]) => only(`invalid.${name}`, {}, asked)),
	...Object.entries({
		"max-sessions-0": { rule: { maxSessions: 0 } },
		"max-sessions-half": { rule: { maxSessions: 1.5 } },
		"max-cpu-0": { rule: { maxCpuPercent: 0 } },
		"max-cpu-101": { rule: { maxCpuPercent: 101 } },
		"min-ram-below-0": { rule: { minRamGb: -0.1 } },
		"priority-unknown": { rule: { priority: "first" } },
		"receives-unknown": { rule: { receives: "yes" } },
		"measure-as-text": { measured: { ramGb: "12" } },
		"measure-missing": { measured: { cores: undefined } },
		"no-id": { ids: [] },
		"busy-cpu-0": { busy: [{ cpuPercent: 0, ramGb: null }] },
	}).map(([name, one]) => only(`invalid.${name}`, one)),

	// A person's session, never refused but by a rule.
	...Object.entries({
		"the-best": [machine("maquina-a", { measured: { cpuPercent: 50 } }), machine("maquina-b")],
		"the-best-by-its-priority": [
			machine("maquina-a", { rule: { priority: "high" }, measured: { cpuPercent: 90 } }),
			machine("maquina-b"),
		],
		"a-full-one": [
			machine("maquina-a", {
				...{ rule: { maxSessions: 1, maxCpuPercent: 5 }, sessions: 1 },
				measured: {
					ramGb: 0.1,
					cpuPercent: 99,
					cpuWaitPercent: 99,
					memoryPressure: true,
					swapTotalGb: 1,
					swapUsedGb: 1,
				},
			}),
		],
		"the-least-full": [
			machine("maquina-a", { measured: { ramGb: 1 } }),
			machine("maquina-b", { measured: { ramGb: 2 } }),
			machine("maquina-c", { measured: { ramGb: 0.5 } }),
		],
		// Their priority counts for nothing once none has room.
		"the-least-full-whatever-its-priority": [
			machine("maquina-a", { rule: { priority: "high" }, measured: { ramGb: 1 } }),
			machine("maquina-b", { rule: { priority: "last" }, measured: { ramGb: 2 } }),
		],
		"even-as-given": [
			machine("maquina-b", { measured: { ramGb: 1 } }),
			machine("maquina-a", { measured: { ramGb: 1 } }),
		],
		"not-a-busy-one": [machine("maquina-a", { busy: [{ cpuPercent: 5, ramGb: null }] })],
		"not-one-without-disk": [machine("maquina-a", { measured: { diskGb: 1 } })],
		"not-a-silent-one": [machine("maquina-a", { measured: null })],
		"not-one-kept": [machine("maquina-a", { held: "kept for one that has waited long" })],
		"not-one-out": [
			machine("maquina-a", { rule: { paused: true } }),
			machine("maquina-b", { rule: { receives: "never" } }),
		],
		none: [],
	}).map(([name, machines]) => ({ id: `anyway.${name}`, fn: "choose.anyway", input: { config: CONFIG, machines } })),

	...Object.entries({
		"by-cpu": { measured: { cpuPercent: 80 } },
		"by-cpu-with-fresh": { fresh: 1, measured: { cpuPercent: 30, cores: 3 } },
		"by-cpu-up-to-1": { fresh: 9 },
		"by-wait": { measured: { cpuWaitPercent: 45 } },
		"by-wait-over-1": { measured: { cpuWaitPercent: 90 } },
		"by-own-wait": { most: { swapPercent: 50, cpuWaitPercent: 90 }, measured: { cpuWaitPercent: 45 } },
		"by-load": { measured: { cpuWaitPercent: null, loadPerCore: 1.5 } },
		"by-ram": { measured: { ramGb: 1.2 } },
		"by-ram-with-promised": { promised: 7.7 },
		"by-ram-size-0": { measured: { ramTotalGb: 0, ramGb: 0 } },
		"by-places": { rule: { maxSessions: 3 }, sessions: 2 },
		"by-places-over-1": { rule: { maxSessions: 3 }, sessions: 4 },
		"no-number-of-places": { sessions: 90 },
		silent: { measured: null },
	}).map(([name, one]) => ({
		id: `fullness.${name}`,
		fn: "choose.fullness",
		input: { machine: machine("maquina-a", one) },
	})),

	...["worker", "verifier", "validation", "architect", undefined].map((role) => ({
		...{ id: `takes-place.${role ?? "no-role"}`, fn: "choose.takesPlace", input: { role } },
	})),
	{ id: "fullness.invalid", fn: "choose.fullness", input: { machine: { rule: RULE, measured: MEASURED } } },
];
