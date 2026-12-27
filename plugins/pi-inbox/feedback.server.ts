// What the person answers about what was marked as important: whose it is, what is kept of it and until when. The words are
// masked here before anything is written, and what they left out of it has none.

import {
	allow,
	BACKGROUND_CONTEXT,
	type Ctx,
	constant,
	contribute,
	deny,
	type FacetHost,
	forbidden,
	int,
	invalid,
	method,
	obj,
	opt,
	PersonId,
	type PiRoamPrincipal,
} from "@earendil-works/pi-roam/v1";
import { ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { type Answer, type Counts, DEFAULTS, Feedback, type Raised, Setting } from "./feedback.contract.ts";
import { FeedbackStore, serveFeedbackStore } from "./feedback-store.ts";
import type { Incoming } from "./incoming.ts";
import { inboxPlugin } from "./plugin.ts";
import { type Recall, Recalls } from "./recall.ts";
import { ruled } from "./rules.ts";
import { nameOf, type Sorter } from "./sorter.ts";

type Root = Ctx<PiRoamPrincipal>;
/** This plugin's (`test/feedback.test.ts` says that it is): the rules that decided are of then. */
export const VERSION = "0.7.1";
const DAY_MS = 86_400_000;
const SWEEP_MS = 6 * 3_600_000;
/** So many answers in a row that say the same of a sender: from then on, one in `SELDOM` is asked. */
const SAME = 3;
const SELDOM = 5;
const PEOPLE = constant(allow({}));
const NOBODY = constant(deny("inbox: a person's own"));
/** One for each person, so that all of their pages hear the same. */
const Pulse = inboxPlugin.local("feedback-pulse", {
	version: 1,
	params: { person: PersonId },
	members: { beat: int(), setting: Setting, up: method(obj({ setting: opt(Setting) })) },
});

/** The ids of those that are let go of: too old, or over the most, the oldest first. */
export function past(all: readonly Answer[], { most, days }: Pick<Setting, "most" | "days">, now: number): string[] {
	const from = now - days * DAY_MS;
	return all
		.toSorted((a, b) => b.at - a.at)
		.filter(({ at }, nth) => nth >= most || at < from)
		.map(({ id }) => id);
}
export function isTired(all: readonly Answer[], sender: string, message: string): boolean {
	const last = all
		.filter((each) => each.sender === sender && each.marked === "yes")
		.sort((a, b) => b.at - a.at)
		.slice(0, SAME);
	const same = last.length === SAME && last.every(({ important }) => important === last[0]!.important);
	return same && Buffer.from(message, "base64url")[0]! % SELDOM !== 0;
}
export function countsOf(all: readonly Answer[]): Counts {
	const of = (marked: Answer["marked"], important: boolean) =>
		all.filter((each) => each.marked === marked && each.important === important).length;
	return {
		all: all.length,
		right: of("yes", true) + of("no", false),
		extra: of("yes", false),
		missed: of("no", true),
	};
}
const isWrong = ({ marked, important }: Answer) => marked !== "" && (marked === "yes") !== important;
const NO_WORDS = { from: "", subject: "", text: "" } as const;
/** What is kept of a message: what sorting would send of it, and nothing where it would send none. */
export function keptOf(one: Incoming | undefined, out: boolean): Pick<Answer, "kept" | "from" | "subject" | "text"> {
	const none = (kept: Answer["kept"]) => ({ kept, ...NO_WORDS });
	if (out || one?.said === "never") return none("out");
	if (one === undefined) return none("none");
	const rule = ruled(one);
	if (rule.kind === "warns" || (rule.kind === "leave" && rule.why === "private")) return none("private");
	if (one.said === "always") return none("always");
	if (rule.kind !== "ask") return none("none");
	const { from, subject = "", text } = rule.sent;
	return { kept: "text", from, subject, text };
}
/** Without the words of what is left out now. */
export function without(
	all: readonly Answer[],
	out: { readonly conversations: ReadonlySet<string>; readonly who: ReadonlySet<string> },
): Answer[] {
	return all
		.filter(({ kept }) => kept === "text")
		.filter(({ conversation, sender }) => out.conversations.has(conversation) || out.who.has(sender))
		.map((row) => ({ ...row, ...NO_WORDS, kept: "out" }));
}

export function serveFeedback(host: FacetHost<PiRoamPrincipal>, sorter: () => Sorter | undefined): void {
	serveFeedbackStore(host);
	host.serve(Recalls, { compose: (table) => table.map(({ value }) => value) });
	host.serve(Pulse, (_params, self) => {
		const beat = self.writable(0);
		const setting = self.writable<Setting>(DEFAULTS);
		return {
			beat: self.derive([beat], ([value]) => value),
			setting: self.derive([setting], ([value]) => value),
			up: async ({ setting: to }) => {
				if (to !== undefined) setting.set(to);
				beat.set(beat.value + 1);
				return null;
			},
		};
	});
	contribute(host, inboxPlugin.id("feedback-sweep"), (self) => {
		const runtime = self.registry(ServerRuntime);
		const services = self.registry(Recalls);
		self.onLive(async (ctx) => {
			const all = () =>
				runtime.value.host.root(async (root) => {
					const store = await root.get(FeedbackStore, {});
					for (const person of await store.people({}, root)) await sweep(person, services.value ?? [], root);
				}, BACKGROUND_CONTEXT);
			// What isn't swept now is the next time: it is never why something else stops.
			const clock = setInterval(() => void all().catch(() => undefined), SWEEP_MS);
			try {
				await all().catch(() => undefined);
				await new Promise<void>((resolve) => {
					if (ctx.abortSignal?.aborted === true) resolve();
					ctx.abortSignal?.addEventListener("abort", () => resolve(), { once: true });
				});
			} finally {
				clearInterval(clock);
			}
		});
	});

	host.serve(
		Feedback,
		(_params, principal, _admitted, self) => {
			if (principal.kind !== "person") throw forbidden("inbox: a person's own");
			const { person } = principal;
			const pulse = self.get(Pulse, { person });
			const services = self.registry(Recalls);
			const runtime = self.registry(ServerRuntime);
			type Store = Awaited<ReturnType<typeof storeOf>>;
			const run = <T>(fn: (store: Store, root: Root) => Promise<T>): Promise<T> =>
				runtime.value.host.root(async (root) => fn(await storeOf(root), root), BACKGROUND_CONTEXT);
			const beat = async (root: Root, setting?: Setting) =>
				void (await (await root.get(Pulse, { person })).up(setting === undefined ? {} : { setting }, root));
			void run(async (store, root) => beat(root, await store.setting({ person }, root))).catch(() => undefined);
			/** What its service has of it; nothing, if it doesn't say: then no words are kept. */
			const standing = async (source: string, conversation: string, came: number) => {
				const service = (services.value ?? []).find(({ id }) => id === source);
				const found = await service?.one(person, conversation, came).catch(() => undefined);
				return { name: "", last: [], ...found, who: found?.who || conversation, out: found?.out ?? false };
			};
			const back = async (fn: (store: Store, root: Root) => Promise<unknown>) => {
				await run(async (store, root) => {
					await fn(store, root);
					await beat(root);
				});
				return null;
			};
			return {
				feedback: self.derive([pulse.setting, pulse.beat], ([now, beat]) => ({ ...now, beat })),
				asks: async ({ source, conversation, came }) => {
					const { who } = await standing(source, conversation, came);
					const message = nameOf(source, conversation, String(came));
					return run(async (store, root) => {
						if (!(await store.setting({ person }, root)).ask) return false;
						const all = await store.all({ person }, root);
						// Said already: that it was important, before it was done with.
						return all.every(({ id }) => id !== message) && !isTired(all, nameOf(source, who), message);
					});
				},
				answer: async ({ source, conversation, came, marked, rule, reason, important, raise }) => {
					const { who, out, last } = await standing(source, conversation, came);
					const saidOf = ({ message }: Incoming) => sorter()?.decided(person, source, message);
					// The one it was marked for, where that is known; if not, the last.
					const one = (marked === "yes" ? last.find((each) => saidOf(each)?.important) : undefined) ?? last[0];
					const said = one === undefined ? undefined : saidOf(one);
					const asked = one !== undefined && said !== undefined && ruled(one).kind === "ask";
					const id = nameOf(source, conversation, String(came));
					const answer: Answer = {
						...{ id, at: Date.now(), came, source, marked, rule: said?.said ?? rule, reason, important },
						...{ by: asked ? "model" : "rule", model: asked ? said.model : "", version: VERSION },
						...{ sender: nameOf(source, who), conversation: nameOf(source, conversation) },
						...keptOf(one, out),
						raised: important && raise ? conversation : "",
					};
					await back(async (store, root) => {
						const limits = await store.setting({ person }, root);
						const all = await store.all({ person }, root);
						// They changed their mind: how it had been marked is what it was.
						const { marked, rule, reason, by, model, version } = all.find((each) => each.id === id) ?? answer;
						const row = { ...answer, marked, rule, reason, by, model, version };
						const gone = past([row, ...all.filter((each) => each.id !== id)], limits, Date.now());
						await store.put({ person, rows: [row], gone }, root);
					});
					return id;
				},
				raised: async () => {
					const up = (await run((store, root) => store.all({ person }, root))).filter(
						({ raised }) => raised !== "",
					);
					const all = await Promise.all(
						up.map(async ({ id, source, raised: conversation, came }): Promise<Raised[]> => {
							const { name, last } = await standing(source, conversation, came);
							const [one] = last;
							if (one === undefined) return [];
							const start = one.text.slice(0, 200).toWellFormed();
							const row = {
								...{ who: name || one.from, subject: one.subject, group: one.group },
								start: one.group && one.from !== "" ? `${one.from}: ${start}` : start,
							};
							return [{ id, source, conversation, at: came, row }];
						}),
					);
					return all.flat();
				},
				raise: ({ id, conversation, up }) =>
					back(async (store, root) => {
						const { row } = await store.one({ person, id }, root);
						if (row?.important !== true || nameOf(row.source, conversation) !== row.conversation) return;
						await store.put({ person, rows: [{ ...row, raised: up ? conversation : "" }], gone: [] }, root);
					}),
				page: ({ wrong, skip, limit }) =>
					run(async (store, root) => {
						const all = (await store.all({ person }, root))
							.filter((each) => !wrong || isWrong(each))
							.sort((a, b) => b.at - a.at || (a.id < b.id ? -1 : 1));
						return { rows: all.slice(skip, skip + limit), more: all.length > skip + limit };
					}),
				counts: () => run(async (store, root) => countsOf(await store.all({ person }, root))),
				correct: ({ id, important }) =>
					back(async (store, root) => {
						const { row } = await store.one({ person, id }, root);
						if (row === undefined) throw invalid("args", "inbox: that answer is gone");
						const raised = important ? row.raised : "";
						await store.put({ person, rows: [{ ...row, important, raised }], gone: [] }, root);
					}),
				forget: ({ id }) => back((store, root) => store.put({ person, rows: [], gone: [id] }, root)),
				forgetAll: () =>
					back(async (store, root) => {
						const gone = (await store.all({ person }, root)).map(({ id }) => id);
						await store.put({ person, rows: [], gone }, root);
					}),
				over: (limits) =>
					run(async (store, root) => past(await store.all({ person }, root), limits, Date.now()).length),
				set: (to) =>
					run(async (store, root) => {
						await store.set({ person, setting: to }, root);
						await sweep(person, services.value ?? [], root);
						await beat(root, to);
						return null;
					}),
				left: () => back((_store, root) => sweep(person, services.value ?? [], root)),
			};
		},
		{
			admit: (_params, principal) => (principal.kind === "person" ? PEOPLE : NOBODY),
			untraced: true,
		},
	);
}

const storeOf = (root: Root) => root.get(FeedbackStore, {});
/** Lets go of what is past, and of the words of what they left out since. */
async function sweep(person: PersonId, services: readonly Recall[], root: Root): Promise<void> {
	const store = await storeOf(root);
	const all = await store.all({ person }, root);
	const gone = past(all, await store.setting({ person }, root), Date.now());
	const lists = await Promise.all(
		services.map(async ({ id, out }) => {
			const { conversations, who } = await out(person).catch(() => ({ conversations: [], who: [] }));
			return {
				conversations: conversations.map((each) => nameOf(id, each)),
				who: who.map((each) => nameOf(id, each)),
			};
		}),
	);
	const out = {
		conversations: new Set(lists.flatMap(({ conversations }) => conversations)),
		who: new Set(lists.flatMap(({ who }) => who)),
	};
	const left = new Set(gone);
	const rows = without(all, out).filter(({ id }) => !left.has(id));
	if (rows.length + gone.length > 0) await store.put({ person, rows, gone }, root);
}
