// What people answered, each person's own, in the Pi's data. Never a message as it was: only what feedback.server.ts
// makes of it.

import {
	arr,
	bool,
	eq,
	type FacetHost,
	int,
	method,
	obj,
	opt,
	PersonId,
	type PiRoamPrincipal,
	query,
	str,
} from "@earendil-works/pi-roam/v1";
import { ANSWER, Answer, DEFAULTS, Setting } from "./feedback.contract.ts";
import { inboxPlugin } from "./plugin.ts";

const own = { person: PersonId };
/** A column is only text, or a number: what each of these can be is said by `Answer` and `Setting`. */
const WORDS = { id: str(), source: str(), marked: str(), rule: str(), reason: str(), by: str(), kept: str() };
const Answers = inboxPlugin.table("feedback", {
	version: 1,
	columns: { ...own, ...ANSWER, ...WORDS },
	key: ["person", "id"],
});
const Settings = inboxPlugin.table("feedback-setting", {
	version: 1,
	columns: { ...own, ask: bool(), most: int(), days: int() },
	key: ["person"],
});
/** Whether the answers go as examples: to whom they agreed, and what the last measure said (`Result`, as JSON). */
const AGREED = { on: bool(), provider: str(), host: str(), result: str() };
export const Agreed = obj(AGREED);
export const NOT_AGREED = { on: false, provider: "", host: "", result: "" } as const;
const Agreements = inboxPlugin.table("feedback-examples", {
	version: 1,
	columns: { ...own, ...AGREED },
	key: ["person"],
});
export const FeedbackStore = inboxPlugin.local("feedback-store", {
	version: 1,
	params: {},
	members: {
		people: method(obj({}), arr(PersonId)),
		setting: method(obj(own), Setting),
		set: method(obj({ ...own, setting: Setting })),
		all: method(obj(own), arr(Answer)),
		agreed: method(obj(own), Agreed),
		agree: method(obj({ ...own, agreed: Agreed })),
		one: method(obj({ ...own, id: str() }), obj({ row: opt(Answer) })),
		/** Of these, the words go and nothing is raised any more: the rest of each stays as it is by then. */
		strip: method(obj({ ...own, rows: arr(obj({ id: str(), kept: str() })) })),
		/** All at once: what is written, and the ids of those that go. */
		put: method(obj({ ...own, rows: arr(Answer), gone: arr(str()) })),
	},
});

export function serveFeedbackStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(FeedbackStore, (_params, self) => {
		const answers = self.table(Answers);
		const settings = self.table(Settings);
		const agreements = self.table(Agreements);
		return {
			people: (_args, ctx) =>
				self.tx(async (tx) => {
					const all = new Set<PersonId>();
					for await (const { person } of tx.rows(answers, query(Answers))) all.add(person);
					return [...all];
				}, ctx),
			setting: ({ person }, ctx) =>
				self.tx(async (tx) => {
					const { person: _, ...setting } = (await tx.get(settings, { person })) ?? { person, ...DEFAULTS };
					return setting;
				}, ctx),
			agreed: ({ person }, ctx) =>
				self.tx(async (tx) => {
					const { person: _, ...agreed } = (await tx.get(agreements, { person })) ?? { person, ...NOT_AGREED };
					return agreed;
				}, ctx),
			agree: async ({ person, agreed }, ctx) => {
				await self.tx(async (tx) => tx.put(agreements, { person, ...agreed }), ctx);
				return null;
			},
			set: async ({ person, setting }, ctx) => {
				await self.tx(async (tx) => tx.put(settings, { person, ...setting }), ctx);
				return null;
			},
			all: ({ person }, ctx) =>
				self.tx(async (tx) => {
					const all: Answer[] = [];
					const mine = query(Answers).where((row) => eq(row.person, person));
					for await (const { person: _, ...row } of tx.rows(answers, mine)) all.push(row as Answer);
					return all;
				}, ctx),
			one: ({ person, id }, ctx) =>
				self.tx(async (tx) => {
					const found = await tx.get(answers, { person, id });
					if (found === undefined) return {};
					const { person: _, ...row } = found;
					return { row: row as Answer };
				}, ctx),
			strip: async ({ person, rows }, ctx) => {
				await self.tx(async (tx) => {
					for (const { id, kept } of rows) {
						const row = await tx.get(answers, { person, id });
						if (row === undefined) continue;
						const words = row.kept === "text" ? { kept, from: "", subject: "", text: "" } : {};
						tx.put(answers, { ...row, ...words, raised: "" });
					}
				}, ctx);
				return null;
			},
			put: async ({ person, rows, gone }, ctx) => {
				await self.tx(async (tx) => {
					for (const row of rows) tx.put(answers, { person, ...row });
					for (const id of gone) tx.delete(answers, { person, id });
				}, ctx);
				return null;
			},
		};
	});
}
