// What a machine and GitHub tell of one folder. Only facts, each with its time: nothing here says whether the folder
// could go, which `row.ts` works out anew every time it is shown.

import { type Context, reportError } from "@earendil-works/pi-roam/v1";
import { type MachineHost, scratchRootOf } from "@earendil-works/pi-roam/v1/server/environments";
import { type Asked, askedOf, type Dated, Later, type Proof, type Pull, pullsOf, Unasked, unsaved } from "./github.ts";
import { over } from "./limits.ts";
import { type Around, byContent, byPath, placesOf, type Reason } from "./rules.ts";
import { lookAt, readLook } from "./script.ts";

/** How long the script has on its machine; Pi waits a little more. */
export const LOOK_SECONDS = 180;

/** What GitHub said, and when; what it said before stays while it doesn't answer. */
type Said = {
	/** When the oldest of its answers is of; 0: it never answered. */
	readonly at: number;
	/** When it was last asked. */
	readonly triedAt: number;
	/** Why it didn't answer that time; `null`: it did. */
	readonly failed: Reason | null;
};
/** The pull requests of the folder's branches. */
export type Pulls = Said & { readonly all: readonly Pull[] };
/** The commits that aren't there, and where the others are. */
export type Commits = Said & { readonly found: readonly Reason[]; readonly proofs: readonly Proof[] };
export const NO_PULLS: Pulls = { at: 0, triedAt: 0, failed: null, all: [] };
export const NO_COMMITS: Commits = { at: 0, triedAt: 0, failed: null, found: [], proofs: [] };

/** Of this shape: what another version of this plugin kept is of no use, and is seen anew. */
export const SHAPE = 1;
export type Facts = {
	readonly shape: typeof SHAPE;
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
	readonly pulls: Pulls;
	readonly commits: Commits;
};

export async function look(
	{ folder, session, around }: { folder: string; session: string; around: Omit<Around, "home" | "scratchRoot"> },
	reach: () => Promise<MachineHost | undefined>,
	context: Context,
	seconds = LOOK_SECONDS,
): Promise<Facts> {
	const none: Facts = {
		...{ shape: SHAPE, folder, home: "", scratchRoot: "", gone: false, real: null, links: [], found: [], sizeKb: -1 },
		...{ repos: [], pulls: NO_PULLS, commits: NO_COMMITS },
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

const whyNot = (error: unknown, context: Context): Reason => {
	// Later, or never: nothing is known by either.
	if (over(context) || error instanceof Later) throw error;
	if (error instanceof Unasked) return { key: error.key, names: error.names };
	reportError("cleanup: GitHub couldn't be asked", error, context);
	return { key: "github", names: [] };
};

/** Asks GitHub for the pull requests of a folder's branches. Rejects with `Later` when it may ask no more for now. */
export async function askPulls({ repos, pulls }: Facts, hub: Dated, triedAt: number, context: Context): Promise<Pulls> {
	try {
		const all: Pull[] = [];
		for (const repo of repos) all.push(...(await pullsOf(repo, hub)));
		return { at: hub.at, triedAt, failed: null, all };
	} catch (error) {
		return { ...pulls, triedAt, failed: whyNot(error, context) };
	}
}

/** Asks GitHub whether it has a folder's commits. Rejects with `Later` when it may ask no more for now. */
export async function askCommits(
	{ repos, commits }: Facts,
	hub: Dated,
	triedAt: number,
	context: Context,
): Promise<Commits> {
	try {
		const [found, proofs, lost, alone]: [Reason[], Proof[], string[], string[]] = [[], [], [], []];
		for (const repo of repos) {
			const { names, proofs: some } = await unsaved(repo, hub, commits.proofs);
			proofs.push(...some);
			if (names === "many") found.push({ key: "many", names: [...repo.remotes] });
			else (repo.remotes.length > 0 ? lost : alone).push(...names);
		}
		if (lost.length > 0) found.push({ key: "commits", names: [...new Set(lost)].slice(0, 6) });
		if (alone.length > 0) found.push({ key: "noRemote", names: [...new Set(alone)].slice(0, 6) });
		return { at: hub.at, triedAt, failed: null, found, proofs };
	} catch (error) {
		return { ...commits, triedAt, failed: whyNot(error, context) };
	}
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
