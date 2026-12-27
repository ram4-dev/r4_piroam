// What the Inbox (`ram4.inbox`) takes of a service on the server, copied from its `recall.ts`: a registry it owns, bound by
// name and version. It is only asked when the person answers something there.

import { type PersonId, plugin } from "@earendil-works/pi-roam/v1";
import type { Incoming } from "./inbox.contract.ts";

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
