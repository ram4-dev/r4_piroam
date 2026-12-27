// What a service gives the Inbox's server, to read one conversation of a person's: only for an agent that person is
// talking with about it, while they leave it. A plugin that has conversations keeps a copy of this file and contributes to
// `ItemReaders` from its server. There is no way here to list others, to send or to delete.

import { type PersonId, plugin } from "@earendil-works/pi-roam/v1";

export type ItemFile = { readonly id: string; readonly name: string; readonly type: string; readonly size: number };
export type ItemMessage = {
	readonly id: string;
	readonly who: string;
	readonly at: number;
	/** The person's own. */
	readonly mine: boolean;
	readonly text: string;
	readonly files: readonly ItemFile[];
};
export type ItemReader = {
	/** The same as its rows' (`Source.id`). */
	readonly id: string;
	/** The newest of that conversation, oldest first, as it is now; `undefined`: it is gone, or isn't that person's. */
	read(
		person: PersonId,
		conversation: string,
		limit: number,
	): Promise<{ readonly messages: readonly ItemMessage[]; readonly more: boolean } | undefined>;
	/**
	 * Where one of its files is on this machine, brought there if it wasn't; `size`: it has more than `most` bytes, and isn't
	 * brought. `undefined`: it isn't of that conversation.
	 */
	file(
		person: PersonId,
		conversation: string,
		file: string,
		most: number,
	): Promise<{ readonly path: string } | { readonly size: number } | undefined>;
	/** Whether the person put it away, here or in the service itself: archived, thrown away, or gone. */
	away(person: PersonId, conversation: string): Promise<boolean>;
};
export const ItemReaders = plugin("ram4.inbox").registry<ItemReader, readonly ItemReader[]>("readers", { version: 1 });
