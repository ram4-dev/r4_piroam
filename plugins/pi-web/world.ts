// How the internet is reached, and how long a browser is waited for: as it is, or a test's.
import type { Outside } from "./visits.ts";

/**
 * A browser that went away without closing the panel (a reload, a lost connection) has `all` this time to come back, and
 * each `each` it is asked whether the person still has the site.
 */
export type Away = { readonly all: number; readonly each: number };
export const AWAY: Away = { all: 60_000, each: 5_000 };
export type World = Outside & { readonly away?: Away };

let ours: World = {};
export const world = (): World => ours;
export const setWorld = (next: World): void => {
	ours = next;
};
