// One folder of a session, looked at whole: what keeps it, by its path, by its machine's word and by GitHub's.

import { type Context, reportError } from "@earendil-works/pi-roam/v1";
import { type MachineHost, scratchRootOf } from "@earendil-works/pi-roam/v1/server/environments";
import { type Ask, once, type Pull, pullsOf, Unasked, unsaved } from "./github.ts";
import { over } from "./limits.ts";
import { type Around, byContent, byPath, byRealPath, placesOf, type Reason } from "./rules.ts";
import { lookAt, readLook } from "./script.ts";

/** How long the script has on its machine; Pi waits a little more. */
export const LOOK_SECONDS = 180;

export type Look = {
	/** The folder it is of. */
	readonly folder: string;
	/** The folder isn't there any more: there is nothing to say of it. */
	readonly gone: boolean;
	/** None: it could go. */
	readonly reasons: readonly Reason[];
	readonly sizeKb: number;
	/** The pull requests of its branches; `null`: that isn't known. */
	readonly pulls: readonly Pull[] | null;
};

export async function look(
	{ folder, session, around }: { folder: string; session: string; around: Omit<Around, "home" | "scratchRoot"> },
	reach: () => Promise<MachineHost | undefined>,
	askGithub: Ask,
	context: Context,
	seconds = LOOK_SECONDS,
): Promise<Look> {
	const kept = (...reasons: Reason[]): Look => ({ folder, gone: false, reasons, sizeKb: -1, pulls: null });
	// Nothing is asked of any machine about a folder that isn't surely the session's own.
	const before = byPath(folder, session, around);
	if (before.length > 0) return kept(...before);
	let host: MachineHost | undefined;
	try {
		host = await reach();
	} catch (error) {
		// Pi is stopping: nothing was learnt of the folder.
		if (over(context)) throw error;
		reportError("cleanup: a machine didn't answer", error, context);
	}
	if (host === undefined) return kept({ key: "machine", names: [] });
	if (host.platform !== "posix") return kept({ key: "system", names: [] });
	const known: Around = { ...around, home: host.home, scratchRoot: scratchRootOf(host) };
	const here = byPath(folder, session, known);
	if (here.length > 0) return kept(...here);
	const told = await ask(host, lookAt(folder, session, placesOf(known), seconds), folder, seconds, context).catch(
		(error: unknown) => {
			if (over(context)) throw error;
			reportError("cleanup: a folder couldn't be looked at", error, context);
			return "failed" as const;
		},
	);
	if (typeof told === "string") return kept({ key: told, names: [] });
	if (told.gone) return { ...kept(), gone: true };
	const reasons = [...byRealPath(folder, session, told, known), ...byContent(folder, told)];
	const asked = once(askGithub);
	let pulls: Pull[] | null = null;
	try {
		const found: Pull[] = [];
		const repos = told.repos.filter(({ kind }) => kind !== "unreadable");
		for (const repo of repos) found.push(...(await pullsOf(repo, asked)));
		pulls = found;
		const [lost, alone]: [string[], string[]] = [[], []];
		for (const repo of repos) {
			const { remote, branches } = await unsaved(repo, asked);
			(remote ? lost : alone).push(...branches);
		}
		if (lost.length > 0) reasons.push({ key: "commits", names: [...new Set(lost)].slice(0, 6) });
		if (alone.length > 0) reasons.push({ key: "noRemote", names: [...new Set(alone)].slice(0, 6) });
	} catch (error) {
		if (!(error instanceof Unasked)) reportError("cleanup: GitHub couldn't be asked", error, context);
		reasons.push(error instanceof Unasked ? { key: error.key, names: error.names } : { key: "github", names: [] });
	}
	return { folder, gone: false, reasons, sizeKb: told.sizeKb, pulls };
}

async function ask(host: MachineHost, command: string[], folder: string, seconds: number, context: Context) {
	let output = "";
	const ran = await host.env.exec(
		command,
		{
			cwd: host.home,
			timeout: seconds + 15,
			onOutput: (text, _context, { stream }) => {
				if (stream === "stdout") output += text;
			},
		},
		context,
	);
	if (!ran.ok) {
		if (ran.error.code === "timeout") return "slow" as const;
		throw ran.error;
	}
	if (ran.value.exitCode !== 0) throw new Error(`the script ended with ${ran.value.exitCode}`);
	return readLook(output, folder);
}
