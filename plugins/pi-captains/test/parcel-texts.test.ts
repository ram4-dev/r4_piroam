// Every word a collie gets of a message on its way, whole: each says only what is known in its case.
import assert from "node:assert/strict";
import { it } from "node:test";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { PARCEL_TEXTS } from "../parcel-texts.ts";

const one = { name: "Login", to: ids.session("s1"), text: "Fix the login." };
const who = '"Login" (session s1)';
const it_ = '"Fix the login."';
const WAIT = "Don't give that work to another until then.";
const CASES: { [Key in keyof typeof PARCEL_TEXTS]: string } = {
	late: `${who} is open, but Pi hasn't said yet that it has your message, ${it_}. It is still being sent, so don't send it again nor start another session for it. You are told when it has it, or if it is given up.`,
	arrived: `${who} has now the message that was late, ${it_}.`,
	givenUp: `Pi hasn't said in 2 hours that ${who} has your message, ${it_}. It is sent no more, and is being taken back: you are told once it is certain that the session doesn't work on it. ${WAIT}`,
	unanswered: `${who} hasn't answered yet that it leaves your message, ${it_}, which you took back. What you tell it now waits for that. You are told once it is certain. ${WAIT}`,
	takenBack: `It is certain now: ${who} did nothing of your message, ${it_}, and doesn't have it to do any more. If that work is still needed, tell it again or give it to another.`,
	worked: `${who} had your message all the same, ${it_}, and worked on it before it could be taken back, whole or in part: look at what it did before you give that work to another.`,
	archived: `${who} was archived before Pi said that it had your message, ${it_}. Archived, it does nothing, but it may have begun before. The message is sent no more, and is taken back if somebody restores the session.`,
	deleted: `${who} was deleted before Pi said that it had your message, ${it_}. It does nothing any more, but it may have begun before. The message is sent no more.`,
	moved: `${who} was moved out of your flock before Pi said that it had your message, ${it_}. You don't lead it any more and can't take the message back: it may have it, or get it yet, and work on it, and its report won't come to you. Find out from your owner before you give that work to another.`,
};

for (const [name, text] of Object.entries(CASES))
	it(`says of one that is ${name} what is known`, () =>
		assert.equal(PARCEL_TEXTS[name as keyof typeof PARCEL_TEXTS](one, 2), text));

it("names a long message by how it starts", () => {
	const text = "a".repeat(500);
	assert.ok(PARCEL_TEXTS.late({ ...one, text }).includes(`"${"a".repeat(120)}…"`));
});
