// The person's answers as examples: whether they agreed and to whom, which may go right now, and whether they help. All of
// it is asked again right before anything goes: an answer deleted, a chat left out or a no is so from then on.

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
	type Static,
} from "@earendil-works/pi-roam/v1";
import { ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { Examples, type Result, type State } from "./examples.contract.ts";
import { type Asked, chosen, exampleOf, mayTeach, sentOf } from "./examples.ts";
import type { Answer } from "./feedback.contract.ts";
import { Agreed, FeedbackStore, NOT_AGREED } from "./feedback-store.ts";
import { compare, ENOUGH, split } from "./measure.ts";
import type { Beside } from "./model.ts";
import { inboxPlugin } from "./plugin.ts";
import { type Recall, Recalls } from "./recall.ts";
import type { Sorter } from "./sorter.ts";
import type { Setting } from "./sorter-store.ts";

type Root = Ctx<PiRoamPrincipal>;
const PEOPLE = constant(allow({}));
const NOBODY = constant(deny("inbox: a person's own"));
type Run = { done: number; total: number; readonly off: AbortController };
const Pulse = inboxPlugin.local("examples-pulse", {
	version: 1,
	params: { person: PersonId },
	members: { beat: int(), agreed: Agreed, up: method(obj({ agreed: opt(Agreed) })) },
});

type Lives = <T>(fn: (root: Root, services: readonly Recall[]) => Promise<T>) => Promise<T>;
type Agreement = { readonly on: boolean; readonly provider: string; readonly host: string };
const agrees = ({ on, provider, host }: Agreement, to: { provider: string; host: string }): boolean =>
	on && host !== "" && host === to.host && provider === to.provider;

/** Of `rows`, those that may go now: their service says that they are there, not left out, and that it would send them. */
export async function going(
	person: PersonId,
	rows: readonly Answer[],
	services: readonly Recall[],
): Promise<readonly Answer[]> {
	const able = rows.filter(mayTeach);
	const all = await Promise.all(
		[...Map.groupBy(able, ({ source }) => source)].map(async ([source, theirs]) => {
			const service = services.find(({ id }) => id === source);
			if (service === undefined) return [];
			const kept = theirs.map(({ id, at, message, conversation, sender, account }) => ({
				...{ id, at, message, conversation, who: sender, account },
			}));
			// It doesn't answer: nobody knows, and none goes.
			const said = await service.standing(person, kept).catch(() => undefined);
			if (said === undefined) return [];
			const not = new Set([...said.gone, ...said.out, ...(said.unsent ?? [])]);
			return theirs.filter(({ id }) => !not.has(id));
		}),
	);
	const may = new Set(all.flat());
	return able.filter((row) => may.has(row));
}
const same = (one: Answer, other: Answer | undefined) =>
	other !== undefined &&
	one.important === other.important &&
	JSON.stringify(exampleOf(one)) === JSON.stringify(exampleOf(other));

/** What goes beside a message, for whoever sorts (`sorter.ts`): nothing until this lives. */
export function exampleSource() {
	const parts: { lives?: Lives | undefined } = {};
	const nowOf = async (
		setting: Pick<Setting, "person" | "provider" | "host">,
		rows: readonly Answer[],
	): Promise<readonly Answer[]> => {
		if (parts.lives === undefined) return [];
		return parts.lives(async (root, services) => {
			const store = await root.get(FeedbackStore, {});
			if (!agrees(await store.agreed({ person: setting.person }, root), setting)) return [];
			const there = await going(setting.person, rows, services);
			// Asked last: what was deleted or said otherwise meanwhile is no longer this one.
			const all = new Map((await store.all({ person: setting.person }, root)).map((row) => [row.id, row]));
			if (!agrees(await store.agreed({ person: setting.person }, root), setting)) return [];
			return there.filter((row) => same(row, all.get(row.id)));
		});
	};
	const besideOf = (setting: Pick<Setting, "person" | "provider" | "host">, rows: readonly Answer[]): Beside => ({
		examples: rows.map(exampleOf),
		// One less, and they lean to a side: then none goes.
		still: async () => {
			const now = await nowOf(setting, rows).catch(() => []);
			return now.length === rows.length ? rows.map(exampleOf) : [];
		},
	});
	return {
		parts,
		nowOf,
		besideOf,
		of: async (setting: Setting, asked: Asked): Promise<Beside | undefined> => {
			if (parts.lives === undefined) return undefined;
			const { person } = setting;
			const all = await parts.lives(async (root) => {
				const store = await root.get(FeedbackStore, {});
				return agrees(await store.agreed({ person }, root), setting) ? store.all({ person }, root) : [];
			});
			if (all.length === 0) return undefined;
			const rows = chosen(await nowOf(setting, all), asked);
			return rows.length === 0 ? undefined : besideOf(setting, rows);
		},
	};
}
type ExampleSource = ReturnType<typeof exampleSource>;

export function serveExamples(
	host: FacetHost<PiRoamPrincipal>,
	sorter: () => Sorter | undefined,
	source: ExampleSource,
): void {
	const runs = new Map<PersonId, Run>();
	/** Why the last one gave nothing, until the next. */
	const shorts = new Map<PersonId, State["short"]>();
	host.serve(Pulse, (_params, self) => {
		const beat = self.writable(0);
		const agreed = self.writable<Static<typeof Agreed>>(NOT_AGREED);
		return {
			beat: self.derive([beat], ([value]) => value),
			agreed: self.derive([agreed], ([value]) => value),
			up: async (now) => {
				if (now.agreed !== undefined) agreed.set(now.agreed);
				beat.set(beat.value + 1);
				return null;
			},
		};
	});
	contribute(host, inboxPlugin.id("examples-live"), (self) => {
		const runtime = self.registry(ServerRuntime);
		const services = self.registry(Recalls);
		self.onLive(async (ctx) => {
			const lives: Lives = (fn) =>
				runtime.value.host.root((root) => fn(root, services.value ?? []), BACKGROUND_CONTEXT);
			source.parts.lives = lives;
			await new Promise<void>((resolve) => {
				if (ctx.abortSignal?.aborted === true) resolve();
				ctx.abortSignal?.addEventListener("abort", () => resolve(), { once: true });
			});
			if (source.parts.lives === lives) source.parts.lives = undefined;
			for (const { off } of runs.values()) off.abort();
		});
	});

	host.serve(
		Examples,
		(_params, principal, _admitted, self) => {
			if (principal.kind !== "person") throw forbidden("inbox: a person's own");
			const { person } = principal;
			const pulse = self.get(Pulse, { person });
			const lives: Lives = (fn) => {
				if (source.parts.lives === undefined) throw invalid("args", "inbox: still starting");
				return source.parts.lives(fn);
			};
			const agreedNow = () => lives(async (root) => (await root.get(FeedbackStore, {})).agreed({ person }, root));
			const up = (now: { agreed?: Static<typeof Agreed> } = {}) =>
				lives(async (root) => void (await (await root.get(Pulse, { person })).up(now, root)));
			void (async () => up({ agreed: await agreedNow() }))().catch(() => undefined);
			const poolOf = () =>
				lives(async (root, services) => {
					const all = await (await root.get(FeedbackStore, {})).all({ person }, root);
					return (await going(person, all, services)).toSorted((a, b) => b.at - a.at);
				});
			const agree = (now: Partial<Agreement & { result: string }>) =>
				lives(async (root) => {
					const store = await root.get(FeedbackStore, {});
					const next = { ...(await store.agreed({ person }, root)), ...now };
					await store.agree({ person, agreed: next }, root);
					await (await root.get(Pulse, { person })).up({ agreed: next }, root);
				});
			/** Compares, and keeps what it says. Why it can't, if it can't. */
			const measure = async (run: Run): Promise<State["short"]> => {
				const { provider = "", host = "", model = "" } = sorter()?.view(person) ?? {};
				const to = { person, provider, host };
				const parts = split(await poolOf());
				if (parts === undefined) return "few";
				run.total = parts.apart.length;
				const left = sorter()?.left(person);
				if (left === undefined) return "model";
				if (left.count < 2 * run.total || left.micros < 2 * run.total * left.each) return "most";
				await up();
				/** One of them changed or was deleted meanwhile, or may no longer go: the two ways aren't of the same any more. */
				let changed = false;
				const result = await compare(
					parts,
					async (row, examples) => {
						if (run.off.signal.aborted) return undefined;
						const beside = examples.length === 0 ? undefined : source.besideOf(to, examples);
						const still = async () => {
							const now = await beside!.still();
							if (now.length === 0) changed = true;
							return now;
						};
						const said = await sorter()?.probe(
							person,
							sentOf(row),
							beside === undefined ? undefined : { ...beside, still },
							// It goes itself, too: as long as it could.
							async () => {
								if (run.off.signal.aborted) return false;
								if ((await source.nowOf(to, [row])).length !== 1) changed = true;
								return !changed;
							},
						);
						return changed ? undefined : said;
					},
					(done) => {
						run.done = done;
						void up().catch(() => undefined);
					},
				);
				if (result === undefined) return run.off.signal.aborted ? "" : changed ? "gone" : "model";
				const kept: Result = { at: Date.now(), model, ...result };
				await agree({ result: JSON.stringify(kept) });
				return "";
			};
			return {
				examples: self.derive([pulse.agreed, pulse.beat], ([now, beat]): State => {
					const { on = false, provider = "", host = "" } = sorter()?.view(person) ?? {};
					const run = runs.get(person);
					return {
						...{ on: on && agrees(now, { provider, host }), beat, short: shorts.get(person) ?? "" },
						...(on ? { provider, host } : { provider: "", host: "" }),
						...{ done: run?.done ?? 0, total: run?.total ?? 0 },
						...(now.result === "" ? {} : { result: JSON.parse(now.result) as Result }),
					};
				}),
				pool: async ({ limit }) => {
					const all = await poolOf();
					// What they see is what would go.
					const rows = all.slice(0, limit).map((row) => ({ ...row, subject: "", ...sentOf(row) }));
					return { rows, count: all.length };
				},
				turn: async ({ to }) => {
					if (to === undefined) {
						runs.get(person)?.off.abort();
						shorts.delete(person);
						await agree({ on: false });
					} else {
						const { on = false, provider = "", host = "" } = sorter()?.view(person) ?? {};
						// What they read is where it goes, or it isn't on.
						if (!on || provider !== to.provider || host !== to.host)
							throw invalid("args", "inbox: it goes somewhere else now");
						await agree({ on: true, provider, host });
					}
					return null;
				},
				measure: async () => {
					const { on = false, provider = "", host = "" } = sorter()?.view(person) ?? {};
					if (!on || !agrees(await agreedNow(), { provider, host }))
						throw invalid("args", "inbox: they aren't on");
					if (runs.has(person)) return null;
					const run: Run = { done: 0, total: ENOUGH.apart, off: new AbortController() };
					runs.set(person, run);
					shorts.delete(person);
					void measure(run)
						.catch((): State["short"] => "model")
						.then((short) => {
							runs.delete(person);
							shorts.set(person, short);
							return up();
						})
						.catch(() => undefined);
					return null;
				},
			};
		},
		{
			admit: (_params, principal) => (principal.kind === "person" ? PEOPLE : NOBODY),
			untraced: true,
		},
	);
}
