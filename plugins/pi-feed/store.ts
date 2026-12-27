// What must outlive a restart and goes in Pi's backup: each person's settings and marks. The posts themselves are a copy
// that can be brought again (`shelf.ts`); one the person saved is kept here whole, without its pictures.

import {
	arr,
	bool,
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
import { PlanBefore, Post, Settings } from "./contract.ts";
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

/** What an agent changed, and how those settings were before. */
/** `after`: as the agent left them, to know what is still its doing. */
const HelperChange = obj({
	...{ id: str(), session: str(), run: str(), name: str(), at: int() },
	...{ before: PlanBefore, after: PlanBefore },
});
export type HelperChange = Static<typeof HelperChange>;
export const KeptHelpers = obj({ owner: PersonId, on: bool(), changes: arr(HelperChange) });
/** `on`: the person lets their agents set the feed up. */
export type KeptHelpers = Static<typeof KeptHelpers>;
const HelpersTable = feedPlugin.table("helpers", {
	version: 1,
	columns: { owner: PersonId, on: bool(), changes: json(arr(HelperChange), { version: 1 }) },
	key: ["owner"],
});
export const HelpersStore = feedPlugin.local("helpers", {
	version: 1,
	params: {},
	members: { all: method(obj({}), arr(KeptHelpers)), keep: method(KeptHelpers) },
});

export function serveStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(HelpersStore, (_params, self) => {
		const helpers = self.table(HelpersTable);
		return {
			all: (_args, ctx) =>
				self.tx(async (tx) => {
					const rows: KeptHelpers[] = [];
					for await (const row of tx.rows(helpers, query(HelpersTable))) rows.push(row);
					return rows;
				}, ctx),
			keep: async (row, ctx) => {
				await self.tx(async (tx) => tx.put(helpers, row), ctx);
				return null;
			},
		};
	});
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
