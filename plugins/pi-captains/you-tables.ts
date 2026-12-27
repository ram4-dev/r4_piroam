// What the server keeps of the owners' chats: their pieces, what was said, and which files the pieces show.

import {
	arr,
	bool,
	EpochMs,
	eq,
	int,
	json,
	nul,
	PersonId,
	query,
	SessionId,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { LogbookId } from "./contract.ts";
import { captainsPlugin } from "./plugin.ts";
import { Answer, type Ask, type Exchange, Piece, Reply } from "./you-contract.ts";

export const Pieces = captainsPlugin.table("you-pieces", {
	version: 1,
	columns: {
		logbook: LogbookId,
		id: str(),
		rev: str(),
		/** Its owner isn't done with it: it waits for them, or went wrong and they didn't see it (`isKept`). */
		waits: bool(),
		piece: json(Piece, { version: 1 }),
		bornAt: EpochMs,
		changedAt: EpochMs,
		answer: json(union([Answer, nul()]), { version: 1 }),
		seen: bool(),
		later: bool(),
	},
	key: ["logbook", "id"],
	indexes: { by_rev: ["logbook", "rev"], by_waits: ["logbook", "waits", "rev"] },
});

export const Talk = captainsPlugin.table("you-talk", {
	version: 1,
	columns: {
		logbook: LogbookId,
		id: str(),
		how: str<Exchange["how"]>(),
		piece: str(),
		title: str(),
		text: str(),
		person: PersonId,
		name: str(),
		at: EpochMs,
		/** The page's: the same one again is the same thing said once. */
		request: str(),
		sent: bool(),
		reply: json(union([Reply, nul()]), { version: 1 }),
	},
	key: ["logbook", "id"],
	indexes: { by_request: ["logbook", "person", "request"], by_sent: ["logbook", "person", "sent"] },
});

/** Until when what a collie said in the chat with its flock is in its owner's too. */
export const Told = captainsPlugin.table("you-told", {
	version: 1,
	columns: { logbook: LogbookId, at: EpochMs },
	key: ["logbook"],
});

/** When it last said something there that is not in its owner's: a later run that shows something doesn't count for it. */
export const Alone = captainsPlugin.table("you-alone", {
	version: 1,
	columns: { logbook: LogbookId, at: int() },
	key: ["logbook"],
});

/** The files a collie sent, by what is in them (`you-disk.ts`): its own to show, whoever else has the same. */
export const Files = captainsPlugin.table("you-files", {
	version: 1,
	columns: {
		logbook: LogbookId,
		kept: str(),
		type: str(),
		size: int(),
		at: EpochMs,
		/** A piece or an answer has shown it: it goes with the last one that does. */
		shown: bool(),
	},
	key: ["logbook", "kept"],
	indexes: { by_kept: ["kept"] },
});

/** What waits in a chat, as it is asked in Pi's Inbox (`you-asks.ts`). */
export const Asks = captainsPlugin.table("you-asks", {
	version: 1,
	columns: {
		logbook: LogbookId,
		/** Of this question alone: the piece may ask another later. */
		key: str(),
		/** The piece's. */
		id: str(),
		captain: SessionId,
		question: str(),
		why: str(),
		choices: json(arr(str()), { version: 1 }),
		/** Pi's; "": not known yet. */
		request: str(),
		state: str<Ask["state"]>(),
		/** Something is to be done about it still. */
		open: bool(),
	},
	key: ["logbook", "key"],
	indexes: { by_id: ["logbook", "id"], by_open: ["open", "key"] },
});

/** What Pi took for a collie and it may not have read: it waits in its queue (`owed-desk.ts`). */
export const Sent = captainsPlugin.table("you-sent", {
	version: 1,
	columns: { logbook: LogbookId, id: str() },
	key: ["logbook", "id"],
});

export type Book = { readonly logbook: LogbookId };

export const newestPieces = ({ logbook }: Book) =>
	query(Pieces)
		.where((row) => eq(row.logbook, logbook))
		.orderBy((row) => row.rev, "desc");
export const newestTalk = ({ logbook }: Book) =>
	query(Talk)
		.where((row) => eq(row.logbook, logbook))
		.orderBy((row) => row.id, "desc");
