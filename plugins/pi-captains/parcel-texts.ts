// What a collie is told of a message of its own on its way to a session. Each says what is known then, and what isn't as
// not known: the collie goes by it to give the same work to another session or not.

import type { SessionId } from "@earendil-works/pi-roam/v1";

/** The message, by how it starts, and the session it was for. */
type About = { readonly name: string; readonly to: SessionId; readonly text: string };
const start = (text: string) => JSON.stringify(text.length <= 120 ? text : `${text.slice(0, 120)}…`);
const who = ({ name, to }: About) => `${JSON.stringify(name)} (session ${to})`;

/** Kept back until the word that settles it. */
const WAIT = "Don't give that work to another until then.";

export const PARCEL_TEXTS = {
	/** Ten minutes on its way. */
	late: (one: About) =>
		`${who(one)} is open, but Pi hasn't said yet that it has your message, ${start(one.text)}. It is still being sent, so ` +
		"don't send it again nor start another session for it. You are told when it has it, or if it is given up.",
	arrived: (one: About) => `${who(one)} has now the message that was late, ${start(one.text)}.`,
	/** Two hours on its way: it is taken back, which may take as long. */
	givenUp: (one: About, hours: number) =>
		`Pi hasn't said in ${hours} hours that ${who(one)} has your message, ${start(one.text)}. It is sent no more, and is being ` +
		`taken back: you are told once it is certain that the session doesn't work on it. ${WAIT}`,
	/** Withdrawn by the collie ten minutes ago, with no answer. */
	unanswered: (one: About) =>
		`${who(one)} hasn't answered yet that it leaves your message, ${start(one.text)}, which you took back. What you tell it ` +
		`now waits for that. You are told once it is certain. ${WAIT}`,
	/** The session answered: it did nothing of it. */
	takenBack: (one: About) =>
		`It is certain now: ${who(one)} did nothing of your message, ${start(one.text)}, and doesn't have it to do any more. If ` +
		"that work is still needed, tell it again or give it to another.",
	/** The session answered: it had worked on it. */
	worked: (one: About) =>
		`${who(one)} had your message all the same, ${start(one.text)}, and worked on it before it could be taken back, whole or ` +
		"in part: look at what it did before you give that work to another.",
	archived: (one: About) =>
		`${who(one)} was archived before Pi said that it had your message, ${start(one.text)}. Archived, it does nothing, but it ` +
		"may have begun before. The message is sent no more, and is taken back if somebody restores the session.",
	deleted: (one: About) =>
		`${who(one)} was deleted before Pi said that it had your message, ${start(one.text)}. It does nothing any more, but it ` +
		"may have begun before. The message is sent no more.",
	moved: (one: About) =>
		`${who(one)} was moved out of your flock before Pi said that it had your message, ${start(one.text)}. You don't lead it ` +
		"any more and can't take the message back: it may have it, or get it yet, and work on it, and its report won't come to " +
		"you. Find out from your owner before you give that work to another.",
} as const;
