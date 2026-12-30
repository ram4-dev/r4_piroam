// What other plugins plug into, or read. Such a plugin copies what it uses: the registry's name and version bind them.
//
// `Waiters`, for a plugin whose sessions wait here: with a session's turn come, the balancer tells it, and it asks
// again with the same ticket to make it there. With no balancer here nobody reads what it contributes.
//
// `Worktrees`, for one that cleans up: which worktree is of which session. The balancer makes them and deletes none.

import type { Ctx, EpochMs, PiRoamPrincipal, SessionId } from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { balancerPlugin } from "./plugin.ts";

type Root = Ctx<PiRoamPrincipal>;

/** How one stopped waiting with nothing made: a day went by, a person cancelled it, or it can't open any more. */
export type WaitEnd = "expired" | "cancelled" | "refused";

export type Waiter = {
	/** The plugin's name, as it asked with. */
	readonly origin: string;
	/**
	 * The session of `ticket` has a machine, kept for it for two minutes: `place` with that ticket now makes it there.
	 * Told again after a restart until it does. Rejecting gives the machine back, and it waits on.
	 */
	granted(ticket: string, root: Root): Promise<void>;
	/** It waits no more. Told again after a restart in the middle of it: whoever hears it acts once. */
	ended(ticket: string, how: WaitEnd, why: string, root: Root): Promise<void>;
	/** Its place in the queue, 1 for the next, or what it waits for changed. */
	moved?(ticket: string, now: { readonly place: number; readonly why: string }, root: Root): Promise<void>;
};

/** Contributors: whoever has sessions waiting here; consumer: the balancer's queue. */
export const Waiters = balancerPlugin.registry<Waiter, readonly Waiter[]>("waiters", { version: 1 });

/** The worktree of a session opened with a repo. */
export type Worktree = {
	/** It may be archived, or deleted: the row stays until `forget`. */
	readonly session: SessionId;
	readonly machine: MachineId;
	/** Full and real, once `ready`: compare it whole before anything is deleted. */
	readonly folder: string;
	/** Who made the folder: Pi, empty, for this session alone. The session's tools need it to stay there. */
	readonly folderBy: "pi";
	/**
	 * What was in the folder when the balancer last looked, never what it meant to put there:
	 * - `making`: not over yet; nothing is known.
	 * - `ready`: a worktree of `clone`; `branch` and `commit` were read there.
	 * - `none`: it was empty, and the balancer puts nothing there any more.
	 * - `other`: something that is no worktree of the clone. It isn't the balancer's.
	 * - `unknown`: its machine didn't let it look, so there may be a worktree. It looks again for a day.
	 * Only for `ready` and `none` is it known; an agent may have worked there since, in any of them.
	 */
	readonly state: "making" | "ready" | "none" | "other" | "unknown";
	/** The clone behind it, its full real path; others' worktrees are of it too. `null` until `ready`. */
	readonly clone: string | null;
	/** `owner/name`, in lower case. */
	readonly repo: string;
	/**
	 * The branch it was on; `null`: on none, or not `ready`. The session may have changed to another since. A branch
	 * wanted and not made is not here.
	 */
	readonly branch: string | null;
	/** The commit it was at when it was looked at. `null` until `ready`. */
	readonly commit: string | null;
	/** The repo's main branch when it was made. `null` until `ready`. */
	readonly main: string | null;
	/** The one it was opened to look at, or the last its session opened that the balancer was told of. */
	readonly pr: number | null;
	readonly at: EpochMs;
};

export type WorktreeBook = {
	/** All of them, the oldest first. */
	list(root: Root): Promise<readonly Worktree[]>;
	/** `session` opened that pull request of `repo`; nothing for one with no worktree of it. */
	pull(session: SessionId, repo: string, pr: number, root: Root): Promise<void>;
	/** Its folder was cleaned up for good. */
	forget(session: SessionId, root: Root): Promise<void>;
};

/**
 * Contributor: the balancer; consumer: a cleaner. Whoever reads it needs the balancer there: its `plugin.json` says
 * `"requires": ["ram4.balancer"]`, or what reads it waits for ever. Collies tells of pull requests by `CrewQueue`.
 */
export const Worktrees = balancerPlugin.registry<WorktreeBook, WorktreeBook | undefined>("worktrees", { version: 1 });
