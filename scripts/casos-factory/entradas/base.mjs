// What the inputs are made of. All of it is made up: no machine, repository or session here exists.

export const [SECOND, MINUTE, HOUR] = [1_000, 60_000, 3_600_000];
export const [TIENDA, OTRO] = ["acme/tienda", "acme/otro"];

/** What people set for a machine let in. */
export const RULE = {
	...{ receives: "on", paused: false, priority: "normal", maxSessions: "auto", brake: true },
	...{ roles: ["worker", "verifier", "validation"], minRamGb: 1.5, minDiskGb: 3, maxCpuPercent: null },
};
/** A machine with room for everything. */
export const MEASURED = {
	...{ cores: 4, cpuPercent: 10, ramGb: 12, ramTotalGb: 16, swapUsedGb: 0, swapTotalGb: 0, diskGb: 100 },
	...{ memoryPressure: false, loadPerCore: 0, cpuWaitPercent: 0, promisedGb: 0 },
};
export const CONFIG = { machines: {}, separateVerifier: false, repos: [] };

/** A machine as the choice takes it; `rule` and `measured` change only what they name. */
export const machine = (id, { rule = {}, measured = {}, ...rest } = {}) => ({
	...{ ids: [id], name: id, rule: { ...RULE, ...rule }, busy: [], barred: null, changed: false, access: true },
	...{ measured: measured === null ? null : { ...MEASURED, ...measured }, problem: null },
	...{ sessions: 0, fresh: 0, promised: 0, ...rest },
});

/** Three cases of one rule: with the number itself, one less and one more. */
export const edges = (id, fn, rule, [below, at, above], input) =>
	Object.entries({ below, at, above }).map(([edge, value]) => ({
		...{ id: `${id}.${edge}`, fn, rule, edge },
		input: input(value),
	}));
