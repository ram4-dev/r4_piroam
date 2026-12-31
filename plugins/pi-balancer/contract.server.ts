// What other plugins plug into, or read. Such a plugin copies what it uses: the registry's name and version bind them.
//
// `Waiters`, for a plugin whose sessions wait here: with a session's turn come, the balancer tells it, and it asks
// again with the same ticket to make it there. With no balancer here nobody reads what it contributes.
//
// `Worktrees`, for one that cleans up: which copy of a repository is of which session. The balancer makes them and deletes
// none. Since 0.5.0 each has a git of its own; those made before are worktrees of the clone, and stay so. `.git` in the
// folder tells: a folder, or a file.
//
// `Cages`, for a plugin that shuts sessions in: it tells on which machine each one's own is.
//
// The clones are always at `CLONES`: whoever shuts a session in lets it read that folder, and that is all it needs of
// outside its own.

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

/** Where a machine's clones are, below Pi's data folder there (`~/.local/share/pi` on Linux): beside `scratch`. */
export const CLONES = "ram4.balancer/repos";

/** The copy of its repository that a session opened with one has. */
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
	 * - `ready`: a git of its own that reads `clone`, or a worktree of it; `branch` and `commit` were read there.
	 * - `none`: it was empty, and the balancer puts nothing there any more.
	 * - `other`: something that is neither. It isn't the balancer's.
	 * - `unknown`: its machine didn't let it look, so there may be one. It looks again for a day.
	 * Only for `ready` and `none` is it known; an agent may have worked there since, in any of them.
	 */
	readonly state: "making" | "ready" | "none" | "other" | "unknown";
	/**
	 * The clone whose objects it reads, its full real path; others read it too. `null` until `ready`. What the session
	 * commits isn't there but in `folder` alone, until it is pushed, and so are its stashes: deleted with it, they are
	 * lost. Of a worktree of before 0.5.0 they are in the clone. No git deletes objects in it.
	 */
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
	/** `session` opened that pull request of `repo`; nothing for one with no copy of it. */
	pull(session: SessionId, repo: string, pr: number, root: Root): Promise<void>;
	/** Its folder was cleaned up for good. */
	forget(session: SessionId, root: Root): Promise<void>;
};

/**
 * Contributor: the balancer; consumer: a cleaner. Whoever reads it needs the balancer there: its `plugin.json` says
 * `"requires": ["ram4.balancer"]`, or what reads it waits for ever. Collies tells of pull requests by `CrewQueue`.
 */
export const Worktrees = balancerPlugin.registry<WorktreeBook, WorktreeBook | undefined>("worktrees", { version: 1 });

/** What tells where the sessions it shuts in are: each works on a machine of its own, that is on one of Pi's. */
export type Cage = {
	/** The machine of Pi's that `machine`, where `session` works, is on; `undefined`: it isn't one of this plugin's. */
	on(session: SessionId, machine: MachineId): MachineId | undefined;
};

/** Contributors: whoever shuts sessions in; consumer: the count of the sessions on each machine. */
export const Cages = balancerPlugin.registry<Cage, readonly Cage[]>("cages", { version: 1 });
