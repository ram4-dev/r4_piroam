// The plugin's two things. `Jaula`, one in Pi: the machines where sessions work shut in, what they may use there, what a
// person allowed and what stays open. `Cage`, the machine of one shut-in session, kept in it and made by the server alone.
// Only people open anything: agents have one act on each, asking and getting in.

import {
	admin,
	arr,
	bool,
	EpochMs,
	type IdOf,
	int,
	lit,
	method,
	obj,
	oneOf,
	type RequestId,
	Server,
	SessionId,
	type Static,
	str,
	union,
	viewer,
} from "@earendil-works/pi-roam/v1";
import { Machine, MachineId } from "@earendil-works/pi-roam/v1/environments";
import { messages } from "./messages.ts";
import { jaulaPlugin } from "./plugin.ts";

export const MODES = ["read", "write", "port"] as const;
/** What is opened: a file or folder to read, or to write in; or a service of the machine, by its port. */
export const Mode = oneOf(...MODES);
export type Mode = Static<typeof Mode>;

/** For how long: an hour, while the session lasts, or for every session of that machine. */
export const LASTS = ["hour", "session", "machine"] as const;
export const Lasts = oneOf(...LASTS);
export type Lasts = Static<typeof Lasts>;

/** A full path, or a port: the server says in words what is wrong with another. */
export const What = str({ min: 1, max: 1_000 });

export const Grant = obj({
	id: str(),
	/** `""`: every session of the machine. */
	session: str(),
	/** That session's name then. */
	name: str(),
	machine: MachineId,
	what: str(),
	mode: Mode,
	at: EpochMs,
	/** 0: until someone takes it back. */
	until: int(),
	/** Who allowed it. */
	who: str(),
	/** What the agent said it was for; `""`: a person did it by themselves. */
	why: str(),
});
export type Grant = Static<typeof Grant>;

export const ACTS = ["on", "off", "allowed", "takenBack", "ended", "free", "shut", "accounts", "failed"] as const;
export const LogRow = obj({
	id: str(),
	at: EpochMs,
	act: oneOf(...ACTS),
	/** Who; `""`: Pi by itself. In `failed`, the request. */
	who: str(),
	/** The machine's or the session's name. */
	name: str(),
	/** What was opened, and how. */
	what: str(),
});
export type LogRow = Static<typeof LogRow>;

/** What sessions may use of the accounts signed in on a machine: GitHub's, and those of Claude Code, Codex and the like. */
export const Accounts = obj({ github: bool(), agents: bool() });
export type Accounts = Static<typeof Accounts>;

/** Why no cage can be made on a machine: a code of `enter.sh` with what it said; `""`: it can. */
export const Trouble = obj({ why: str(), detail: str() });
export type Trouble = Static<typeof Trouble>;

export const MachineNow = obj({
	machine: MachineId,
	name: str(),
	on: bool(),
	accounts: Accounts,
	/** Its sessions that are shut in; where it is off, those that couldn't be let out yet. */
	sessions: int(),
	trouble: Trouble,
	/** Whether what listens on the machine can be closed to them (it takes python3). */
	closesPorts: bool(),
});
export type MachineNow = Static<typeof MachineNow>;

/** One whose cage couldn't be made, or that can get out of it. */
export const Troubled = obj({ session: SessionId, name: str(), cage: str(), trouble: Trouble });
/** One that a person let out. */
export const Loose = obj({ session: SessionId, name: str(), who: str(), at: EpochMs });

export const View = obj({
	machines: arr(MachineNow),
	grants: arr(Grant),
	loose: arr(Loose),
	troubled: arr(Troubled),
	/** The plugins of this Pi that nobody looked at: any may reach a machine without going through a cage. */
	unknown: arr(str()),
	/** The newest of it, and how many there are. */
	log: arr(LogRow),
	logged: int(),
});
export type View = Static<typeof View>;
export const EMPTY: View = { machines: [], grants: [], loose: [], troubled: [], unknown: [], log: [], logged: 0 };

export const Jaula = jaulaPlugin.thing("jaula", {
	version: 1,
	state: { view: View },
	methods: {
		/** Shuts in the sessions that work on the machine, or lets them all out. Refused where no cage can be made. */
		turn: method(obj({ machine: MachineId, on: bool() })),
		/** How many sessions that work on the machine couldn't commit in a cage: their folder goes by a .git outside. */
		outside: method(obj({ machine: MachineId }), int()),
		setAccounts: method(obj({ machine: MachineId, accounts: Accounts })),
		takeBack: method(obj({ grant: str() })),
		/** Shuts in again one that was let out. */
		shut: method(obj({ session: SessionId })),
	},
	ticks: {
		read: { label: messages.message("tickRead"), for: "people", gives: ["view"], atLeast: admin },
		edit: {
			label: messages.message("tickEdit"),
			for: "people",
			gives: ["read", "turn", "outside", "setAccounts", "takeBack", "shut"],
			atLeast: admin,
		},
	},
	input: obj({}),
	seed: { name: "Jaula", input: {} },
});

/** What a worker shows Pi's server to be let through to its session's cage; `name`: which cage it is to be by now. */
export const Ticket = obj({ socket: str(), ticket: str(), name: str() });
export type Ticket = Static<typeof Ticket>;

export const CageNow = obj({
	/** The machine it is on. */
	on: str(),
	machine: MachineId,
	folder: str(),
	accounts: Accounts,
	grants: arr(Grant),
	/** Why it couldn't be made the last time. */
	trouble: Trouble,
	/** What was closed of the machine's own services: ports; whether it could be done at all. */
	closed: arr(int()),
	closes: bool(),
	/** Whether `closed` was seen: it isn't until the cage is used. */
	seen: bool(),
	/** The .git that its folder goes by, when it is outside: there git only reads. `""`: none, or not known yet. */
	repo: str(),
	/** The requests that a person allowed and couldn't be opened, as far back as the log goes. */
	failed: arr(str()),
});
export type CageNow = Static<typeof CageNow>;

export const Cage = jaulaPlugin.thing("cage", {
	implements: Machine,
	version: 1,
	state: { now: CageNow },
	methods: {
		allow: method(obj({ what: What, mode: Mode, lasts: Lasts })),
		takeBack: method(obj({ grant: str() })),
		/** Lets the session out: it works on the machine as if there were no cage, until a person shuts it in again. */
		free: method(obj({})),
		/** Makes the cage anew: ends what runs in it. */
		again: method(obj({})),
		/** For the session's own agents: the way in. */
		ready: method(obj({}), Ticket),
		/** For the session's own agents: refuses in words what couldn't be opened, before a person is asked. */
		check: method(obj({ what: What, mode: Mode })),
		/** For the session's own agents: that they asked for something, so that the answer is done. */
		asked: method(obj({ request: str<RequestId>({ min: 1, max: 200 }) })),
	},
	ticks: {
		see: { label: messages.message("tickSee"), for: "people", gives: ["now"], atLeast: viewer },
		open: {
			label: messages.message("tickOpen"),
			for: "people",
			gives: ["see", "allow", "takeBack", "free", "again"],
			atLeast: admin,
		},
		reach: {
			label: messages.message("tickReach"),
			for: "agents",
			gives: ["now", "ready", "check", "asked"],
			atLeast: viewer,
		},
	},
	input: obj({}),
});
export type CageId = IdOf<typeof Cage>;

/** Whether a person let `session` out of its cage, on a machine that is on: its chat tells whoever reads it. */
export const Out = jaulaPlugin.remote("out", {
	version: 1,
	params: { session: SessionId },
	hostAddress: () => Server(),
	admission: obj({}),
	state: { out: bool() },
});

/** An agent asks a person to open something of the machine to its session. */
export const Opening = jaulaPlugin.request("opening", {
	version: 1,
	input: obj({ what: What, mode: Mode, on: str({ max: 200 }) }),
	answer: obj({ lasts: union([lit("hour"), lit("session"), lit("machine")]) }),
	answeredBy: { atLeast: admin },
	raisedBy: "agents",
	workerRaise: true,
	title: messages.message("askTitle"),
	// In no language: the form says it in the reader's.
	describe: ({ what, on }) => `${what} (${on})`,
	lasts: 24 * 60 * 60 * 1000,
	toAgent: (outcome) =>
		outcome.kind === "resolved"
			? "A person said yes. If it could be opened, your cage lists it from now on. The cage was made again with it, so what you had left running in it ended: start it again if you need it."
			: outcome.kind === "declined"
				? `A person said no${outcome.why === undefined ? "" : `: ${outcome.why}`}. Go on without it, or say in your answer what can't be done.`
				: undefined,
});
