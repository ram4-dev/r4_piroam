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
	/** Its session is no longer in Pi at all. */
	deleted: bool(),
	/** When it was last looked at; 0: not yet, or its session worked again since. */
	lookedAt: int(),
	/** What was seen then (`Look`), as JSON; `""`: nothing. */
	look: str(),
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
		/** `places`: where a live session works now. It is live: what was seen of it as an archived one no longer counts. */
		note: method(obj({ session: SessionId, name: str(), at: int(), places: arr(Place) })),
		projects: method(obj({ folders: arr(str()) })),
		archived: method(obj({ session: SessionId, at: int(), deleted: bool() })),
		/** Every look is due again. */
		again: method(obj({})),
		/** What was seen of it while it was archived at `archivedAt`, and not since. */
		looked: method(obj({ ...PLACE, archivedAt: int(), at: int(), look: str() })),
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
			note: ({ session, name, at, places }, ctx) =>
				self.tx(async (tx) => {
					const had: Note[] = [];
					for await (const row of tx.rows(notes, query(Notes))) if (row.session === session) had.push(row);
					for (const row of had) {
						const back = row.archivedAt > 0 || row.deleted;
						if (!back && row.name === name) continue;
						const fresh = back ? { archivedAt: 0, deleted: false, lookedAt: 0, look: "" } : {};
						tx.put(notes, { ...row, name, ...fresh });
					}
					for (const place of places)
						if (!had.some(({ machine, folder }) => machine === place.machine && folder === place.folder))
							tx.put(notes, {
								...{ ...place, name, since: at },
								...{ archivedAt: 0, deleted: false, lookedAt: 0, look: "" },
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
					for (const row of had) tx.put(notes, { ...row, archivedAt: at, deleted, lookedAt: 0, look: "" });
					return null;
				}, ctx),
			again: (_args, ctx) =>
				self.tx(async (tx) => {
					const had: Note[] = [];
					for await (const row of tx.rows(notes, query(Notes))) if (row.lookedAt > 0) had.push(row);
					for (const row of had) tx.put(notes, { ...row, lookedAt: 0 });
					return null;
				}, ctx),
			looked: ({ session, machine, folder, archivedAt, at, look }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(notes, { session, machine, folder });
					if (row?.archivedAt === archivedAt) tx.put(notes, { ...row, lookedAt: at, look });
					return null;
				}, ctx),
		};
	});
}
