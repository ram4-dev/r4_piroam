// What the page says of one folder, worked out anew each time from all that Pi knows at that moment and from what was
// seen of the folder, while that still holds. No conclusion is kept anywhere.

import type { FolderRow } from "./contract.ts";
import { type Finished, finishedOf, isOver, isQuiet, type Live, WAIT_MS } from "./finished.ts";
import type { Facts } from "./look.ts";
import { isIn } from "./paths.ts";
import { type Around, byPath, byRealPath, type Reason, type ReasonKey } from "./rules.ts";
import type { Note } from "./store.ts";

/** What was seen of a folder holds for so long, though Pi knows of no change: anyone may write there. */
export const SEEN_MS = 8 * 60 * 60_000;
/** The same of what GitHub said: a branch may be deleted, or a pull request opened again. */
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
	/** When each machine last came, left or was another. */
	readonly machines: ReadonlyMap<string, number>;
};

const storedOf = ({ facts }: Note): Facts | undefined => (facts === "" ? undefined : (JSON.parse(facts) as Facts));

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
function stirredAt({ session, machine, folder }: Note, home: string, known: Known): number {
	let last = known.machines.get(machine) ?? 0;
	for (const [at, when] of known.stirs) if (isIn(at, folder) || isIn(folder, at)) last = Math.max(last, when);
	for (const [other, { touchedAt, busy }] of known.live) {
		if (other === session) continue;
		// One that works above may write here. In the home, or above it, that says nothing: every folder is under it.
		const near = (known.works.get(other) ?? []).some(
			({ folder: at }) => isIn(at, folder) || (isIn(folder, at) && at !== home && isIn(at, home)),
		);
		if (near) last = Math.max(last, busy ? known.now : touchedAt);
	}
	return last;
}

/**
 * What was seen of the folder of `note`, if it still holds: it is of that very folder and not too old, and nothing that
 * Pi knows of changed there since the look began, its session included. One from a time that hasn't come is of a clock
 * that was wrong; one from before Pi was followed without a break may have missed a change.
 */
export function holding(note: Note, known: Known): Facts | undefined {
	const facts = storedOf(note);
	if (facts?.folder !== note.folder) return undefined;
	const live = known.live.get(note.session);
	const { lookedAt } = note;
	const last = Math.max(
		live === undefined ? note.archivedAt : Math.max(note.since, live.touchedAt),
		stirredAt(note, facts.home, known),
	);
	const followed = known.since > 0 && lookedAt >= known.since;
	const fresh = lookedAt <= known.now && known.now - lookedAt <= SEEN_MS;
	return followed && fresh && lookedAt > last ? facts : undefined;
}
const answerIn = (facts: Facts, now: number) => {
	const { github } = facts;
	return github !== null && github.at <= now && now - github.at <= SAID_MS ? github : undefined;
};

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
	finishedOf(note, known.live.get(note.session), storedOf(note)?.github?.pulls ?? []);

/** What is said of the folder of `note`; `undefined`: its session isn't finished, or the folder is gone. */
export function rowOf(note: Note, known: Known, machine: string): FolderRow | undefined {
	const finished = finishedNow(note, known);
	const facts = holding(note, known);
	if (finished === undefined || facts?.gone) return undefined;
	const answer = facts === undefined ? undefined : answerIn(facts, known.now);
	const place = placeReasons(note, facts, known);
	// Nobody can archive or restore a deleted one: what to do with it is for a person to say.
	const sure: Reason[] = [...(note.deleted ? [{ key: "deleted", names: [] } as const] : []), ...(place ?? [])];
	const inside = [...(facts?.found ?? []), ...(answer?.found ?? [])];
	const seen = place !== null && facts !== undefined && (facts.found.length > 0 || answer !== undefined);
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
		pulls: (answer?.pulls ?? []).map(({ url }) => url),
		reasons: state === "keep" ? [...sure, ...inside].map(({ key, names }) => ({ key, names: [...names] })) : [],
		sizeKb: facts?.sizeKb ?? -1,
		lookedAt: facts === undefined ? 0 : note.lookedAt,
	};
}

export type Again = {
	/** How long until a folder that was seen is looked at again; less than `SEEN_MS`. */
	readonly againMs: number;
	/** How long until GitHub is asked again; less than `SAID_MS`. */
	readonly askMs: number;
	/** How long until either is tried again, once it didn't answer. */
	readonly retryMs: number;
	/** When a person last asked for all to be looked at. */
	readonly askedAt: number;
};
const UNANSWERED: ReadonlySet<ReasonKey> = new Set(["machine", "failed", "slow", "cut", "unseen"]);

/** What the folder of `note` is due: its machine, GitHub alone, or nothing. */
export function dueOf(note: Note, known: Known, again: Again): "look" | "ask" | undefined {
	const { now } = known;
	const live = known.live.get(note.session);
	if (known.since === 0) return undefined;
	if (live === undefined) {
		const finished = finishedNow(note, known);
		if (finished === undefined || !isOver(finished, now)) return undefined;
	} else if (note.made === "other" || !isQuiet(live, now)) return undefined;
	const facts = holding(note, known);
	const place = placeReasons(note, facts, known);
	// What keeps it by where it is does so whatever it has, and a machine isn't asked about it.
	if (place === null || (facts === undefined && place.length > 0)) return undefined;
	if (facts === undefined || note.lookedAt < again.askedAt) return "look";
	const failed = facts.found.some(({ key }) => UNANSWERED.has(key));
	if (now - note.lookedAt > (failed ? again.retryMs : again.againMs)) return "look";
	if (facts.gone || facts.real === null) return undefined;
	if (facts.github === null) return "ask";
	// Kept anyway by what is in it, GitHub says nothing new but of the pull requests of one that isn't archived.
	if (facts.found.length > 0 && live === undefined) return undefined;
	const wait = facts.github.pulls === null ? again.retryMs : again.askMs;
	return now - facts.github.at > wait ? "ask" : undefined;
}
