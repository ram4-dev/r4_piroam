// What the owner's page holds. Two objects: the desk, a thing in Pi that gives the page its address and says nothing;
// and `Folders`, which owners alone hold: it names sessions and folders. No agent holds either.

import {
	admin,
	arr,
	bool,
	int,
	method,
	obj,
	oneOf,
	Server,
	SessionId,
	type Static,
	str,
} from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { cleanupPlugin } from "./plugin.ts";
import { REASONS } from "./rules.ts";
import { SOURCES } from "./sources.ts";

export const DeskView = cleanupPlugin.view("desk");
export const DeskKind = cleanupPlugin.thing("desk", {
	version: 1,
	state: { here: bool() },
	methods: {},
	ticks: { read: { label: messages.message("tickRead"), for: "people", gives: ["here"], atLeast: admin } },
	seed: { name: "Cleanup", input: {} },
	input: obj({}),
});

export const FolderRow = obj({
	session: SessionId,
	/** The session's name. */
	name: str(),
	/** The machine's; `""`: not known. */
	machine: str(),
	folder: str(),
	/** `go`: nothing keeps it. `wait`: its time isn't up. `soon`: it wasn't looked at yet. */
	state: oneOf("go", "keep", "wait", "soon"),
	/** Why its session is finished. */
	why: oneOf("archived", "merged", "closed", "deleted"),
	/** Since when it is; 0: not known. */
	since: int(),
	/** When its wait is over. */
	due: int(),
	pulls: arr(str()),
	reasons: arr(obj({ key: oneOf(...REASONS), names: arr(str()) })),
	/** -1: not known. */
	sizeKb: int(),
	/** When it was looked at; 0: not yet. */
	lookedAt: int(),
});
export type FolderRow = Static<typeof FolderRow>;

export const View = obj({
	ready: bool(),
	rows: arr(FolderRow),
	/** How many live sessions are noted. */
	live: int(),
	/** The folder being looked at now; `""`: none. */
	looking: str(),
	/** What of Pi it can't read, `checks`: anything at all. While there is any, no folder is said to go. */
	failing: arr(oneOf(...SOURCES, "checks")),
	/** The machines that can't be told to be the ones that were looked at: none of their folders is said to go. */
	unchecked: arr(str()),
	/** The last folder couldn't be gone over, and those after it: what was said of the others stands. */
	stuck: bool(),
});
export type View = Static<typeof View>;

export const Folders = cleanupPlugin.remote("folders", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { view: View },
	/** Looks at every folder again, without waiting for its turn. */
	methods: { again: method(obj({})) },
});
