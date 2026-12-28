// What a service gives the Inbox's server when its person says whether a message was important: what was written there,
// also once it is read, and whom they left out. The common one: a plugin that has messages keeps a copy of this file and
// contributes to `Recalls` from its server. From one that doesn't, nothing of its words is kept.

import { createHash } from "node:crypto";
import { type PersonId, plugin } from "@earendil-works/pi-roam/v1";
import type { Incoming } from "./incoming.ts";

/** Every call names the person whose messages they are: a service answers nothing of anybody else's. */
export type Recall = {
	/** The same as its rows' (`Source.id`). */
	readonly id: string;
	/** One conversation, by its row's id; `undefined`: it isn't theirs, or is gone. */
	one(person: PersonId, conversation: string, until: number): Promise<Recalled | undefined>;
	/**
	 * Of what was kept, by its `id`: what surely is no more (the message, its conversation or its account were deleted), and
	 * what is left out now. Not to have it here is no proof: a copy may be old, cut short or being made again. In doubt it
	 * is neither, and asked again later.
	 */
	standing(
		person: PersonId,
		kept: readonly Kept[],
	): Promise<{
		readonly gone: readonly string[];
		readonly out: readonly string[];
		/** What is there and isn't left out, but isn't to be sent: the person always wants to hear of who writes, or is throwing it away. */
		readonly unsent?: readonly string[];
	}>;
	/** Says when something may have changed. Gives how to stop. */
	watch(told: () => void): () => void;
};
/** By marks (`markOf`): nothing here says whose it was. */
export type Kept = {
	readonly id: string;
	/** When the person answered. */
	readonly at: number;
	readonly message: string;
	readonly conversation: string;
	readonly who: string;
	readonly account: string;
};
export const markOf = (source: string, what: string): string =>
	createHash("sha256")
		.update(JSON.stringify([source, what]))
		.digest("base64url");
export type Recalled = {
	/** Which of the person's accounts it is in, the same while they have it. */
	readonly account: string;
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
