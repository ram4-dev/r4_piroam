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
	"new Connection",
	"piEnvDaemons",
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
export const PI: Readonly<Record<string, Read>> = {
	backup: {
		how: "people",
		why: "copies Pi to a folder a person chose",
		doors: ["reachMachine", "MachineConnections", "node:fs", "NodeExecutionEnv"],
	},
	coding: {
		how: "people",
		why: "a project's folder, placed when a person or an agent that may use the machine makes it",
		doors: ["placedLocation"],
	},
	debug: {
		how: "pi",
		why: "reads the session's own files in Pi's data",
		doors: ["node:fs"],
	},
	environments: {
		how: "none",
		why: "lends the machines to the others, and asks for Work at each use",
		doors: [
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
			"piEnvDaemons",
		],
	},
	files: {
		how: "people",
		why: "a person's files, uploads and previews; in a cage's session, through the cage",
		doors: ["reachMachine", "MachineConnections"],
	},
	harness: {
		how: "none",
		why: "gives the coding tools their environment",
		doors: ["createCodingTools"],
	},
	"html-widgets": {
		how: "pi",
		why: "builds its own bridge",
		doors: ["node:child_process", "node:fs"],
	},
	mcp: {
		how: "caged",
		why: "mcp.json's servers start where the conversation works; one with a program on Pi's machine needs Work there",
		doors: ["MachineConnections", "MachineProcesses", "MachineFetches", "machineFetch", "placedLocation"],
	},
	"model-tools": {
		how: "caged",
		why: "saves images in the uploads folder of the conversation's machine",
		doors: ["MachineUploads"],
	},
	ports: {
		how: "caged",
		why: "forwards the ports of the conversation's machine, by `ForwardCarriers`: a cage's refuses the closed ones",
		doors: ["ForwardCarriers"],
	},
	prompt: {
		how: "caged",
		why: "reads AGENTS.md and skills where the conversation works; Pi's own on its machine",
		doors: ["MachineConnections", "NodeExecutionEnv"],
	},
	providers: {
		how: "pi",
		why: "its catalog of models",
		doors: ["node:fs"],
	},
	radius: {
		how: "none",
		why: "lends its machines; its own program runs with fixed arguments",
		doors: [
			"MachineConnections",
			"MachineHosts",
			"MachineEnvs",
			"node:child_process",
			"node:fs",
			"openProcess",
			"ForwardCarriers",
			"new Connection",
			"piEnvDaemons",
		],
	},
	runner: {
		how: "pi",
		why: "starts the sessions' workers",
		doors: ["node:child_process", "node:fs"],
	},
	search: {
		how: "pi",
		why: "its index",
		doors: ["node:fs"],
	},
	secrets: {
		how: "pi",
		why: "the vault",
		doors: ["node:child_process", "node:fs"],
	},
	sessions: {
		how: "caged",
		why: "places a folder only where the session's agents may work",
		doors: ["machineScratch", "placedLocation"],
	},
	"shell-env": {
		how: "pi",
		why: "the login shell's variables on Pi's machine",
		doors: ["node:child_process", "node:fs"],
	},
	ssh: {
		how: "none",
		why: "lends its machines; ssh runs with fixed arguments",
		doors: ["MachineHosts", "MachineEnvs", "node:child_process", "node:fs", "openProcess", "piEnvDaemons"],
	},
	terminals: {
		how: "caged",
		why: "on the machine of one of the session's conversations, through the cage's own host",
		doors: ["reachMachine", "MachineConnections", "node:fs", "openTerminal"],
	},
	tools: {
		how: "caged",
		why: "bash, read, write and edit work in the conversation's environment",
		doors: ["createCodingTools"],
	},
	translations: {
		how: "none",
		why: "a script for its authors, and a word that is the same",
		doors: ["node:child_process", "openTerminal"],
	},
	vcs: {
		how: "caged",
		why: "the changes of the conversation's folder, read through its machine",
		doors: ["reachMachine", "MachineConnections"],
	},
};
/** This repository's, by folder. */
export const OURS: Readonly<Record<string, Read>> = {
	"pi-antigravity": {
		how: "caged",
		why: "Claude Code, Codex and the others start by `MachineProcesses` where the conversation works; asking which are installed runs fixed commands",
		doors: ["reachMachine", "MachineConnections", "MachineProcesses", "node:child_process", "node:fs"],
	},
	"pi-automations": {
		how: "pi",
		why: "which Pi this is, and how much memory is left",
		doors: ["node:child_process", "node:fs"],
	},
	"pi-balancer": {
		how: "people",
		why: "measures machines with fixed commands, makes the worktree of a new session before its agents work, and opens sessions where whoever asks may",
		doors: ["reachMachine", "MachineConnections", "placedLocation", "node:fs"],
	},
	"pi-battle": {
		how: "pi",
		why: "its own data",
		doors: ["node:fs"],
	},
	"pi-captains": {
		how: "open",
		why: "a collie opens sessions on the machines its person may use, also from inside a cage; its own files are in Pi's data",
		doors: ["reachMachine", "MachineConnections", "placedLocation", "node:fs"],
	},
	"pi-cleanup": {
		how: "people",
		why: "looks at finished sessions' folders with fixed commands that only read, for its owner's page; asks GitHub with this machine's gh",
		doors: ["reachMachine", "MachineConnections", "node:child_process"],
	},
	"pi-dictado": {
		how: "people",
		why: "a person's voice, heard on the machine they chose",
		doors: ["reachMachine", "MachineConnections"],
	},
	"pi-feed": {
		how: "pi",
		why: "its shelf of pictures",
		doors: ["node:fs"],
	},
	"pi-github-prs": {
		how: "none",
		why: "runs `gh` on Pi's machine with fixed arguments: GitHub, not files",
		doors: ["node:child_process"],
	},
	"pi-inbox": {
		how: "people",
		why: "the files a person attached",
		doors: ["node:fs"],
	},
	"pi-limits": {
		how: "people",
		why: "reads what is left of each account with a fixed command",
		doors: ["reachMachine", "MachineConnections"],
	},
	"pi-machine-usage": {
		how: "people",
		why: "reads CPU, memory and disk with a fixed command",
		doors: ["reachMachine", "MachineConnections"],
	},
	"pi-mail": {
		how: "pi",
		why: "its own index and attachments",
		doors: ["node:fs"],
	},
	"pi-server-access": {
		how: "people",
		why: "an owner's page: what runs on Pi's machine",
		doors: ["node:fs"],
	},
	"pi-web": {
		how: "people",
		why: "reads a page from the machine a person chose",
		doors: ["ForwardCarriers"],
	},
	"pi-whatsapp": {
		how: "pi",
		why: "its own data",
		doors: ["node:fs"],
	},
};

/** The names of this repository's plugins, all of them read. */
export const REVIEWED: readonly string[] = [
	"local.model-order",
	"r4code.working-sessions",
	"ram4.agent-access",
	"ram4.antigravity",
	"ram4.automations",
	"ram4.balancer",
	"ram4.battle",
	"ram4.captains",
	"ram4.cleanup",
	"ram4.dictation",
	"ram4.dino",
	"ram4.feed",
	"ram4.github-prs",
	"ram4.glass",
	"ram4.inbox",
	"ram4.jaula",
	"ram4.limits",
	"ram4.look",
	"ram4.machine-usage",
	"ram4.mail",
	"ram4.reminders",
	"ram4.server-access",
	"ram4.side-fullscreen",
	"ram4.verdicts",
	"ram4.visuals",
	"ram4.web",
	"ram4.whatsapp",
	"ram4.workspaces",
];

/** The plugins of `all` that neither Pi brings nor are in this repository: nobody read them here. */
export function unknownPlugins(all: readonly { readonly name: string; readonly title: string }[]): string[] {
	return all.filter(({ name }) => !name.startsWith("pi.") && !REVIEWED.includes(name)).map(({ title }) => title);
}

/**
 * The tools of a shut-in session's agents, by name, and why none of them leaves the cage. `test/pi.test.ts` asks a real
 * agent for its tools: one that no line here takes fails it.
 */
export const ROADS: readonly { readonly tools: RegExp; readonly how: How; readonly why: string }[] = [
	{ tools: /^(bash|read|write|edit)$/, how: "caged", why: "they work in the conversation's environment" },
	{ tools: /^ask_to_open$/, how: "none", why: "asks a person" },
	{
		tools: /^pi__terminals__tools__/,
		how: "caged",
		why: "only on the machine of the conversation, through the cage's own host",
	},
	{
		tools: /^pi__ports__forwards__/,
		how: "caged",
		why: "forwards the machine's ports; not those closed to the session",
	},
	{ tools: /^pi__vcs__tools__/, how: "caged", why: "comments; reads files through the session's machine" },
	{ tools: /^pi__model_tools__tools__/, how: "caged", why: "saves images in the uploads folder, inside" },
	{ tools: /^pi__subagents__tools__/, how: "caged", why: "one goes only where the session's agents may work" },
	{
		tools: /^pi__sessions__(session|defaults)__/,
		how: "caged",
		why: "moves only where the session's agents may work; a session it opens inherits",
	},
	{
		tools: /^pi__(control|docs)__/,
		how: "none",
		why: "what touches Pi's machine needs Work on This device, which is closed",
	},
	{
		tools: /^pi__mcp__/,
		how: "none",
		why: "a server with a program needs Work on This device; those of mcp.json start inside",
	},
	{ tools: /^pi__things__workspace__/, how: "none", why: "roles, places and requests: none gives itself a machine" },
	{ tools: /^pi__agent_to_agent__messages__/, how: "open", why: "another session's agent may do what it is asked" },
	{
		tools: /^pi__(context|harness|html_widgets|markdown_documents|canvas|prompt|providers|tools|public_address|coding)__/,
		how: "none",
		why: "Pi's own data",
	},
	{
		tools: /^ram4__captains__/,
		how: "open",
		why: "a collie opens sessions on the machines its person may use, as in `OURS`",
	},
	{
		tools: /^ram4__balancer__/,
		how: "none",
		why: "opens sessions only where whoever asks may work",
	},
	{
		tools: /^ram4__github_prs__/,
		how: "none",
		why: "GitHub, by `gh` with fixed arguments on Pi's machine",
	},
	{
		tools: /^ram4__(automations|dino|feed|visuals|web|mail|inbox|whatsapp|agent_access|workspaces|limits|verdicts)__|^show_visual$/,
		how: "none",
		why: "their own data",
	},
];
