// When a session is finished, and for how long it must stay so before its folder is looked at: whoever restores it, or
// goes on with it, starts the wait over.

import type { Look } from "./look.ts";
import type { Note } from "./store.ts";

export const WAIT_MS = 24 * 60 * 60_000;

/** A session that isn't archived, as Pi's list has it. */
export type Live = {
	readonly name: string;
	/** It works, or waits for an answer: what is queued for it goes in while it works. */
	readonly busy: boolean;
	/** When it last did something. */
	readonly touchedAt: number;
};

export type Finished = { readonly why: "archived" | "merged" | "closed" | "deleted"; readonly since: number };

/** Why the session of `note` is finished; `undefined`: it isn't, or isn't known to be. */
export function finishedOf(
	{ archivedAt, deleted }: Pick<Note, "archivedAt" | "deleted">,
	live: Live | undefined,
	seen: Look | undefined,
): Finished | undefined {
	if (live === undefined) {
		if (deleted) return { why: "deleted", since: archivedAt };
		return archivedAt > 0 ? { why: "archived", since: archivedAt } : undefined;
	}
	const pulls = seen?.pulls ?? [];
	if (live.busy || pulls.length === 0 || pulls.some(({ open }) => open)) return undefined;
	const ended = Math.max(...pulls.map(({ endedAt }) => endedAt));
	return { why: pulls.some(({ merged }) => merged) ? "merged" : "closed", since: Math.max(ended, live.touchedAt) };
}

/** Whether what `finished` says has held for long enough. A clock that went back is no reason to hurry. */
export const isOver = ({ since }: Finished, now: number): boolean => now - since > WAIT_MS;
/** Whether a live session has been quiet for long enough for its pull requests to be asked about. */
export const isQuiet = ({ busy, touchedAt }: Live, now: number): boolean => !busy && now - touchedAt > WAIT_MS;
