import { edges, OTRO, TIENDA } from "./base.mjs";

const text = (value) => (typeof value === "string" ? value : JSON.stringify(value));
const parse = (id, value) => ({ id: `dispatch.parse.${id}`, fn: "dispatch.parse", input: { text: text(value) } });
const edge = (id, rule, values, file) =>
	edges(`dispatch.parse.${id}`, "dispatch.parse", rule, values, (value) => ({ text: text(file(value)) }));
const A = { roles: ["worker", "verifier"] };
const file = (more = {}, one = A) => ({ machines: { "maquina-a": one }, ...more });
const own = (more) => file({}, { ...A, ...more });

const FULL = {
	machines: {
		"maquina-b": { roles: ["captain", "worker"], maxSessions: 4, minFree: { ramGb: 2 }, max: { swapPercent: 80 } },
		"maquina-a": { roles: ["verifier"], minFree: { diskGb: 10 }, max: { cpuWaitPercent: 0 } },
		"maquina-c": { roles: ["captain"] },
		"maquina-d": { roles: ["validation"] },
	},
	...{ minFree: { ramGb: 4, diskGb: 5 }, max: { swapPercent: 40, cpuWaitPercent: 70 } },
	...{ queue: { hours: 12, pauseSeconds: 30 }, verifier: { separateMachine: true } },
	repos: { [TIENDA]: { "maquina-b": "high", "maquina-a": "low" }, "*/*": { "maquina-a": "medium" } },
};

/** One of every mistake that can go beside the others. */
const ALL_WRONG = {
	turno: 1,
	machines: {
		Maquina_A: { roles: ["worker"] },
		"maquina-b": { roles: [], maxSessions: 0, extra: true },
		"maquina-c": { roles: ["captain"], maxSessions: 2 },
		"maquina-d": { roles: ["jefe"], maxSessions: 1.5, minFree: { ramGb: -1, cpu: 1 }, max: { swapPercent: 101 } },
		"maquina-e": 7,
	},
	minFree: { ramGb: "4", diskGb: null },
	max: { swapPercent: -1, cpuWaitPercent: 100.1 },
	queue: { hours: 0, pauseSeconds: -1, minutes: 5 },
	verifier: { separateMachine: "si", otra: 1 },
	repos: {
		"sin-barra": { "maquina-b": "low" },
		[TIENDA]: {},
		"Acme/Tienda": { "maquina-z": "high", "maquina-c": "low", "maquina-b": "altísima" },
		[OTRO]: "maquina-b",
	},
};

export default [
	parse("full", FULL),
	parse("least", file()),
	{ id: "dispatch.view.full", fn: "dispatch.view", input: { text: text(FULL) } },
	{ id: "dispatch.view.wrong", fn: "dispatch.view", input: { text: "{}" } },
	{ id: "dispatch.view.least", fn: "dispatch.view", input: { text: text(file()) } },
	parse("all-wrong", ALL_WRONG),

	// What isn't the file at all.
	...Object.entries({
		empty: "",
		"half-written": '{"machines":{"maquina-a":',
		"one-comma-more": '{"machines":{},}',
		"with-comments": '// las máquinas\n{"machines":{}}',
		"with-byte-mark": `\uFEFF${text(file())}`,
		"spaces-around": `\n\t ${text(file())} \n`,
		null: "null",
		list: "[]",
		number: "7",
		text: '"maquina-a"',
		"no-keys": "{}",
	}).map(([name, value]) => parse(`shape.${name}`, value)),
	// The last of two alike is the one that counts.
	parse("shape.key-twice", '{"machines":{"maquina-a":{"roles":["worker"]},"maquina-a":{"roles":["verifier"]}}}'),
	...[
		...["machines", "minFree", "max", "queue", "verifier", "repos"].flatMap((key) =>
			[null, [], 7, "x"].map((value) => [
				`${key}.${JSON.stringify(value).replaceAll('"', "")}`,
				file({ [key]: value }),
			]),
		),
		["machines.none", { machines: {} }],
		["unknown-key", file({ machine: {} })],
		["unknown-key-in-queue", file({ queue: { hour: 1 } })],
	].map(([name, value]) => parse(`shape.${name}`, value)),

	// A machine.
	...[
		"a",
		"0",
		"9",
		"10",
		"a9",
		"z0",
		"maquina-a-",
		"-maquina",
		"Maquina",
		"maquina_a",
		"maquina.a",
		"maquina a",
		"ñ",
		"",
	].map((name) => parse(`name.${name.replaceAll(" ", "~") || "empty"}`, { machines: { [name]: A } })),
	...Object.entries({
		missing: undefined,
		null: null,
		empty: [],
		"as-text": "worker",
		unknown: ["worker", "architect"],
		twice: ["worker", "worker"],
		all: ["captain", "worker", "verifier", "validation"],
		"not-text": [1],
	}).map(([name, roles]) => parse(`roles.${name}`, file({}, { roles }))),
	...edge("max-sessions", "file-max-sessions", [0, 1, 2], (maxSessions) => own({ maxSessions })),
	...Object.entries({ half: 1.5, "below-0": -1, "as-text": "3", null: null, "2.0": 2 }).map(([name, maxSessions]) =>
		parse(`max-sessions.${name}`, own({ maxSessions })),
	),
	...["captain", "validation", "worker", "verifier"].map((role) =>
		parse(`max-sessions.only-${role}`, file({}, { roles: [role], maxSessions: 2 })),
	),
	parse("max-sessions.wrong-and-of-no-role", file({}, { roles: ["captain"], maxSessions: 0 })),
	parse("machine.unknown-key", own({ maxsessions: 2 })),
	parse("machine.null", file({}, null)),

	// Numbers.
	...edge("min-free.ram", "file-min-free", [-0.1, 0, 0.1], (ramGb) => file({ minFree: { ramGb } })),
	...edge("min-free.own-disk", "file-min-free", [-0.1, 0, 0.1], (diskGb) => own({ minFree: { diskGb } })),
	...edge("max.swap-least", "file-max-0", [-0.1, 0, 0.1], (swapPercent) => file({ max: { swapPercent } })),
	...edge("max.swap-most", "file-max-100", [99.9, 100, 100.1], (swapPercent) => file({ max: { swapPercent } })),
	...edge("max.own-wait-most", "file-max-100", [99.9, 100, 100.1], (cpuWaitPercent) =>
		own({ max: { cpuWaitPercent } }),
	),
	...edge("queue.hours", "file-queue-hours", [-0.1, 0, 0.1], (hours) => file({ queue: { hours } })),
	...edge("queue.pause", "file-queue-pause", [-1, 0, 1], (pauseSeconds) => file({ queue: { pauseSeconds } })),
	...[null, "4", true, [4]].map((ramGb) =>
		parse(`min-free.ram.${JSON.stringify(ramGb).replaceAll('"', "~")}`, file({ minFree: { ramGb } })),
	),
	parse("min-free.own-over-the-files", { ...own({ minFree: { ramGb: 2 } }), minFree: { ramGb: 6, diskGb: 7 } }),
	parse("max.own-over-the-files", {
		...own({ max: { swapPercent: 90 } }),
		max: { swapPercent: 10, cpuWaitPercent: 20 },
	}),
	parse("max.infinite", '{"machines":{"maquina-a":{"roles":["worker"]}},"max":{"swapPercent":1e400}}'),

	// The verifier.
	...[true, false, null, "true", 1].map((separateMachine) =>
		parse(
			`verifier.${JSON.stringify(separateMachine).replaceAll('"', "~")}`,
			file({ verifier: { separateMachine } }),
		),
	),
	parse("verifier.unknown-key", file({ verifier: { separate: true } })),

	// Repositories.
	...[
		"acme/tienda",
		"Acme/Tienda.js",
		"acme.sa/tienda",
		"ac-me/t_i.en-da",
		"_acme/9",
		"acme",
		"acme/",
		"/tienda",
		"acme/a/b",
		"acme/ti enda",
		"acme/ñ",
		"*/*",
		"acme/*",
		"*",
	].map((repo) =>
		parse(
			`repo.${repo.replaceAll("/", "~").replaceAll(" ", "_")}`,
			file({ repos: { [repo]: { "maquina-a": "low" } } }),
		),
	),
	parse("repo.twice", file({ repos: { [TIENDA]: { "maquina-a": "low" }, "ACME/TIENDA": { "maquina-a": "high" } } })),
	parse("repo.empty", file({ repos: { [TIENDA]: {} } })),
	parse("repo.not-an-object", file({ repos: { [TIENDA]: "maquina-a" } })),
	parse("repo.machine-unknown", file({ repos: { [TIENDA]: { "maquina-z": "low" } } })),
	parse("repo.machine-in-another-case", file({ repos: { [TIENDA]: { "Maquina-A": "low" } } })),
	parse("repo.only-a-captains", file({ repos: { [TIENDA]: { "maquina-a": "low" } } }, { roles: ["captain"] })),
	parse(
		"repo.a-captains-too",
		file({ repos: { [TIENDA]: { "maquina-a": "low" } } }, { roles: ["captain", "worker"] }),
	),
	parse("repo.of-a-machine-with-no-roles", file({ repos: { [TIENDA]: { "maquina-a": "low" } } }, {})),
	parse("repo.of-a-machine-with-wrong-roles", file({ repos: { [TIENDA]: { "maquina-a": "low" } } }, { roles: [] })),
	...["medium", "high", "LOW", "", null, 1].map((most) =>
		parse(
			`repo.up-to.${JSON.stringify(most).replaceAll('"', "~")}`,
			file({ repos: { [TIENDA]: { "maquina-a": most } } }),
		),
	),

	// Where it is.
	...Object.entries({
		usual: {},
		named: { RSTACK_DISPATCH: "/etc/dispatch.json" },
		"named-from-home": { RSTACK_DISPATCH: "~/otro.json" },
		"named-tilde-alone": { RSTACK_DISPATCH: "~" },
		"named-of-another": { RSTACK_DISPATCH: "~otra/otro.json" },
		"named-tilde-inside": { RSTACK_DISPATCH: "/a/~/otro.json" },
		"named-empty": { RSTACK_DISPATCH: "" },
		"named-relative": { RSTACK_DISPATCH: "otro.json" },
	}).map(([name, env]) => ({ id: `dispatch.path.${name}`, fn: "dispatch.path", input: { home: "/casa", env } })),

	// What is kept of it as it changes: the last that was valid.
	...Object.entries({
		"never-there": [{ text: null }],
		"never-there-but-named": [{ text: null, named: true }],
		"valid-broken-gone-back": [{ text: text(file()) }, { text: "{" }, { text: null }, { text: text(FULL) }],
		"never-valid": [{ text: "{" }, { text: '{"machines":{}}' }, { text: null }],
		"valid-gone": [{ text: text(file()) }, { text: null }],
		"another-valid-one": [{ text: text(FULL) }, { text: text(file()) }],
	}).map(([name, reads]) => ({ id: `dispatch.file.${name}`, fn: "dispatch.file", input: { reads } })),
];
