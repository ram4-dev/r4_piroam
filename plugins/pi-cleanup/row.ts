// What the page says of one folder. It decides alone whether what was seen of it still holds: whoever writes a look, or
// forgets to take one back, never makes a folder look free.

import type { FolderRow } from "./contract.ts";
import { finishedOf, isOver, isQuiet, type Live, WAIT_MS } from "./finished.ts";
import type { Look } from "./look.ts";
import type { Around, ReasonKey } from "./rules.ts";
import type { Note } from "./store.ts";

const seenOf = ({ look }: Note): Look | undefined => (look === "" ? undefined : (JSON.parse(look) as Look));

/**
 * What was seen of the folder of `note`, if it holds: it was of that very folder, and began after the last thing its
 * session did, was archived included. One from a time that hasn't come is of a clock that was wrong.
 */
export function holdingLook(note: Note, live: Live | undefined, now: number): Look | undefined {
	const seen = seenOf(note);
	const last = live === undefined ? note.archivedAt : Math.max(note.since, live.touchedAt);
	const holds = seen?.folder === note.folder && note.lookedAt > last && note.lookedAt <= now;
	return holds ? seen : undefined;
}

/** What is said of the folder of `note`; `undefined`: its session isn't finished, or the folder is gone. */
export function rowOf(note: Note, live: Live | undefined, now: number, machine: string): FolderRow | undefined {
	const seen = holdingLook(note, live, now);
	// One that no longer holds still tells which pull requests there were, and nothing of what is in the folder.
	const finished = finishedOf(note, live, seen ?? seenOf(note));
	if (finished === undefined || seen?.gone) return undefined;
	const reasons = seen?.reasons ?? [];
	const known = seen === undefined ? "soon" : reasons.length > 0 ? "keep" : "go";
	const state = isOver(finished, now) ? known : "wait";
	return {
		...{ session: note.session, name: note.name, folder: note.folder, machine, state, ...finished },
		due: finished.since + WAIT_MS,
		pulls: (seen?.pulls ?? []).map(({ url }) => url),
		reasons: state === "keep" ? reasons.map(({ key, names }) => ({ key, names: [...names] })) : [],
		sizeKb: seen?.sizeKb ?? -1,
		lookedAt: seen === undefined ? 0 : note.lookedAt,
	};
}

export type Again = {
	/** How long what was seen of a folder is enough. */
	readonly againMs: number;
	/** The same, when its machine or GitHub didn't answer. */
	readonly retryMs: number;
	/** The same, when Pi itself couldn't tell where the others work: a session being made, most often. */
	readonly roundMs: number;
	/** When a person last asked for all to be looked at. */
	readonly askedAt: number;
};
const UNANSWERED: ReadonlySet<ReasonKey> = new Set([
	...(["machine", "failed", "slow", "cut", "unseen"] as const),
	...(["github", "ghMissing", "ghAccount", "ghRepo"] as const),
]);

/** Whether it is the turn of the folder of `note` to be looked at. */
export function isDue(note: Note, live: Live | undefined, now: number, again: Again): boolean {
	if (live === undefined) {
		const finished = finishedOf(note, undefined, undefined);
		if (finished === undefined || !isOver(finished, now)) return false;
	} else if (note.made === "other" || !isQuiet(live, now)) return false;
	const seen = holdingLook(note, live, now);
	if (seen === undefined || note.lookedAt < again.askedAt) return true;
	const keys = seen.reasons.map(({ key }) => key);
	const wait = keys.includes("placesUnknown")
		? again.roundMs
		: keys.some((key) => UNANSWERED.has(key))
			? again.retryMs
			: again.againMs;
	return now - note.lookedAt > wait;
}

/** Where every live session but `session` works; `null`: of one it isn't known, so of no folder it can be said. */
export function othersOf(
	session: string,
	live: ReadonlyMap<string, Pick<Live, "name">>,
	works: ReadonlyMap<string, { readonly places: readonly { readonly folder: string }[] | null }>,
): Around["others"] {
	const others: { name: string; folder: string }[] = [];
	for (const [other, { name }] of live) {
		if (other === session) continue;
		const places = works.get(other)?.places;
		if (places == null) return null;
		others.push(...places.map(({ folder }) => ({ name, folder })));
	}
	return others;
}
