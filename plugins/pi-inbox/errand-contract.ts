// Talking with an agent about something of the Inbox. For people alone: an agent gets a copy of what its person gave it,
// as an input of theirs, and a thing in its session (`ReadingKind`) to read that one again, while its person leaves it.

import {
	arr,
	bool,
	type Ctx,
	int,
	method,
	obj,
	oneOf,
	opt,
	type PersonId,
	type PiRoamPrincipal,
	Server,
	Session,
	SessionId,
	type Static,
	str,
	viewer,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import type { LocationChoiceInput } from "@earendil-works/pi-roam/v1/sessions";
import { messages } from "./messages.ts";
import { inboxPlugin } from "./plugin.ts";

/** `starting`: it is being given; `stopped`: whoever had it was stopped, or is gone, and said nothing. */
export const ERRAND_STATES = ["starting", "working", "answered", "failed", "stopped"] as const;
const About = { source: str({ min: 1, max: 40 }), conversation: str({ min: 1, max: 2_000 }) };
export const Whom = obj({ to: oneOf("new", "session", "collie"), id: str({ max: 200 }), name: str({ max: 400 }) });
export type Whom = Static<typeof Whom>;
/** What is kept of one: who has it and how it goes. Of what it is about, only who and what, as its row says. */
export const ERRAND = {
	...{ id: str({ min: 1, max: 80 }), ...About, session: str(), name: str() },
	...{ who: str(), subject: str(), state: oneOf(...ERRAND_STATES) },
	/** When it was given, and when it was answered, failed or was stopped (0: not yet). */
	...{ at: int(), ended: int() },
	/** The person saw how it ended: it asks for nothing more. `over`: what it was about is done with, too. */
	...{ seen: bool(), over: bool() },
	/** The session was made for this, so whatever it does is about it. */
	own: bool(),
	/** The thing it reads the item through; `""`: it can't, or no more. */
	reading: str(),
	/** It was put away already when it was given: only later does putting it away end what may be read. */
	away: bool(),
	/** It was made for this and may do nothing but read it and leave a draft: its person hasn't let it work. */
	locked: bool(),
	/** An answer it wrote for the person to look at and send, until it is in the box they write in. */
	written: str(),
};
export const Errand = obj(ERRAND);
export type Errand = Static<typeof Errand>;
export const Asked = obj({
	...{ id: ERRAND.id, ...About, whom: Whom, wants: str({ min: 1, max: 20_000 }) },
	...{ who: str({ max: 400 }), subject: str({ max: 1_000 }) },
	/** It may read it again, with what comes later in it. */
	reads: bool(),
	given: obj({ text: str({ max: 60_000 }), link: opt(str({ max: 4_000 })), files: opt(arr(str({ max: 400 }))) }),
});
export type Asked = Static<typeof Asked>;
export const Errands = inboxPlugin.remote("errands", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: {
		mine: obj({
			errands: arr(Errand),
		}),
	},
	methods: {
		/** The same `id` is one errand, however many times it is asked. */
		give: method(Asked, Errand),
		/** The draft it wrote, once: whoever takes it puts it in the box. `""`: there is none. */
		take: method(obj({ id: ERRAND.id }), obj({ text: str() })),
		/** From now on it reads nothing more of it. */
		cut: method(obj({ id: ERRAND.id })),
		/** Lets it work as any other session does, on its machine and with its tools. */
		work: method(obj({ id: ERRAND.id })),
		/** What it was about is done with: it reads nothing more, and is told no more. */
		close: method(obj({ id: ERRAND.id })),
		/** The person saw how it ended, or wants it to ask again. */
		see: method(obj({ id: ERRAND.id, seen: bool() })),
	},
});

/** In the transcript, what the person gave: drawn as theirs, with what it is about folded. */
export type ErrandData = { id: string; about: string; wants: string; given: string };
export const ErrandEntry = inboxPlugin.entry<ErrandData>("errand");
/** On the session's worker, for the server alone: how an errand goes there. */
export const Heard = inboxPlugin.remote("heard", {
	version: 1,
	params: { session: SessionId },
	hostAddress: ({ session }) => Session({ session }),
	admission: obj({}),
	methods: {
		of: method(obj({ id: ERRAND.id }), obj({ state: oneOf("waiting", "working", "answered", "ended", "unknown") })),
	},
});

const Page = obj({
	messages: arr(
		obj({
			...{ id: str(), who: str(), at: int(), mine: bool(), text: str() },
			files: arr(obj({ id: str(), name: str(), type: str(), size: int() })),
		}),
	),
	/** There are older ones, or some were cut to fit. */
	more: bool(),
});
export type Page = Static<typeof Page>;
/** As much of a file as goes at once, in letters of base64. */
export const PIECE = 1_000_000;
/** In the session of an errand: its agent, and nobody else, reads that item through it, and leaves its draft. */
export const ReadingKind = inboxPlugin.thing("reading", {
	version: 1,
	state: { here: bool() },
	methods: {
		read: method(obj({}), Page),
		file: method(
			obj({ file: str({ max: 1_000 }), from: int({ min: 0 }) }),
			obj({ data: str(), size: int(), locked: bool() }),
		),
		draft: method(obj({ text: str({ min: 1, max: 20_000 }) })),
	},
	ticks: {
		look: { label: messages.message("tickRead"), for: "all", gives: ["here"], atLeast: viewer },
		use: {
			label: messages.message("tickReading"),
			for: "agents",
			gives: ["here", "read", "file", "draft"],
			atLeast: viewer,
		},
	},
	input: obj({}),
});

/** In a session made for an errand, until its person lets it work: every tool but `ReadingKind`'s is refused. */
export const LockKind = inboxPlugin.thing("lock", {
	version: 1,
	state: { here: bool() },
	methods: {},
	ticks: { look: { label: messages.message("tickRead"), for: "all", gives: ["here"], atLeast: viewer } },
	input: obj({}),
});

type Root = Ctx<PiRoamPrincipal>;
/** Who chooses the machine of a session made for an errand (Balancer), from a copy of this. Without one, Pi's own way. */
export type ErrandPlacer = {
	place(
		asked: { readonly home: WorkspaceId; readonly owner: PersonId; readonly usual: LocationChoiceInput | null },
		make: (location: LocationChoiceInput) => Promise<SessionId>,
		root: Root,
	): Promise<{ readonly session: SessionId } | string | null>;
};
export const ErrandPlacers = inboxPlugin.registry<ErrandPlacer, ErrandPlacer | undefined>("placers", { version: 1 });
/** Whose session is the collie's at a place of Collies, from a copy of this. */
export type ErrandCaptains = {
	captainAt(place: WorkspaceId, root: Root): Promise<{ readonly captain: SessionId } | null>;
};
export const ErrandCaptainsRegistry = inboxPlugin.registry<ErrandCaptains, ErrandCaptains | undefined>("captains", {
	version: 1,
});
