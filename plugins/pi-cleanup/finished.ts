// When a session is finished, and for how long it must stay so before its folder is looked at: whoever goes on with it, or
// shows in some other way to want it (`wantedAt`, of the store), starts the wait over.

import type { Pull } from "./github.ts";
import type { Note } from "./store.ts";

export const WAIT_MS = 24 * 60 * 60_000;

/** A session that isn't archived, as Pi's list has it. */
export type Live = {
	readonly name: string;
	/** It works, or waits for an answer: what is queued for it goes in while it works. */
	readonly busy: boolean;
	/** A person has it open now. */
	readonly open: boolean;
	/** When it last did something. */
	readonly touchedAt: number;
};

export type Finished = { readonly why: "archived" | "merged" | "closed" | "deleted"; readonly since: number };

/** Why the session of `note` is finished; `undefined`: it isn't, or isn't known to be. */
export function finishedOf(
	{ archivedAt, deleted, wantedAt }: Pick<Note, "archivedAt" | "deleted" | "wantedAt">,
	live: Live | undefined,
	pulls: readonly Pull[],
): Finished | undefined {
	if (live === undefined) {
		if (deleted) return { why: "deleted", since: archivedAt };
		return archivedAt > 0 ? { why: "archived", since: archivedAt } : undefined;
	}
	if (live.busy || live.open || pulls.length === 0 || pulls.some(({ open }) => open)) return undefined;
	const ended = Math.max(...pulls.map(({ endedAt }) => endedAt));
	return {
		why: pulls.every(({ merged }) => merged) ? "merged" : "closed",
		since: Math.max(ended, live.touchedAt, wantedAt),
	};
}

/** Whether what `finished` says has held for long enough. A clock that went back is no reason to hurry. */
export const isOver = ({ since }: Finished, now: number): boolean => now - since > WAIT_MS;
/** Whether a live session has been left alone for long enough for its pull requests to be asked about. */
export const isQuiet = ({ busy, open, touchedAt }: Live, { wantedAt }: Pick<Note, "wantedAt">, now: number): boolean =>
	!busy && !open && now - Math.max(touchedAt, wantedAt) > WAIT_MS;
