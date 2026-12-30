// Which folders Pi made for a session, and for it alone: nothing else is ever looked into. Only scratch folders count. A
// worktree that Balancer gives a session is put right there, so it is looked at as any other; its registry (`Worktrees`,
// issue #170) isn't read yet. This is the one place for it, were a worktree ever to be elsewhere.

import { baseOf, isFull, parentOf } from "./paths.ts";

export type Made = "scratch" | "other";

/** How `folder` was made for `session`, as far as its path tells; `scratchRoot`, once its machine answered, settles it. */
export function madeOf(folder: string, session: string, scratchRoot?: string): Made {
	if (!isFull(folder) || session === "" || baseOf(folder) !== session) return "other";
	return scratchRoot === undefined || parentOf(folder) === scratchRoot ? "scratch" : "other";
}
