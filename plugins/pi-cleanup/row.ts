// What the page says of one folder, worked out anew each time from all that Pi knows at that moment and from what was
// seen of the folder, while that still holds. No conclusion is kept anywhere.

import type { FolderRow } from "./contract.ts";
import { type Finished, finishedOf, isOver, isQuiet, type Live, WAIT_MS } from "./finished.ts";
import { type Facts, SHAPE } from "./look.ts";
import { isIn, parentOf } from "./paths.ts";
import { type Around, byPath, byRealPath, type Reason, type ReasonKey } from "./rules.ts";
import { isLate, lateOf, type Read } from "./sources.ts";
import type { Note } from "./store.ts";

/** What was seen of a folder holds for so long, though Pi knows of no change: anyone may write there. */
export const SEEN_MS = 8 * 60 * 60_000;
/** The same of what GitHub said, while by it a folder could go: a branch may be deleted, or a pull request opened again. */
export const SAID_MS = 2 * 60 * 60_000;

/** What Pi knows now. */
export type Known = {
	readonly now: number;
	/** Since when it has followed every session and project without a break; 0: it doesn't yet. */
	readonly since: number;
	/** The sessions that aren't archived. */
	readonly live: ReadonlyMap<string, Live>;
	/** Where each works, its subagents too; one that isn't here, or `null`: that isn't known. */
	readonly works: ReadonlyMap<string, readonly { readonly folder: string }[] | null>;
	/** `null`: one of them can't be read. */
	readonly projects: readonly string[] | null;
	/** Where a session or a project last came, left or changed, and when. */
	readonly stirs: ReadonlyMap<string, number>;
	/** When each machine last came, left or was another, and when it was last known to be the same; 0: it can't be told. */
	readonly machines: ReadonlyMap<string, { readonly at: number; readonly checked: number }>;
	/** How old all of this is. */
	readonly read: Read;
};

/** When something last happened, by folder, so that a folder is told of what is inside it, or above, without going over all. */
export type Index = {
	readonly at: ReadonlyMap<string, number>;
	readonly inside: ReadonlyMap<string, number>;
};
const above = (path: string): string[] =>
	path === "/" || !path.startsWith("/") ? [] : [parentOf(path), ...above(parentOf(path))];
const noted = (events: Iterable<readonly [folder: string, when: number]>): Index => {
	const [at, inside] = [new Map<string, number>(), new Map<string, number>()];
	for (const [folder, when] of events) {
		at.set(folder, Math.max(at.get(folder) ?? 0, when));
		for (const path of [folder, ...above(folder)]) inside.set(path, Math.max(inside.get(path) ?? 0, when));
	}
	return { at, inside };
};
export type Indexes = { readonly stirs: Index; readonly work: Index };
export const indexOf = ({ stirs, live, works, now }: Known): Indexes => ({
	stirs: noted(stirs),
	work: noted(
		[...live].flatMap(([session, { touchedAt, busy }]) =>
			(works.get(session) ?? []).map(({ folder }) => [folder, busy ? now : touchedAt] as const),
		),
	),
});

const read = new WeakMap<Note, Facts | null>();
/** What is kept of what was seen, whether it holds or not; none that can't be read, or is of another version. */
export function storedOf(note: Note): Facts | undefined {
	let facts = read.get(note);
	if (facts === undefined) {
		try {
			const kept = JSON.parse(note.facts) as Facts;
			facts = kept.shape === SHAPE ? kept : null;
		} catch {
			facts = null;
		}
		read.set(note, facts);
	}
	return facts ?? undefined;
}

/** Where every live session but `session` works; `null`: of one it isn't known, so of no folder it can be said. */
export function othersOf(session: string, { live, works }: Pick<Known, "live" | "works">): Around["others"] {
	const others: { name: string; folder: string }[] = [];
	for (const [other, { name }] of live) {
		if (other === session) continue;
		const places = works.get(other);
		if (places == null) return null;
		others.push(...places.map(({ folder }) => ({ name, folder })));
	}
	return others;
}

/** When something Pi knows of last changed in `folder`, inside it or above it. */
function stirredAt({ machine, folder }: Note, home: string, known: Known, { stirs, work }: Indexes): number {
	const over = above(folder);
	// One that works above may write here. In the home, or above it, that says nothing: every folder is under it. What its
	// own session does counts too.
	const near = over.filter((at) => at !== home && isIn(at, home));
	return Math.max(
		known.machines.get(machine)?.at ?? 0,
		...[stirs.inside.get(folder) ?? 0, ...over.map((at) => stirs.at.get(at) ?? 0)],
		...[work.inside.get(folder) ?? 0, ...near.map((at) => work.at.get(at) ?? 0)],
	);
}

/** When its own session last did something, or was archived. */
const actedAt = ({ archivedAt, since }: Note, live: Live | undefined): number =>
	live === undefined ? archivedAt : Math.max(since, live.touchedAt);

/**
 * What was seen of the folder of `note`, if it still holds: it is of that very folder and not too old, and nothing that
 * Pi knows of changed there since the look began, its session included. One from a time that hasn't come is of a clock
 * that was wrong; one from before Pi was followed without a break may have missed a change.
 */
export function holding(note: Note, known: Known, index = indexOf(known)): Facts | undefined {
	const facts = storedOf(note);
	if (facts?.folder !== note.folder) return undefined;
	const live = known.live.get(note.session);
	const { lookedAt } = note;
	const last = Math.max(actedAt(note, live), stirredAt(note, facts.home, known, index));
	const followed = known.since > 0 && lookedAt >= known.since;
	const fresh = lookedAt <= known.now && known.now - lookedAt <= SEEN_MS;
	return followed && fresh && lookedAt > last ? facts : undefined;
}
/** Whether what GitHub said is still taken. */
const isSaid = ({ at }: { readonly at: number }, now: number, forMs = SAID_MS): boolean =>
	at > 0 && at <= now && now - at <= forMs;
/** What GitHub has against the folder going; `undefined`: that isn't known now. Why it isn't, when it didn't answer. */
function answerOf({ pulls, commits }: Facts, live: Live | undefined, now: number): readonly Reason[] | undefined {
	if (commits.found.length > 0 && isSaid(commits, now, SEEN_MS)) return commits.found;
	// Of one that isn't archived, that its pull requests ended too.
	const needed = live === undefined ? [commits] : [pulls, commits];
	const missing = needed.filter((said) => !isSaid(said, now));
	if (missing.length === 0) return [];
	const failed = missing.flatMap((said) => (said.failed === null ? [] : [said.failed]));
	return failed.length > 0 ? failed.slice(0, 1) : undefined;
}

/** What keeps the folder by where it is, by all that Pi knows now; `null`: Pi can't tell yet. */
function placeReasons(note: Note, facts: Facts | undefined, known: Known): Reason[] | null {
	const { session, folder } = note;
	const others = othersOf(session, known);
	if (known.projects === null || others === null) return null;
	const { home, scratchRoot } = facts ?? { home: "", scratchRoot: "" };
	const around: Around = {
		...{ projects: known.projects, others },
		...(home === "" ? {} : { home, scratchRoot }),
	};
	const real = facts === undefined || facts.real === null ? [] : byRealPath(folder, session, facts, around);
	const all = [...byPath(folder, session, around), ...real];
	return all.filter(({ key }, n) => all.findIndex((other) => other.key === key) === n);
}

/** Why its session is finished, by the last that is known of its pull requests. */
const finishedNow = (note: Note, known: Known): Finished | undefined =>
	finishedOf(note, known.live.get(note.session), storedOf(note)?.pulls.all ?? []);

/** Whether its machine can't be told to be the one that was asked, where it was. */
const isOther = ({ machine }: Note, { machines, now }: Known): boolean =>
	isLate("machines", machines.get(machine)?.checked ?? 0, now);
/** The same, of one that something would be said of otherwise. */
export function isUnchecked(note: Note, known: Known, index: Indexes): boolean {
	if (!isOther(note, known) || finishedNow(note, known) === undefined) return false;
	const facts = holding(note, known, index);
	return facts !== undefined && facts.real !== null;
}

/** What is said of the folder of `note`; `undefined`: its session isn't finished, or the folder is gone. */
export function rowOf(note: Note, known: Known, machine: string, index = indexOf(known)): FolderRow | undefined {
	const finished = finishedNow(note, known);
	if (finished === undefined) return undefined;
	const facts = holding(note, known, index);
	if (facts?.gone) return undefined;
	// What keeps it by itself needs no word of GitHub's, which isn't asked.
	const kept = facts !== undefined && facts.found.length > 0;
	const answer = facts === undefined || kept ? undefined : answerOf(facts, known.live.get(note.session), known.now);
	const place = placeReasons(note, facts, known);
	// Nobody can archive or restore a deleted one: what to do with it is for a person to say.
	const sure: Reason[] = [...(note.deleted ? [{ key: "deleted", names: [] } as const] : []), ...(place ?? [])];
	const inside = [...(facts?.found ?? []), ...(answer ?? [])];
	// Whatever was seen, nothing is said to be free by what Pi told some time ago.
	const told = lateOf(known.read, known.now).length === 0 && (facts?.real == null || !isOther(note, known));
	const seen = told && place !== null && facts !== undefined && (kept || answer !== undefined);
	const state = !isOver(finished, known.now)
		? "wait"
		: sure.length > 0
			? "keep"
			: !seen
				? "soon"
				: inside.length > 0
					? "keep"
					: "go";
	return {
		...{ session: note.session, name: note.name, folder: note.folder, machine, state, ...finished },
		due: finished.since + WAIT_MS,
		pulls: state === "soon" ? [] : (storedOf(note)?.pulls.all ?? []).map(({ url }) => url),
		reasons: state === "keep" ? [...sure, ...inside].map(({ key, names }) => ({ key, names: [...names] })) : [],
		sizeKb: state === "soon" ? -1 : (facts?.sizeKb ?? -1),
		lookedAt: facts === undefined || state === "soon" ? 0 : note.lookedAt,
	};
}

/** A row said before, when nothing can be worked out now: it doesn't say any more that the folder could go. */
export const unsure = (row: FolderRow): FolderRow =>
	row.state === "go" ? { ...row, state: "soon", pulls: [], sizeKb: -1, lookedAt: 0 } : row;

export type Again = {
	/** How long until a folder that was seen is looked at again; less than `SEEN_MS`. */
	readonly againMs: number;
	/** How long until GitHub is asked again of one that could go by what it said; less than `SAID_MS`. */
	readonly askMs: number;
	/** The same of one that wouldn't go: its pull requests haven't ended, or something keeps it. */
	readonly idleMs: number;
	/** How long until either is tried again, once it didn't answer. */
	readonly retryMs: number;
	/** When a person last asked for all to be looked at. */
	readonly askedAt: number;
	/** Until when each folder isn't looked at again (`keyOf`), so that what goes on changing isn't looked at without end. */
	readonly restUntil: ReadonlyMap<string, number>;
	/** When GitHub may be asked again, of all it may be in an hour; 0: now. */
	readonly freeAt: number;
};
export const keyOf = ({ session, machine, folder }: Pick<Note, "session" | "machine" | "folder">): string =>
	[session, machine, folder].join("\n");
export type Due = "look" | "pulls" | "commits";
const UNANSWERED: ReadonlySet<ReasonKey> = new Set(["machine", "failed", "slow", "cut", "unseen"]);

/**
 * What the folder of `note` is due, one thing at a time: its machine, or GitHub about its pull requests, or about its
 * commits. Only what may change what is said of it.
 */
export function dueOf(note: Note, known: Known, again: Again, index = indexOf(known)): Due | undefined {
	const { now } = known;
	const live = known.live.get(note.session);
	if (known.since === 0 || lateOf(known.read, now).length > 0) return undefined;
	if (live !== undefined && (note.made === "other" || !isQuiet(live, note, now))) return undefined;
	const isAsked = ({ at, triedAt, failed }: Facts["pulls" | "commits"], everyMs: number): boolean =>
		now < again.freeAt ||
		(triedAt >= again.askedAt &&
			triedAt > 0 &&
			now - (failed === null ? at : triedAt) <= (failed === null ? everyMs : again.retryMs));
	const stored = storedOf(note);
	const finished = finishedNow(note, known);
	// Which branches it has is known while its session does nothing: no machine is asked again to know of their pull requests.
	const waits = finished === undefined || !isOver(finished, now);
	if (
		live !== undefined &&
		waits &&
		stored !== undefined &&
		stored.real !== null &&
		note.lookedAt > actedAt(note, live)
	)
		return stored.repos.length === 0 || isAsked(stored.pulls, again.idleMs) ? undefined : "pulls";
	if (finished !== undefined && waits) return undefined;
	if (live === undefined && finished === undefined) return undefined;
	const facts = holding(note, known, index);
	const place = placeReasons(note, facts, known);
	// What keeps it by where it is does so whatever it has, and a machine isn't asked about it.
	if (place === null || (facts === undefined && place.length > 0)) return undefined;
	const look = now < (again.restUntil.get(keyOf(note)) ?? 0) ? undefined : "look";
	if (facts === undefined || note.lookedAt < again.askedAt) return look;
	const failed = facts.found.some(({ key }) => UNANSWERED.has(key));
	if (now - note.lookedAt > (failed ? again.retryMs : again.againMs)) return look;
	if (facts.gone || facts.real === null) return undefined;
	const kept = facts.found.length > 0 || place.length > 0;
	const isDue = {
		pulls: live !== undefined && !isAsked(facts.pulls, kept ? again.idleMs : again.askMs),
		commits: !kept && !isAsked(facts.commits, facts.commits.found.length > 0 ? again.idleMs : again.askMs),
	};
	// What isn't known goes before what is about to be too old: with little left to ask, it is what would be missing.
	const missing = (["pulls", "commits"] as const).filter((what) => isDue[what] && !isSaid(facts[what], now));
	return missing[0] ?? (isDue.pulls ? "pulls" : isDue.commits ? "commits" : undefined);
}
