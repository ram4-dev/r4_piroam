// What the person answers about what was marked as important, for whoever answered it alone (feedback.server.ts).

import { arr, bool, int, method, obj, oneOf, Server, type Static, str } from "@earendil-works/pi-roam/v1";
import { inboxPlugin } from "./plugin.ts";

/**
 * `text`: what sorting would send of it is kept. Without words: it is about codes or ways in (`private`), the person left
 * them out (`out`), it was deleted since (`gone`), they always wants to hear of who writes, so it is never sent (`always`), or there are none that could
 * go (`none`).
 */
export const KEPT = ["text", "private", "out", "gone", "always", "none"] as const;
/** Those whose messages are said to be important or not. */
export const LEARNS = ["mail", "whatsapp"] as const;
export const learns = (source: string): source is (typeof LEARNS)[number] => LEARNS.includes(source as never);
/** How many are kept, and for how many days: the oldest are let go. */
export const MOST = [500, 2_000, 10_000] as const;
export const DAYS = [90, 365, 1_095] as const;

/** `ask`: whether to be asked when something is done with. */
const SETTING = { ask: bool(), most: int({ min: 1, max: MOST[2] }), days: int({ min: 1, max: DAYS[2] }) };
export const Setting = obj(SETTING);
export type Setting = Static<typeof Setting>;
export const DEFAULTS: Setting = { ask: true, most: MOST[1], days: DAYS[1] };

/** What had been decided: `""`, nobody knows any more. */
const Marked = oneOf("yes", "no", "");
const DECIDED = {
	marked: Marked,
	/** What it went by: a rule of its service's (`direct`, `mention`, `first`, `muted`, `none`), and how it was said. */
	rule: str({ max: 40 }),
	reason: str({ max: 120 }),
};
export const ANSWER = {
	id: str({ min: 1, max: 100 }),
	/** When it was answered, and when the message came. */
	at: int(),
	came: int(),
	source: oneOf(...LEARNS),
	...DECIDED,
	by: oneOf("rule", "model"),
	/** Of a model: which; and the version of what decided. */
	model: str(),
	version: str(),
	/** What the person says. */
	important: bool(),
	/** By a mark that says nothing of them (`nameOf`, feedback.server.ts). */
	sender: str(),
	conversation: str(),
	message: str(),
	account: str(),
	kept: oneOf(...KEPT),
	/** What a model would be sent of it, masked; all `""` when nothing was kept. */
	from: str(),
	subject: str(),
	text: str(),
	/** While they want it among what needs them: its conversation, as its service calls it; `""`: no longer, or never. */
	raised: str(),
};
export const Answer = obj(ANSWER);
export type Answer = Static<typeof Answer>;

const Of = {
	source: oneOf(...LEARNS),
	conversation: str({ min: 1, max: 2_000 }),
	came: int(),
};
export const Counts = obj({
	all: int(),
	/** Of those of which it is known what had been decided: right, marked for nothing, and missed. */
	right: int(),
	extra: int(),
	missed: int(),
});
export type Counts = Static<typeof Counts>;

const Raised = obj({
	...{ id: str(), source: oneOf(...LEARNS), conversation: str(), at: int() },
	row: obj({ who: str(), subject: str(), start: str(), group: bool() }),
});
export type Raised = Static<typeof Raised>;
/** For people: an agent gets nothing of it. */
export const Feedback = inboxPlugin.remote("feedback", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	/** `beat`: up when there is something to read again. */
	state: { feedback: obj({ ...SETTING, beat: int() }) },
	methods: {
		/** Whether to ask about this one: not if it is off, nor always of whom they answered the same several times. */
		asks: method(obj(Of), bool()),
		/** Keeps what they said, once for each message. Gives its id, to take it back. */
		answer: method(
			obj({
				...Of,
				...DECIDED,
				important: bool(),
				/** To have it among what needs them. */
				raise: bool(),
			}),
			obj({ id: str(), raised: bool() }),
		),
		/** What they said was important and nobody had marked, until it is done with. */
		raised: method(obj({}), arr(Raised)),
		/** Done with, or not after all. */
		raise: method(obj({ id: str({ max: 100 }), conversation: str({ max: 2_000 }), up: bool() })),
		/** Newest first; `wrong`: only where they didn't agree. */
		page: method(
			obj({ wrong: bool(), skip: int({ min: 0 }), limit: int({ min: 1, max: 500 }) }),
			obj({ rows: arr(Answer), more: bool() }),
		),
		counts: method(obj({}), Counts),
		correct: method(obj({ id: str({ max: 100 }), important: bool() })),
		/** One, or all of them. */
		forget: method(obj({ id: str({ max: 100 }) })),
		forgetAll: method(obj({})),
		/** How many would be let go of with these. */
		over: method(Setting, int()),
		set: method(Setting),
	},
});
