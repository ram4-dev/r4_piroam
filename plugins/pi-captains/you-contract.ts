// The owner's own chat with their collie ("You"): the pieces it shows them, what they said, and what it answered. A
// contract and tables of its own, beside the logbook's: whoever reads the logbook reads this, only the collie shows, and
// only a person who may write to it answers.

import {
	arr,
	bool,
	bytes,
	EpochMs,
	int,
	lit,
	method,
	nul,
	num,
	obj,
	oneOf,
	opt,
	PersonId,
	queries,
	Server,
	SessionId,
	type Static,
	str,
	union,
	unknown,
	WorkspaceId,
	whileFollowed,
} from "@earendil-works/pi-roam/v1";
import { LogbookId } from "./contract.ts";
import { captainsPlugin } from "./plugin.ts";
import { PART_BYTES } from "./you-media.ts";
import { KINDS, STAGES } from "./you-pieces.ts";

/** A piece as `readPiece` leaves it: its bounds, and what each kind has, are checked there. */
export const Piece = obj({
	/** The collie's own; the same one again changes the piece in its place. */
	id: str(),
	kind: oneOf(...KINDS),
	title: opt(str()),
	text: opt(str()),
	/** How it is called in passing: "the logo". */
	short: opt(str()),
	/** The session of the flock behind it, and where the detail is. */
	session: opt(str()),
	report: opt(str()),
	stage: opt(oneOf(...STAGES)),
	/**
	 * `path`: on the collie's machine. `kept`: this server's copy, by which `You.address` tells where to see it; put by
	 * the server alone, and none once it had to make room.
	 */
	files: opt(arr(obj({ path: str(), label: opt(str()), kept: opt(str()) }))),
	actions: opt(arr(str())),
	/** The one the collie recommends, from 1. */
	pick: opt(int()),
	/** It costs money or can't be undone. */
	spends: opt(bool()),
	value: opt(str()),
	series: opt(arr(obj({ label: str(), value: num() }))),
	url: opt(str()),
	/** What the collie said besides as that run ended, whole, as it wrote it: put by the server alone. */
	also: opt(str()),
});
export type Piece = Static<typeof Piece>;

/** `what`: "" where they chose not to answer. */
export const Answer = obj({ what: str(), person: PersonId, name: str(), at: EpochMs });
export type Answer = Static<typeof Answer>;

const PIECE_ROW = {
	piece: Piece,
	/** Another one with each change, a later one after it: which version its owner had in front of them. */
	rev: str(),
	bornAt: EpochMs,
	changedAt: EpochMs,
	/** `null`: none, or it asks nothing. */
	answer: union([Answer, nul()]),
	seen: bool(),
	later: bool(),
};
export const PieceRow = obj(PIECE_ROW);
export type PieceRow = Static<typeof PieceRow>;

/** What the collie answered: a `text`, or its plain words where it showed none. */
export const Reply = obj({ piece: Piece, at: EpochMs });

/** One thing a person said, and what the collie answered. */
export const Exchange = obj({
	/** A later one sorts after it. */
	id: str(),
	/** They took one of a piece's answers, or wrote; `also`: the collie's own words, besides what it showed. */
	how: oneOf("answer", "say", "also"),
	/** The piece it is about, and what that was called then; `CHAT` and "": none in particular. */
	piece: str(),
	title: str(),
	/** Of an answer, "": they chose not to give one. */
	text: str(),
	person: PersonId,
	name: str(),
	at: EpochMs,
	/** Whether it reached the collie. */
	sent: bool(),
	reply: union([Reply, nul()]),
});
export type Exchange = Static<typeof Exchange>;

const PieceKey = str({ min: 1, max: 100 });
const RequestId = str({ min: 1, max: 200 });
/** The longest thing a person writes at once. */
export const SAID_MAX = 4_000;
const SaidText = str({ min: 1, max: SAID_MAX });

/** Backwards in time, from `before`; `words`: only those with all of them, whatever their case and accents. */
const Past = obj({ before: opt(str({ max: 100 })), words: opt(str({ max: 200 })) });
const PastPieces = obj({ rows: arr(PieceRow), before: opt(str()) });
const PastTalk = obj({ rows: arr(Exchange), before: opt(str()) });

/** What became of an answer: `already`, somebody gave that one; `changed`, the piece is another by now. */
export const Answered = union([
	obj({ kind: oneOf("taken", "changed") }),
	obj({ kind: lit("already"), answer: Answer }),
]);
/** The answer the piece has, where it was given one that still holds. */
export const Shown = obj({ answer: union([Answer, nul()]) });

const LATER = { id: PieceKey, later: bool() };
const SEEN = { id: PieceKey, rev: str() };
const ANSWER = { id: PieceKey, rev: str(), choice: str({ min: 1, max: 100 }), requestId: RequestId };
const SAY = { id: opt(PieceKey), text: SaidText, requestId: RequestId };
/** One part of a file; `upload`: the sender's name for it, `at`: where in the file the part goes. */
const UPLOAD = {
	upload: str({ min: 1, max: 100 }),
	as: oneOf("image", "video"),
	size: int({ min: 0 }),
	at: int({ min: 0 }),
	bytes: bytes({ max: PART_BYTES }),
};
/** `again`: it is to be sent from its start, as the server was not there for the parts before. */
export const Uploaded = union([obj({ kind: oneOf("more", "again") }), obj({ kind: lit("kept"), kept: str() })]);
const Kept = str({ min: 1, max: 100 });
/** The most kept of what a collie says besides. */
export const ALSO_MAX = 20_000;
const SETTLE = {
	/** When the last thing it said before this run was said; 0: nothing. */
	before: int(),
	/** What it said besides, of the piece shown last; `run`: which run, once each. `cut`: there was more. */
	also: opt(obj({ id: str(), run: str(), text: str({ max: ALSO_MAX }), cut: bool() })),
	said: arr(str(), { max: 100 }),
	text: str({ max: SAID_MAX }),
	at: EpochMs,
};

const ToldTo = obj({ at: int(), alone: int() });

/** The chat of logbook `thing`, as seen at `workspace`. */
export const You = captainsPlugin.remote("you", {
	version: 1,
	params: { workspace: WorkspaceId, thing: LogbookId },
	hostAddress: () => Server(),
	admission: obj({}),
	state: {
		/** All that wait and the newest others, in the order to look at them (`inOrder`). */
		pieces: whileFollowed(arr(PieceRow)),
		/** The newest first. */
		talk: whileFollowed(arr(Exchange)),
		/**
		 * What the collie said in the chat with its flock up to `at` is here too, except something it said at `alone` and
		 * maybe before; 0: nothing.
		 */
		told: whileFollowed(ToldTo),
	},
	methods: {
		pastPieces: method(Past, PastPieces),
		pastTalk: method(Past, PastTalk),
		/** Where to see a piece's file, for an `img` or a `video` of this page: signed for this caller, for a day. */
		address: method(obj({ kept: Kept }), obj({ url: str() })),
		/**
		 * The collie's own; refused for anyone else, its flock too. `piece`: as its model gave it (`readPiece`); `kept`:
		 * its files as `upload` kept them, in their order.
		 */
		show: method(obj({ piece: unknown(), kept: opt(arr(Kept, { max: 10 })) }), Shown),
		upload: method(obj(UPLOAD), Uploaded),
		drop: method(obj({ id: PieceKey })),
		/**
		 * Its run ended at `at`, with `text`, after it was told these: those it showed no answer to get that. Only of a run
		 * that showed something or answers them: any other is for its flock's chat alone.
		 */
		settle: method(obj(SETTLE)),
		/** A person's who may write to the collie; the retry of a `requestId` changes nothing. */
		answer: method(obj(ANSWER), Answered),
		say: method(obj(SAY)),
		later: method(obj(LATER)),
		/** They saw it as it was at `rev`. */
		seen: method(obj(SEEN)),
	},
});

const BOOK = { logbook: LogbookId };
/** Who said something, and to which session. */
const SPEAKER = { captain: SessionId, person: PersonId, name: str() };

/** One question of a chat, as Pi's Inbox has it. */
export const Ask = obj({
	logbook: LogbookId,
	key: str(),
	id: str(),
	captain: SessionId,
	question: str(),
	why: str(),
	choices: arr(str()),
	request: str(),
	/** `raising`: Pi may have it already; `over`: closed there with no answer, and not asked again; `closing`: to close. */
	state: oneOf("new", "raising", "open", "over", "closing"),
});
export type Ask = Static<typeof Ask>;
const BY = { person: PersonId, name: str() };
export const AskSettled = union([
	obj({ kind: lit("answered"), ...BY, text: str() }),
	obj({ kind: lit("declined"), ...BY, why: opt(str()) }),
	obj({ kind: lit("over") }),
]);
export type AskSettled = Static<typeof AskSettled>;
const ASK = { ...BOOK, key: str() };

/** Every collie's chat, for this server's code: it checks no caller. */
export const YouStore = captainsPlugin.local("you-store", {
	version: 1,
	params: {},
	members: {
		pieces: queries(PieceRow, { waiting: obj(BOOK), newest: obj(BOOK) }),
		talk: queries(Exchange, { newest: obj(BOOK) }),
		told: queries(int(), { one: obj(BOOK) }),
		alone: queries(int(), { one: obj(BOOK) }),
		pastPieces: method(obj({ ...BOOK, past: Past }), PastPieces),
		pastTalk: method(obj({ ...BOOK, past: Past }), PastTalk),
		/** `captain`: the session that asks its owner, where the piece does. */
		show: method(obj({ ...BOOK, piece: Piece, captain: opt(SessionId) }), Shown),
		reply: method(obj({ ...BOOK, about: str(), piece: Piece })),
		settle: method(obj({ ...BOOK, ...SETTLE })),
		drop: method(obj({ ...BOOK, id: str() })),
		answer: method(obj({ ...BOOK, ...SPEAKER, ...ANSWER }), Answered),
		say: method(obj({ ...BOOK, ...SPEAKER, ...SAY })),
		/** Those something is to be done about. */
		asks: queries(Ask, { open: obj({}) }),
		/** The one an answer as given goes through; `null`: none, or the answer can't be taken as it is. */
		askOf: method(obj({ ...BOOK, id: str(), rev: str(), choice: str() }), union([Ask, nul()])),
		/** Whether it is still to be asked; from here on Pi may have it. */
		askBegins: method(obj(ASK), bool()),
		askRaised: method(obj({ ...ASK, request: str() })),
		/** What became of it in Pi: once, whoever says it first. */
		settleAsk: method(obj({ ...ASK, settled: AskSettled })),
		/** What Pi took and the collie may not have read. */
		unread: method(obj(BOOK), arr(str())),
		read: method(obj({ ...BOOK, ids: arr(str()) })),
		later: method(obj({ ...BOOK, ...LATER })),
		seen: method(obj({ ...BOOK, ...SEEN })),
		/** The logbook is gone for good. */
		forget: method(obj(BOOK)),
		/** `most`: all this collie may keep, in bytes. */
		upload: method(obj({ ...BOOK, ...UPLOAD, most: int() }), Uploaded),
		/** A file a piece of it shows, and what it is; `null`: none does. */
		file: method(obj({ ...BOOK, kept: str() }), union([obj({ path: str(), type: str() }), nul()])),
		/** Lets go of what nobody shows. */
		tidy: method(),
	},
});

/** One thing the collie asked its owner by itself, with Pi's own tools, that is open still. */
export const Asked = obj({ request: str(), question: str(), at: EpochMs });
/** Those of the collie of logbook `thing`, for its own session alone: Pi tells it their ids and no words. */
export const OwnAsked = captainsPlugin.remote("own-asked", {
	version: 1,
	params: { thing: LogbookId },
	hostAddress: () => Server(),
	admission: obj({}),
	methods: { open: method(obj({}), arr(Asked)) },
});

/** What a person said, as the collie's transcript keeps it beside their name. */
export type SaidData = Pick<Exchange, "id" | "how" | "piece" | "title" | "text">;
export const OwnerSaid = captainsPlugin.entry<SaidData>("said");
