// The probe: what an adapter of RStack Factory would ask a session's worker, and a model that does as each input says.

import {
	bool,
	editor,
	int,
	method,
	nul,
	obj,
	oneOf,
	opt,
	plugin,
	Server,
	Session,
	SessionId,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { type ModelId, ModelProvider, type ProviderTypeId } from "@earendil-works/pi-roam/v1/providers";

export const probePlugin = plugin("ram4.factory-probe");

/** The attempt's message in its transcript. `boot`: the server that sent it, as the worker saw it on the link. */
export const AttemptEntry = probePlugin.entry<{ attempt: string; boot: string }>("attempt");

/** An attempt as its session has it on record. No field is read out of a message, except `detail`, kept to compare. */
export const Known = obj({
	status: oneOf("absent", "queued", "placed", "done", "unanswered"),
	reason: str(),
	detail: str(),
	/** Which server sent it, and which one asks now (`ctx.incarnation`: Chord mints one per server process). */
	sentBoot: str(),
	nowBoot: str(),
	/** Tokens the model answered in its run, failed requests included. */
	outputTokens: int(),
	/** The answer's entry, shared by every input its run answered; "": none. */
	answer: str(),
	/** When the run's last answer or error was written; 0: none. */
	endedAt: int(),
	/** What the worker noted when the run ended: whether its server was still there. */
	mark: oneOf("none", "server-there", "server-gone"),
	/**
	 * Inputs of others: placed in its own run, placed in the session before it, and waiting in the queue. `counted`, how
	 * those of its run are known: `live`, by Durable's list of the run it has now; `end`, by what the run's end told the
	 * worker; `guess`, only by the order of the entries (the worker died before it could note the end).
	 */
	counted: oneOf("none", "live", "end", "guess"),
	foreignInRun: int(),
	foreignBefore: int(),
	foreignQueued: int(),
	/** Those of its run by the order of the entries alone, whatever `counted` says: to see how often that is wrong. */
	foreignByOrder: int(),
	/** Whether a run has it now. */
	runs: bool(),
});
export type Known = Static<typeof Known>;

const Which = { attempt: str({ min: 1, max: 200 }) };
export const HOW = ["stop", "look-then-stop", "own-task", "own-task-continue"] as const;

/** One session's attempts, on that session's worker, for the server alone. */
export const Attempts = probePlugin.remote("attempts", {
	version: 1,
	params: { session: SessionId },
	hostAddress: ({ session }) => Session({ session }),
	admission: obj({}),
	methods: {
		/**
		 * `pinned`: the conversation of the first send, for one sent again; without it, the main one now. Refused
		 * (`forbidden`) once the session is sealed, unless it is in already: then it is how that one stands.
		 */
		send: method(obj({ ...Which, text: str({ min: 1 }), pinned: opt(str()) }), Known),
		/**
		 * What an adapter does before it archives: from here on no attempt gets in the session, whatever conversation it is
		 * sent to and whichever is the main one then, and those that are in are stopped or taken back in every
		 * conversation. In turn with the sends, and written down, so it holds after a restore. `foreign`: runs left alone,
		 * for somebody else is in them.
		 */
		seal: method(obj({}), obj({ stopped: int(), withdrawn: int(), foreign: int() })),
		/** How many times the attempt is in the session, whatever the conversation: in the transcript, and waiting. */
		copies: method(obj(Which), obj({ placed: int(), queued: int() })),
		/** The main conversation; `fresh`: makes another one, which is not the main one yet. */
		conversation: method(obj({ fresh: bool() }), str()),
		look: method(obj(Which), Known),
		/**
		 * Three ways to stop an attempt. `stop`: the session's Stop, once its run is seen to have it (the proof of
		 * concept's). `look-then-stop`: the same, unless an input of another is seen there. `own-task`: read and checked
		 * in one commit, and then only that run's task, not the conversation. `own-task-continue`: and what waited behind it
		 * gets a run of its own. `shared` in the answer: left running, with others in it.
		 */
		cancel: method(obj({ ...Which, how: oneOf(...HOW) }), obj({ shared: bool(), known: Known })),
		/** A message of somebody else, as a person's (`person`) or another plugin's. */
		foreign: method(
			obj({ id: str(), text: str(), person: opt(str()), whenBusy: oneOf("steer", "followUp") }),
			obj({}),
		),
		foreignState: method(obj({ id: str() }), obj({ status: str(), reason: str(), answer: str() })),
		/** All the session ever got: entries, inputs not settled and live tasks. */
		contents: method(obj({}), obj({ entries: int(), inputs: int(), tasks: int(), working: bool() })),
	},
});

/** Answers only while the server is there. */
export const Presence = probePlugin.remote("presence", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	methods: { here: method(obj({}), union([str(), nul()])) },
});

export const ProbeModel = probePlugin.thing("model", {
	implements: ModelProvider,
	version: 1,
	make: { atLeast: editor, for: "people" },
	ticks: {},
	input: obj({}),
});
export const PROBE_PROVIDER = "probe" as ProviderTypeId;
export const PROBE_MODEL = {
	id: "probe-1" as ModelId,
	name: "probe-1",
	api: "probe",
	provider: PROBE_PROVIDER,
	baseUrl: "http://localhost:0",
	reasoning: false,
	input: ["text"],
	cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
	contextWindow: 1_000_000,
	maxTokens: 64_000,
};

/** What an input can tell the model to do. */
export type Step =
	| { readonly say: string }
	/** Runs `sleep` in its shell, then answers after `rest` ms, or fails. */
	| { readonly sleep: number; readonly rest?: number; readonly fails?: string }
	/** Waits in its shell until the file `gate` is there, then answers after `rest` ms, or fails. */
	| { readonly gate: string; readonly rest?: number; readonly fails?: string }
	/** Answers, or fails, after that many ms. */
	| { readonly think: number; readonly fails?: string }
	/**
	 * Works for `ms` and leaves a sign of life in the file `beat` each 20 ms, and one line in `<beat>.starts` each time it
	 * begins. As a `command`; as one that is `stubborn` (it ignores every signal it can); as one that leaves the work to a
	 * `loose` program of its own, until the file `<beat>.stop` is there; or as the `model`'s own answer, which is short
	 * when it is asked for again.
	 */
	| { readonly beat: string; readonly ms: number; readonly as: "command" | "stubborn" | "loose" | "model" };
export const told = (step: Step) => `<<${JSON.stringify(step)}>>`;

/** Asked for at the next start: the cancels the server makes as soon as it lives (`<data folder>/cancel.json`). */
export type CancelAtStart = {
	readonly how: (typeof HOW)[number];
	readonly of: readonly { session: string; attempt: string }[];
};
