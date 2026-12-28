// The person's answers as examples for the model that sorts, for them alone: off until they see which would go, and to
// whom, and say yes (examples.server.ts).

import { arr, bool, int, method, obj, oneOf, opt, Server, type Static, str } from "@earendil-works/pi-roam/v1";
import { Answer } from "./feedback.contract.ts";
import { inboxPlugin } from "./plugin.ts";

const Arm = obj({ right: int(), lost: int(), extra: int(), none: int() });
export const Result = obj({
	at: int(),
	model: str(),
	count: int(),
	without: Arm,
	with: Arm,
	verdict: oneOf("better", "worse", "same"),
});
export type Result = Static<typeof Result>;
const State = obj({
	/** They said yes, and it still goes where they agreed. */
	on: bool(),
	/** Who sorts now, that would get them; `""`: sorting is off. */
	host: str(),
	provider: str(),
	/** While it is being measured: how many of how many. */
	done: int(),
	total: int(),
	/** Why the last measure gave nothing: too few answers, the day's most, one that was deleted or changed, or the model. */
	short: oneOf("", "few", "most", "gone", "model"),
	result: opt(Result),
	beat: int(),
});
export type State = Static<typeof State>;
export const Examples = inboxPlugin.remote("examples", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { examples: State },
	methods: {
		/** All that could go now, newest first, as it would. */
		pool: method(obj({ limit: int({ min: 1, max: 500 }) }), obj({ rows: arr(Answer), count: int() })),
		/** With `to`, what the person read, on; without it, off. */
		turn: method(obj({ to: opt(obj({ provider: str({ min: 1, max: 200 }), host: str({ min: 1, max: 300 }) })) })),
		/** Asks the model about some of the answers, without examples and with them. It counts in the day's most. */
		measure: method(obj({})),
	},
});
