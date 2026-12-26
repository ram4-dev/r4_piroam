// What must outlive a restart and goes in Pi's backup: each person's settings and marks. The posts themselves are a copy
// that can be brought again (`shelf.ts`); one the person saved is kept here whole, without its pictures.

import {
	arr,
	eq,
	type FacetHost,
	int,
	json,
	method,
	nul,
	obj,
	oneOf,
	PersonId,
	type PiRoamPrincipal,
	query,
	type Static,
	str,
	union,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { Post, Settings } from "./contract.ts";
import { feedPlugin } from "./plugin.ts";

const OWN = { owner: PersonId, place: WorkspaceId };
export const KeptSettings = obj({ ...OWN, value: Settings });
/** `place`: where the settings were kept from, whose models it uses. */
export type KeptSettings = Static<typeof KeptSettings>;
const SettingsTable = feedPlugin.table("settings", {
	version: 1,
	columns: { ...OWN, value: json(Settings, { version: 1 }) },
	key: ["owner"],
});

/** `sent`: it went to an agent, the surest sign that it was of use. */
export const KEPT_MARKS = ["like", "save", "hide", "sent"] as const;
const MARK = { owner: PersonId, id: str(), mark: oneOf(...KEPT_MARKS), at: int() };
/** What is learnt from it once the post is gone; `post`: whole, of those the person keeps. */
const About = obj({ project: str(), author: str(), kind: str(), start: str(), post: union([Post, nul()]) });
export const KeptMark = obj({ ...MARK, about: About });
export type KeptMark = Static<typeof KeptMark>;
const MarksTable = feedPlugin.table("marks", {
	version: 1,
	columns: { ...MARK, mark: str(), about: json(About, { version: 1 }) },
	key: ["owner", "id", "mark"],
});

export const Store = feedPlugin.local("store", {
	version: 1,
	params: {},
	members: {
		settings: method(obj({}), arr(KeptSettings)),
		change: method(KeptSettings),
		marks: method(obj({ owner: PersonId }), arr(KeptMark)),
		mark: method(KeptMark),
		unmark: method(obj({ owner: PersonId, id: str(), mark: oneOf(...KEPT_MARKS) })),
	},
});

export function serveStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(Store, (_params, self) => {
		const settings = self.table(SettingsTable);
		const marks = self.table(MarksTable);
		return {
			settings: (_args, ctx) =>
				self.tx(async (tx) => {
					const rows: KeptSettings[] = [];
					for await (const row of tx.rows(settings, query(SettingsTable))) rows.push(row);
					return rows;
				}, ctx),
			change: async (row, ctx) => {
				await self.tx(async (tx) => tx.put(settings, row), ctx);
				return null;
			},
			marks: ({ owner }, ctx) =>
				self.tx(async (tx) => {
					const rows: KeptMark[] = [];
					for await (const row of tx.rows(
						marks,
						query(MarksTable).where((row) => eq(row.owner, owner)),
					))
						rows.push(row as KeptMark);
					return rows;
				}, ctx),
			mark: async (row, ctx) => {
				await self.tx(async (tx) => tx.put(marks, row), ctx);
				return null;
			},
			unmark: async (key, ctx) => {
				await self.tx(async (tx) => tx.delete(marks, key), ctx);
				return null;
			},
		};
	});
}
