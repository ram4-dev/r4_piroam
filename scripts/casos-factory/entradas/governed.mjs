import { CONFIG, edges, OTRO, RULE, TIENDA } from "./base.mjs";

/** A machine of rstack's file, and the file, as `dispatch.view` answers them. */
const named = (name, changes = {}) => ({
	...{ name, roles: ["worker", "verifier"], maxSessions: null, minRamGb: null, minDiskGb: 3 },
	...{ most: { swapPercent: 50, cpuWaitPercent: 60 }, ...changes },
});
const file = (machines, { status = "ok", problem = null, ...more } = {}) => ({
	...{ path: "/dispatch.json", status, problem },
	dispatch: {
		...{ machines, queue: { hours: 24, pauseSeconds: 60 }, minRamGb: null, minDiskGb: 3 },
		...{ separateMachine: false, repos: [], ...more },
	},
});
const ROWS = [
	{ machine: "id-1", name: "maquina-a" },
	{ machine: "id-2", name: "maquina-b" },
];
const OFF = { ...RULE, receives: "off" };
const of = (id, { config = {}, file = null, rows = ROWS, ramTotalGb = {} }) => ({
	...{ id: `governed.${id}`, fn: "governed.governed" },
	input: { config: { ...CONFIG, ...config }, file, rows, ramTotalGb },
});
const rows = (...names) => names.map((name, at) => ({ machine: `id-${at + 1}`, name }));

export default [
	of("no-file", { config: { machines: { "id-1": RULE }, repos: [{ repo: OTRO, machines: { "id-1": "low" } }] } }),
	of("never-valid", {
		config: {
			machines: { "id-1": { ...RULE, maxSessions: 2, paused: true }, "id-2": { ...RULE, receives: "never" } },
			separateVerifier: true,
			repos: [{ repo: OTRO, machines: { "id-1": "low" } }],
		},
		file: { path: "/dispatch.json", status: "invalid", problem: "  - not JSON", dispatch: null },
	}),
	// Broken or gone, what it said last holds.
	...["invalid", "missing"].map((status) =>
		of(`last-valid.${status}`, { file: file([named("maquina-a")], { status, problem: "x" }) }),
	),
	of("both-named", { file: file([named("maquina-a"), named("maquina-b")]) }),
	of("one-not-named", { config: { machines: { "id-1": RULE, "id-2": RULE } }, file: file([named("maquina-a")]) }),
	of("one-that-pi-lacks", { file: file([named("maquina-z"), named("maquina-a"), named("maquina-y")]) }),
	of("a-persons-never-stays", {
		config: { machines: { "id-1": { ...RULE, receives: "never" } } },
		file: file([named("maquina-a")]),
	}),
	of("a-persons-never-stays-out-of-it", {
		config: { machines: { "id-2": { ...RULE, receives: "never" } } },
		file: file([named("maquina-a")]),
	}),
	of("what-the-file-lacks-stays", {
		config: {
			machines: {
				"id-1": { ...OFF, priority: "high", paused: true, maxCpuPercent: 70, brake: false, maxSessions: 1 },
			},
		},
		file: file([named("maquina-a", { maxSessions: 4, minRamGb: 0, minDiskGb: 9 })]),
	}),
	...[["captain"], ["captain", "worker"], ["validation"], ["validation", "verifier", "worker"], []].map((roles) =>
		of(`roles.${roles.join("-") || "none"}`, { file: file([named("maquina-a", { roles })]) }),
	),
	...edges("governed.ram-by-size", "governed.governed", "min-ram-size-8", [7.9, 8, 8.1], (ram) => ({
		...{ config: CONFIG, file: file([named("maquina-a")]), rows: ROWS, ramTotalGb: { "id-1": ram } },
	})),
	of("ram-the-file-says", { file: file([named("maquina-a", { minRamGb: 4 })]), ramTotalGb: { "id-1": 8 } }),
	of("own-most", {
		file: file([named("maquina-a", { most: { swapPercent: 80, cpuWaitPercent: 0 } }), named("maquina-b")]),
	}),
	// By name: case and accents don't count; one two machines have is nobody's.
	of("name.folded", { file: file([named("maquina-a"), named("maquina-b")]), rows: rows("MÁQUINA-A", "Máquina-B") }),
	of("name.twice", { file: file([named("maquina-a")]), rows: rows("maquina-a", "Maquina-A", "maquina-b") }),
	of("name.with-spaces", { file: file([named("maquina-a")]), rows: rows("maquina a", " maquina-a") }),
	of("name.wide-letters", { file: file([named("maquina-a")]), rows: rows("ｍａｑｕｉｎａ-a") }),
	of("no-rows", { file: file([named("maquina-a")]), rows: [] }),
	of("repos", {
		config: { repos: [{ repo: OTRO, machines: { "id-1": "low" } }] },
		file: file([named("maquina-a"), named("maquina-b")], {
			separateMachine: true,
			repos: [
				{ repo: TIENDA, machines: { "maquina-a": "high", "maquina-b": "low" } },
				{ repo: "*/*", machines: { "maquina-b": "medium" } },
			],
		}),
	}),
	// It is left with no machine, not without its exception.
	of("repos.of-a-machine-pi-lacks", {
		file: file([named("maquina-a"), named("maquina-z")], {
			repos: [{ repo: TIENDA, machines: { "maquina-z": "high" } }],
		}),
	}),
	of("invalid.role", { file: file([named("maquina-a", { roles: ["jefe"] })]) }),
	of("invalid.status", { file: file([], { status: "broken" }) }),
	of("invalid.most-missing", { file: file([named("maquina-a", { most: undefined })]) }),
	of("invalid.max-sessions-half", { file: file([named("maquina-a", { maxSessions: 1.5 })]) }),
	of("invalid.ram-as-text", { ramTotalGb: { "id-1": "8" } }),
];
