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

/**
 * The tools of a shut-in session's agents, by name, and why none of them leaves the cage. `test/pi.test.ts` asks a real
 * agent for its tools: one that no line here takes fails it.
 */
export const ROADS: readonly { readonly tools: RegExp; readonly how: How; readonly why: string }[] = [
	{ tools: /^(bash|read|write|edit)$/, how: "caged", why: "they work in the conversation's environment" },
	{ tools: /^ask_to_open$/, how: "none", why: "asks a person" },
	{ tools: /^pi__terminals__tools__/, how: "caged", why: "only on the machine of the conversation, through the cage's own host" },
	{ tools: /^pi__ports__forwards__/, how: "caged", why: "forwards the machine's ports; not those closed to the session" },
	{ tools: /^pi__vcs__tools__/, how: "caged", why: "comments; reads files through the session's machine" },
	{ tools: /^pi__model_tools__tools__/, how: "caged", why: "saves images in the uploads folder, inside" },
	{ tools: /^pi__subagents__tools__/, how: "caged", why: "one goes only where the session's agents may work" },
	{ tools: /^pi__sessions__(session|defaults)__/, how: "caged", why: "moves only where the session's agents may work; a session it opens inherits" },
	{ tools: /^pi__(control|docs)__/, how: "none", why: "what touches Pi's machine needs Work on This device, which is closed" },
	{ tools: /^pi__mcp__/, how: "none", why: "a server with a program needs Work on This device; those of mcp.json start inside" },
	{ tools: /^pi__things__workspace__/, how: "none", why: "roles, places and requests: none gives itself a machine" },
	{ tools: /^pi__agent_to_agent__messages__/, how: "open", why: "another session's agent may do what it is asked" },
	{ tools: /^pi__(context|harness|html_widgets|markdown_documents|canvas|prompt|providers|tools|public_address|coding)__/, how: "none", why: "Pi's own data" },
];
