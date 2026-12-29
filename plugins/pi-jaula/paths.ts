// Every way a session has to a machine, as it was read in the code of Pi and of the plugins of this repository, and
// whether it goes through the cage. `test/paths.test.ts` looks for the names below in every plugin there is: one that
// uses them and isn't here, or isn't as it was, fails the test until somebody reads it. At run time, a plugin nobody read
// is told on the page.

/** What gives code a machine, or this one. Whoever imports none of these can only ask others. */
export const DOORS = [
	"reachMachine",
	"MachineConnections",
	"MachineHosts",
	"MachineEnvs",
	"MachineProcesses",
	"MachineFetches",
	"MachineUploads",
	"machineScratch",
	"machineHome",
	"machineFetch",
	"placedLocation",
	"node:child_process",
	"node:fs",
	"openProcess",
	"openTerminal",
	"NodeExecutionEnv",
	"LocalExecutionEnv",
	"createCodingTools",
	"ForwardCarriers",
] as const;
export type Door = (typeof DOORS)[number];

/**
 * - `caged`: it works on the machine of the session's conversation, so inside its cage.
 * - `people`: only a person's act or Pi's own work leads there; no agent asks for it.
 * - `pi`: it stays in Pi's own folders on the machine Pi runs on.
 * - `none`: it uses the name for something else, or only lends it to others.
 * - `open`: an agent can reach a machine through it without the cage. Told on the page (`HOLES`).
 */
export type How = "caged" | "people" | "pi" | "none" | "open";
export type Read = { readonly how: How; readonly why: string; readonly doors: readonly Door[] };

/** Pi's own plugins, by folder. */
export const PI: Readonly<Record<string, Read>> = {};
/** This repository's, by folder. */
export const OURS: Readonly<Record<string, Read>> = {};

/** The plugins of `all` that neither Pi brings nor this repository has: nobody read them here. */
export function unknownPlugins(all: readonly { name: string; title: string }[]): string[] {
	return all.filter(({ name }) => !name.startsWith("pi.") && !name.startsWith("ram4.")).map(({ title }) => title);
}
