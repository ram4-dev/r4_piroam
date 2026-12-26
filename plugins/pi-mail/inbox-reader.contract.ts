// The contract with the Inbox to read one conversation for an agent its person is talking with: a copy of its `readers.ts`.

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
	/** Where one of its files is on this machine; `undefined`: it isn't of that conversation. */
	file(person: PersonId, conversation: string, file: string): Promise<{ readonly path: string } | undefined>;
};
export const ItemReaders = plugin("ram4.inbox").registry<ItemReader, readonly ItemReader[]>("readers", { version: 1 });
