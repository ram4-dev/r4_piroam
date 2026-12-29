// Which folders Pi made for a session, and for it alone: nothing else is ever looked into. This is the one place to add
// the worktrees of the registry of issue #170 once it exists; until then only scratch folders count.

import { baseOf, isFull, parentOf } from "./paths.ts";

export type Made = "scratch" | "other";

/** How `folder` was made for `session`, as far as its path tells; `scratchRoot`, once its machine answered, settles it. */
export function madeOf(folder: string, session: string, scratchRoot?: string): Made {
	if (!isFull(folder) || session === "" || baseOf(folder) !== session) return "other";
	return scratchRoot === undefined || parentOf(folder) === scratchRoot ? "scratch" : "other";
}
