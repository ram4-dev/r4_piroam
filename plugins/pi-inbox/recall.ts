// What a service gives the Inbox's server when its person says whether a message was important: what was written there,
// also once it is read, and whom they left out. The common one: a plugin that has messages keeps a copy of this file and
// contributes to `Recalls` from its server. From one that doesn't, nothing of its words is kept.

import { type PersonId, plugin } from "@earendil-works/pi-roam/v1";
import type { Incoming } from "./incoming.ts";

/** Every call names the person whose messages they are: a service answers nothing of anybody else's. */
export type Recall = {
	/** The same as its rows' (`Source.id`). */
	readonly id: string;
	/** One conversation, by its row's id; `undefined`: it isn't theirs, or is gone. */
	one(person: PersonId, conversation: string, until: number): Promise<Recalled | undefined>;
	/** All that is left out now: conversations by their row's id, and who writes by the same `who`. */
	out(person: PersonId): Promise<{ readonly conversations: readonly string[]; readonly who: readonly string[] }>;
};
export type Recalled = {
	/** To know who writes there by. */
	readonly who: string;
	/** As its row is called. */
	readonly name: string;
	/** The person left it out of all that learns: it is muted or put away, or they never want to hear of who writes. */
	readonly out: boolean;
	/** The last ones that others wrote there, read or not, up to `until`; newest first. Some, not all. */
	readonly last: readonly Incoming[];
};
export const Recalls = plugin("ram4.inbox").registry<Recall, readonly Recall[]>("recalls", { version: 1 });
