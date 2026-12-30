// Where each session worked, noted while it lives: archived, Pi says it no more. Nothing noted is ever taken out.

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
	SessionId,
	type Static,
	str,
} from "@earendil-works/pi-roam/v1";
import { cleanupPlugin } from "./plugin.ts";

const PLACE = { session: SessionId, machine: str(), folder: str() };
const NOTE = {
	...PLACE,
	name: str(),
	/** When it was first seen there. */
	since: int(),
	/** When its session was archived; 0: it isn't. */
	archivedAt: int(),
	/** What a person may change of its session without Pi saying that it did something: its name, its place, its model, where it works. */
	sign: str(),
	/** When any of that was last seen to change, or its session to be back from the archive; 0: never. */
	wantedAt: int(),
	/** Its session is no longer in Pi at all. */
	deleted: bool(),
	/** When its machine last began to look at it; 0: never. */
	lookedAt: int(),
	/** What was seen then (`Facts`), as JSON; `""`: nothing. Never what follows from it: `row.ts` works that out. */
	facts: str(),
};
export const Note = obj({ ...NOTE, made: oneOf("scratch", "other") });
export type Note = Static<typeof Note>;
const Notes = cleanupPlugin.table("notes", {
	version: 1,
	columns: { ...NOTE, made: str<Note["made"]>() },
	key: ["session", "machine", "folder"],
});
/** The folders of projects, those of archived ones included. */
const Projects = cleanupPlugin.table("projects", { version: 1, columns: { folder: str() }, key: ["folder"] });

const Place = obj({ ...PLACE, made: oneOf("scratch", "other") });

export const Store = cleanupPlugin.local("store", {
	version: 1,
	params: {},
	members: {
		all: method(obj({}), obj({ notes: arr(Note), projects: arr(str()) })),
		/** `places`: where a live session works now; `sign`: `""`, not known. It is live: what was seen of it as an archived one no longer counts. */
		note: method(obj({ session: SessionId, name: str(), sign: str(), at: int(), places: arr(Place) })),
		projects: method(obj({ folders: arr(str()) })),
		archived: method(obj({ session: SessionId, at: int(), deleted: bool() })),
		/** What was seen of it while it was archived at `archivedAt`, and not since. */
		looked: method(obj({ ...PLACE, archivedAt: int(), at: int(), facts: str() })),
	},
});

export function serveStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(Store, (_params, self) => {
		const [notes, projects] = [self.table(Notes), self.table(Projects)];
		return {
			all: (_args, ctx) =>
				self.tx(async (tx) => {
					const found: Note[] = [];
					for await (const row of tx.rows(notes, query(Notes))) found.push(row);
					const folders: string[] = [];
					for await (const row of tx.rows(projects, query(Projects))) folders.push(row.folder);
					return { notes: found, projects: folders };
				}, ctx),
			note: ({ session, name, sign, at, places }, ctx) =>
				self.tx(async (tx) => {
					const had: Note[] = [];
					for await (const row of tx.rows(notes, query(Notes))) if (row.session === session) had.push(row);
					const back = had.some((row) => row.archivedAt > 0 || row.deleted);
					const known = had.find((row) => row.sign !== "")?.sign ?? "";
					const changed = sign !== "" && known !== "" && sign !== known;
					const wantedAt = back || changed ? at : Math.max(0, ...had.map((row) => row.wantedAt));
					const now = { name, sign: sign === "" ? known : sign, wantedAt };
					for (const row of had) {
						const fresh = back ? { archivedAt: 0, deleted: false, lookedAt: 0, facts: "" } : {};
						tx.put(notes, { ...row, ...now, ...fresh });
					}
					for (const place of places)
						if (!had.some(({ machine, folder }) => machine === place.machine && folder === place.folder))
							tx.put(notes, {
								...{ ...place, ...now, since: at },
								...{ archivedAt: 0, deleted: false, lookedAt: 0, facts: "" },
							});
					return null;
				}, ctx),
			projects: ({ folders }, ctx) =>
				self.tx(async (tx) => {
					for (const folder of folders) tx.put(projects, { folder });
					return null;
				}, ctx),
			archived: ({ session, at, deleted }, ctx) =>
				self.tx(async (tx) => {
					const had: Note[] = [];
					for await (const row of tx.rows(notes, query(Notes))) if (row.session === session) had.push(row);
					// What was seen of it while it lived is looked at anew.
					for (const row of had) tx.put(notes, { ...row, archivedAt: at, deleted, lookedAt: 0, facts: "" });
					return null;
				}, ctx),
			looked: ({ session, machine, folder, archivedAt, at, facts }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(notes, { session, machine, folder });
					if (row?.archivedAt === archivedAt) tx.put(notes, { ...row, lookedAt: at, facts });
					return null;
				}, ctx),
		};
	});
}
