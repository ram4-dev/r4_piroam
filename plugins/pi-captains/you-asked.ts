// What a collie asked its owner by itself, with Pi's own `ask` or for a permission, and not with `show`: in the owner's
// chat it is a piece as any other, with its words and its answers. Pi has it, not the chat's store: it is read from the
// Inbox of whoever looks, and answered there. Pure, for the page.

import type { EpochMs, RequestId, SessionId } from "@earendil-works/pi-roam/v1";
import { plainOrCode } from "./plain.ts";
import type { Piece, PieceRow } from "./you-contract.ts";

/** One thing a session asks in its own conversation, that whoever looks may answer. */
export type Question = {
	readonly request: RequestId;
	readonly session: SessionId;
	readonly question: string;
	readonly why: string;
	/** The answers it offers; none: in their own words. `null`: it is no question, and Pi's own form answers it. */
	readonly choices: readonly string[] | null;
	readonly at: EpochMs;
};

/** No piece of the collie's may be called so (`readPiece`). */
const OWN = "ask:";
export const askedId = (request: string): string => `${OWN}${request}`;
export const requestOf = (piece: string): RequestId | undefined =>
	piece.startsWith(OWN) ? (piece.slice(OWN.length) as RequestId) : undefined;

/** The most characters of what is asked that stand as a title; a longer one is whole under its start. */
const TITLE = 90;

export function askedPiece({ request, question, why, choices, at }: Question): PieceRow {
	const isLong = question.length > TITLE;
	const text = [isLong ? question : "", why].filter(Boolean).join("\n\n");
	const piece: Piece = {
		...{ id: askedId(request), kind: "question", title: isLong ? plainOrCode(question, TITLE) : question },
		...(text === "" ? {} : { text }),
		...(choices === null ? {} : { actions: [...choices] }),
	};
	return { piece, rev: request, bornAt: at, changedAt: at, answer: null, seen: true, later: false };
}

/** How it is answered: by one of its buttons, in their own words, or in the chat with the flock, by Pi's form. */
export const answeredBy = ({ id, actions }: Piece): "buttons" | "words" | "flock" | undefined =>
	requestOf(id) === undefined ? undefined : actions === undefined ? "flock" : actions.length > 0 ? "buttons" : "words";
