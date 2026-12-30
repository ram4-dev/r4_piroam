// What a machine and GitHub tell of one folder. Only facts, each with its time: nothing here says whether the folder
// could go, which `row.ts` works out anew every time it is shown.

import { type Context, reportError } from "@earendil-works/pi-roam/v1";
import { type MachineHost, scratchRootOf } from "@earendil-works/pi-roam/v1/server/environments";
import { type Ask, type Asked, askedOf, once, type Pull, pullsOf, Unasked, unsaved } from "./github.ts";
import { over } from "./limits.ts";
import { type Around, byContent, byPath, placesOf, type Reason } from "./rules.ts";
import { lookAt, readLook } from "./script.ts";

/** How long the script has on its machine; Pi waits a little more. */
export const LOOK_SECONDS = 180;

export type Answer = {
	/** When GitHub began to be asked. */
	readonly at: number;
	/** The pull requests of the folder's branches; `null`: that isn't known. */
	readonly pulls: readonly Pull[] | null;
	/** Commits that aren't there, or why that isn't known. */
	readonly found: readonly Reason[];
};
export type Facts = {
	/** The folder they are of. */
	readonly folder: string;
	/** Its machine's; `""`: it didn't say. */
	readonly home: string;
	readonly scratchRoot: string;
	/** The folder isn't there any more. */
	readonly gone: boolean;
	/** Its real path; `null`: it wasn't asked. */
	readonly real: string | null;
	/** The real paths of the folders that were asked about and are links, or on the way of one; `""`: not there. */
	readonly links: readonly (readonly [folder: string, real: string])[];
	/** What there is in it that would be lost, or why that couldn't be seen. */
	readonly found: readonly Reason[];
	/** -1: not known. */
	readonly sizeKb: number;
	/** What GitHub is asked about: its repos' branches, by commit. */
	readonly repos: readonly Asked[];
	readonly github: Answer | null;
};

export async function look(
	{ folder, session, around }: { folder: string; session: string; around: Omit<Around, "home" | "scratchRoot"> },
	reach: () => Promise<MachineHost | undefined>,
	context: Context,
	seconds = LOOK_SECONDS,
): Promise<Facts> {
	const none: Facts = {
		...{ folder, home: "", scratchRoot: "", gone: false, real: null, links: [], found: [], sizeKb: -1 },
		...{ repos: [], github: null },
	};
	const unseen = (key: Reason["key"], facts = none): Facts => ({ ...facts, found: [{ key, names: [] }] });
	// Nothing is asked of any machine about a folder that isn't surely the session's own.
	if (byPath(folder, session, around).length > 0) return unseen("unlooked");
	let host: MachineHost | undefined;
	try {
		host = await reach();
	} catch (error) {
		// Pi is stopping: nothing was learnt of the folder.
		if (over(context)) throw error;
		reportError("cleanup: a machine didn't answer", error, context);
	}
	if (host === undefined) return unseen("machine");
	if (host.platform !== "posix") return unseen("system");
	const known: Around = { ...around, home: host.home, scratchRoot: scratchRootOf(host) };
	const there: Facts = { ...none, home: host.home, scratchRoot: scratchRootOf(host) };
	// By these two alone `row.ts` tells why not.
	if (byPath(folder, session, known).length > 0) return there;
	const places = placesOf(known);
	const told = await ask(host, lookAt(folder, session, places, seconds), folder, seconds, context).catch(
		(error: unknown) => {
			if (over(context)) throw error;
			reportError("cleanup: a folder couldn't be looked at", error, context);
			return "failed" as const;
		},
	);
	if (typeof told === "string") return unseen(told, there);
	if (told.gone) return { ...there, gone: true };
	return {
		...{ ...there, real: told.real, found: byContent(folder, told), sizeKb: told.sizeKb },
		links: places.flatMap((place, n) => (told.places[n] === place ? [] : [[place, told.places[n] ?? ""] as const])),
		repos: told.repos.filter(({ kind }) => kind !== "unreadable").map(askedOf),
	};
}

/** What GitHub says now of the repos of a folder. */
export async function askOf(repos: readonly Asked[], askGithub: Ask, at: number, context: Context): Promise<Answer> {
	const asked = once(askGithub);
	let pulls: Pull[] | null = null;
	const found: Reason[] = [];
	try {
		const all: Pull[] = [];
		for (const repo of repos) all.push(...(await pullsOf(repo, asked)));
		pulls = all;
		const [lost, alone]: [string[], string[]] = [[], []];
		for (const repo of repos) {
			const names = await unsaved(repo, asked);
			if (names === "many") found.push({ key: "many", names: [...repo.remotes] });
			else (repo.remotes.length > 0 ? lost : alone).push(...names);
		}
		if (lost.length > 0) found.push({ key: "commits", names: [...new Set(lost)].slice(0, 6) });
		if (alone.length > 0) found.push({ key: "noRemote", names: [...new Set(alone)].slice(0, 6) });
	} catch (error) {
		if (over(context)) throw error;
		if (!(error instanceof Unasked)) reportError("cleanup: GitHub couldn't be asked", error, context);
		found.push(error instanceof Unasked ? { key: error.key, names: error.names } : { key: "github", names: [] });
	}
	return { at, pulls, found };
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
