// What the plugin keeps: the machines that are on, each session's cage or that it was let out, what was closed to it, what
// people allowed, and the log.

import {
	arr,
	bool,
	type FacetHost,
	int,
	method,
	obj,
	oneOf,
	type PiRoamPrincipal,
	query,
	type Static,
	str,
	uuidv7,
} from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { ACTS, type CageId, EmptiedRepo, Grant, type Lasts, LogRow, type Mode } from "./contract.ts";
import { jaulaPlugin } from "./plugin.ts";

const MACHINE = {
	machine: str<MachineId>(),
	name: str(),
	on: bool(),
	github: bool(),
	agents: bool(),
	/** As its connection said when it was turned on: a cage is described without reaching the machine. */
	home: str(),
	uploads: str(),
	python: bool(),
};
export const MachineRow = obj(MACHINE);
export type MachineRow = Static<typeof MachineRow>;
const Machines = jaulaPlugin.table("machines", { version: 1, columns: MACHINE, key: ["machine"] });

const CAGE = {
	session: str(),
	name: str(),
	/** `""`: it was let out by `who`. */
	cage: str<CageId>(),
	machine: str<MachineId>(),
	folder: str(),
	who: str(),
	at: int(),
	/** Raised to have the cage made anew. */
	round: int(),
	why: str(),
	detail: str(),
};
export const CageRow = obj(CAGE);
export type CageRow = Static<typeof CageRow>;
const Cages = jaulaPlugin.table("cages", { version: 1, columns: CAGE, key: ["session"] });

/** A machine closed to a session: where the role was written, and which was there before (`""`: none). */
const SEAL = { session: str(), machine: str(), place: str(), had: str() };
export const Seal = obj(SEAL);
export type Seal = Static<typeof Seal>;
const Seals = jaulaPlugin.table("seals", { version: 1, columns: SEAL, key: ["session", "machine"] });

const Grants = jaulaPlugin.table("grants", {
	version: 1,
	columns: {
		id: str(),
		session: str(),
		name: str(),
		machine: str<MachineId>(),
		what: str(),
		mode: str<Mode>(),
		at: int(),
		until: int(),
		who: str(),
		why: str(),
	},
	key: ["id"],
});

/** What agents asked for and nobody answered yet, as far as was seen. */
const ASK = { request: str(), session: str() };
export const Ask = obj(ASK);
export type Ask = Static<typeof Ask>;
const Asks = jaulaPlugin.table("asks", { version: 1, columns: ASK, key: ["request"] });

const Repos = jaulaPlugin.table("repos", {
	version: 1,
	columns: { machine: str<MachineId>(), copy: str(), repo: str(), name: str(), at: int() },
	key: ["machine", "copy"],
});

const Log = jaulaPlugin.table("log", {
	version: 1,
	columns: { id: str(), at: int(), act: str<LogRow["act"]>(), who: str(), name: str(), what: str() },
	key: ["id"],
});
const LOGGED = 500;

export const Noted = obj({ act: oneOf(...ACTS), who: str(), name: str(), what: str() });
export type Noted = Static<typeof Noted>;
export type Lasting = Lasts;

export const All = obj({
	machines: arr(MachineRow),
	cages: arr(CageRow),
	seals: arr(Seal),
	grants: arr(Grant),
	asks: arr(Ask),
	repos: arr(EmptiedRepo),
	log: arr(LogRow),
});
export type All = Static<typeof All>;

export const Write = obj({
	machines: arr(MachineRow),
	cages: arr(CageRow),
	seals: arr(Seal),
	grants: arr(Grant),
	asks: arr(Ask),
	/** Sessions whose cage's row goes. */
	uncaged: arr(str()),
	unsealed: arr(obj({ session: str(), machine: str() })),
	ungranted: arr(str()),
	answered: arr(str()),
	repos: arr(EmptiedRepo),
	unrepoed: arr(obj({ machine: str<MachineId>(), copy: str() })),
	notes: arr(Noted),
});
export type Write = Static<typeof Write>;
export const NOTHING: Write = {
	machines: [],
	cages: [],
	seals: [],
	grants: [],
	asks: [],
	uncaged: [],
	unsealed: [],
	ungranted: [],
	answered: [],
	repos: [],
	unrepoed: [],
	notes: [],
};

export const Store = jaulaPlugin.local("store", {
	version: 1,
	params: {},
	members: {
		all: method(obj({}), All),
		/** All of it or none; answers the log as it is then. */
		write: method(Write, arr(LogRow)),
	},
});

export function serveStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(Store, (_params, self) => {
		const [machines, cages, seals] = [self.table(Machines), self.table(Cages), self.table(Seals)];
		const [grants, asks, log, repos] = [self.table(Grants), self.table(Asks), self.table(Log), self.table(Repos)];
		return {
			all: (_args, ctx) =>
				self.tx(async (tx) => {
					const all: All = { machines: [], cages: [], seals: [], grants: [], asks: [], repos: [], log: [] };
					for await (const row of tx.rows(machines, query(Machines))) all.machines.push(row);
					for await (const row of tx.rows(cages, query(Cages))) all.cages.push(row);
					for await (const row of tx.rows(seals, query(Seals))) all.seals.push(row);
					for await (const row of tx.rows(grants, query(Grants))) all.grants.push(row as Grant);
					for await (const row of tx.rows(asks, query(Asks))) all.asks.push(row);
					for await (const row of tx.rows(repos, query(Repos))) all.repos.push(row as EmptiedRepo);
					for await (const row of tx.rows(log, query(Log))) all.log.push(row as LogRow);
					all.log.sort((a, b) => (a.id < b.id ? 1 : -1));
					return all;
				}, ctx),
			write: (write, ctx) =>
				self.tx(async (tx) => {
					for (const session of write.uncaged) tx.delete(cages, { session });
					for (const key of write.unsealed) tx.delete(seals, key);
					for (const id of write.ungranted) tx.delete(grants, { id });
					for (const request of write.answered) tx.delete(asks, { request });
					for (const key of write.unrepoed) tx.delete(repos, key);
					for (const row of write.repos) tx.put(repos, row);
					for (const row of write.machines) tx.put(machines, row);
					for (const row of write.cages) tx.put(cages, row);
					for (const row of write.seals) tx.put(seals, row);
					for (const row of write.grants) tx.put(grants, row);
					for (const row of write.asks) tx.put(asks, row);
					const rows: LogRow[] = [];
					for await (const row of tx.rows(log, query(Log))) rows.push(row as LogRow);
					for (const note of write.notes) {
						const row = { id: uuidv7(), at: Date.now() as LogRow["at"], ...note };
						tx.put(log, row);
						rows.push(row);
					}
					rows.sort((a, b) => (a.id < b.id ? 1 : -1));
					for (const { id } of rows.slice(LOGGED)) tx.delete(log, { id });
					return rows.slice(0, LOGGED);
				}, ctx),
		};
	});
}
