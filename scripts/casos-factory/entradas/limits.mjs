import { CONFIG, edges, MEASURED, RULE } from "./base.mjs";

const of = (fn, id, input) => ({ id: `${fn}.${id}`, fn, input });
const measured = (changes, most) => ({ measured: { ...MEASURED, ...changes }, most });
const { brake: _brake, ...V1 } = { ...RULE, receives: "off", maxSessions: 2 };

export default [
	of("limits.constants", "all", {}),
	...[1, 7, 1000, "auto", null].map((maxSessions) => of("limits.limitOf", String(maxSessions), { maxSessions })),
	of("limits.limitOf", "invalid", { maxSessions: "all" }),
	...["limits.usualMinRam", "limits.newMachine"].flatMap((fn) => [
		...edges(fn, fn, "min-ram-size-8", [7.9, 8, 8.1], (ramTotalGb) => ({ ramTotalGb })),
		of(fn, "size-0", { ramTotalGb: 0 }),
		of(fn, "size-unknown", {}),
		of(fn, "invalid", { ramTotalGb: "8" }),
	]),

	...edges("limits.cpuStrain.wait", "limits.cpuStrain", "cpu-wait-60", [59, 60, 61], (cpuWaitPercent) =>
		measured({ cpuWaitPercent }),
	),
	...edges("limits.cpuStrain.load", "limits.cpuStrain", "load-per-core-2", [1.9, 2, 2.1], (loadPerCore) =>
		measured({ loadPerCore, cpuWaitPercent: null }),
	),
	of("limits.cpuStrain", "own-most", measured({ cpuWaitPercent: 20 }, { swapPercent: 50, cpuWaitPercent: 80 })),
	of("limits.cpuStrain", "not-looked-at", measured({ cpuWaitPercent: 99 }, { swapPercent: 50, cpuWaitPercent: 0 })),
	// The system that doesn't tell the wait goes by its load, whatever the file says.
	of(
		"limits.cpuStrain",
		"not-looked-at-by-load",
		measured({ cpuWaitPercent: null, loadPerCore: 3 }, { swapPercent: 50, cpuWaitPercent: 0 }),
	),
	of("limits.cpuStrain", "nothing", measured({})),

	...edges("limits.swapping.percent", "limits.swapping", "swap-50", [49, 50, 51], (swapUsedGb) =>
		measured({ ramGb: 4, swapTotalGb: 100, swapUsedGb }),
	),
	...edges("limits.swapping.little-left", "limits.swapping", "swap-little-left-25", [3.9, 4, 4.1], (ramGb) =>
		measured({ ramGb, swapTotalGb: 2, swapUsedGb: 2 }),
	),
	of("limits.swapping", "no-swap", measured({ ramGb: 1 })),
	of("limits.swapping", "grows-by-itself", measured({ ramGb: 1, swapUsedGb: 9 })),
	of(
		"limits.swapping",
		"not-looked-at",
		measured({ ramGb: 1, swapTotalGb: 2, swapUsedGb: 2 }, { swapPercent: 0, cpuWaitPercent: 60 }),
	),
	of(
		"limits.swapping",
		"up-to-100",
		measured({ ramGb: 1, swapTotalGb: 2, swapUsedGb: 2 }, { swapPercent: 100, cpuWaitPercent: 60 }),
	),
	of("limits.swapping", "thirds", measured({ ramGb: 1, swapTotalGb: 3, swapUsedGb: 2 })),

	...edges("limits.braked.wait", "limits.braked", "cpu-wait-60", [59.9, 60, 60.1], (cpuWaitPercent) =>
		measured({ cpuWaitPercent }),
	),
	...edges("limits.braked.load", "limits.braked", "load-per-core-2", [1.9, 2, 2.1], (loadPerCore) =>
		measured({ loadPerCore, cpuWaitPercent: null }),
	),
	of("limits.braked", "memory", measured({ memoryPressure: true, ramGb: 0.4 })),
	of("limits.braked", "memory-first", measured({ memoryPressure: true, cpuWaitPercent: 90 })),
	of("limits.braked", "rounds-what-it-says", measured({ cpuWaitPercent: 82.5 })),
	of("limits.braked", "not-looked-at", measured({ cpuWaitPercent: 100 }, { swapPercent: 50, cpuWaitPercent: 0 })),
	of("limits.braked", "nothing", measured({})),

	...Object.entries({
		untouched: V1,
		"let-in": { ...V1, receives: "on" },
		paused: { ...V1, paused: true },
		"another-priority": { ...V1, priority: "high" },
		"another-limit": { ...V1, maxSessions: 1 },
		"no-limit": { ...V1, maxSessions: null },
		"another-ram": { ...V1, minRamGb: 1 },
		"another-disk": { ...V1, minDiskGb: 4 },
		"a-cpu": { ...V1, maxCpuPercent: 80 },
		"fewer-roles": { ...V1, roles: ["worker"] },
	}).map(([name, rule]) => of("limits.fromV1", name, { config: { ...CONFIG, machines: { "maquina-a": rule } } })),
	of("limits.fromV1", "no-machines", { config: CONFIG }),
	of("limits.fromV1", "invalid", { config: { ...CONFIG, machines: { "maquina-a": { ...V1, brake: true } } } }),
	...["auto", null, 3].map((maxSessions) =>
		of("limits.configToV1", String(maxSessions), {
			config: { ...CONFIG, machines: { "maquina-a": { ...RULE, maxSessions } } },
		}),
	),
];
