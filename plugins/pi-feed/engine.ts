// Where a model of a compatible endpoint is asked: a session of the feed's own, one for each person who chose one, in a place of its
// own. Nothing is ever said in it: it is only a worker that has the person's model provider as Pi itself gives it, so a
// provider of any kind can be asked, and its key stays with Pi's own code for providers. The place shows nothing else of
// Pi: no tools, and no network of agents. Its main conversation has no model, so what anybody wrote there would ask none.

import {
	bool,
	int,
	method,
	num,
	obj,
	oneOf,
	opt,
	Session,
	SessionId,
	type Static,
	str,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { ConversationKey, THINKING_LEVELS } from "@earendil-works/pi-roam/v1/harness";
import { feedPlugin } from "./plugin.ts";

/** No tick to make one: only this plugin does, as it is turned on. */
export const EnginePlace = feedPlugin.workspace("engine", { leaf: false, input: obj({}), showsThings: false });

const Model = { provider: str({ min: 1, max: 200 }), model: str({ min: 1, max: 200 }) };
/** One question: never written down on the way, nor by whoever answers. */
export const Question = obj({
	...Model,
	/** The machine the person's endpoint is at: to no other it goes. */
	host: str({ min: 1, max: 300 }),
	rules: str({ max: 60_000 }),
	text: str({ max: 400_000 }),
	most: int({ min: 1, max: 100_000 }),
	waitMs: int({ min: 1, max: 300_000 }),
	/** How much it thinks first; `off` with `hush`: it is told not to. */
	thinking: oneOf(...THINKING_LEVELS),
	hush: bool(),
});
export type Question = Static<typeof Question>;
export const Answer = obj({
	/** What was said; `""` with `failed`. */
	said: str(),
	/** Why it ended, as pi-ai says it. */
	stop: str(),
	/** Of its answer to the request; 0: there was none. */
	status: int(),
	/** It would have gone to another machine: nothing went out. */
	elsewhere: bool(),
	/** The model isn't there to be asked: nothing went out. */
	missing: bool(),
	failed: str(),
	input: num(),
	output: num(),
	cacheRead: num(),
	cacheWrite: num(),
});
export type Answer = Static<typeof Answer>;
/** Served by the session's worker, for the server alone. */
export const Asking = feedPlugin.remote("asking", {
	version: 1,
	params: { session: SessionId },
	hostAddress: ({ session }) => Session({ session }),
	admission: obj({}),
	methods: {
		/** Whether it has the model: asked before anything is counted, as it can take a while to start. */
		ready: method(obj(Model), bool()),
		ask: method(Question, Answer),
		/** Makes the conversation that has the model, where nobody writes. */
		aside: method(obj({}), ConversationKey),
	},
});
/** Whose it is, and for which model. */
export const ENGINE = { place: WorkspaceId, session: SessionId, provider: str(), model: str() };
export const Engine = obj(ENGINE);
export type Engine = Static<typeof Engine>;
export const EngineOrNone = obj({ engine: opt(Engine) });
