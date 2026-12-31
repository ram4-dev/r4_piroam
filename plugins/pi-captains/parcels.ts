// What is on its way to a session, kept until Pi takes it. A session may take minutes to take its first message: Pi backs
// it up whole as it starts, and it writes nothing down until that ends (docs/sesiones-grandes). So nobody waits for it:
// what is sent is kept here and carried by one clock for the whole server, in order for each session, tried again after a
// failure or a restart (Pi places the same one once). A collie is told of what is late and of what never arrived.

import {
	allow,
	arr,
	type Context,
	type Ctx,
	constant,
	contribute,
	deny,
	EpochMs,
	epochNow,
	type FacetHost,
	type IdOf,
	int,
	method,
	nul,
	obj,
	type PiRoamPrincipal,
	reportError,
	SelectionList,
	type Self,
	SessionId,
	type Static,
	sessionOf,
	str,
	union,
	untilAborted,
	WorkspaceId,
	withCancel,
} from "@earendil-works/pi-roam/v1";
import { ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import { homes, logbookOf, pause } from "./board-clock.ts";
import { Captains, type LogbookKind } from "./contract.ts";
import { Books, isStopped, nameOf, sessionsIn } from "./logbook.ts";
import { MINUTE } from "./minute.ts";
import { onItsWay, Parcel, Parcels } from "./on-its-way.ts";
import { owedOf } from "./owed-desk.ts";
import { inTime } from "./places.ts";
import { captainsPlugin } from "./plugin.ts";
import { Recall, RecallDesk, Recalled } from "./recall-contract.ts";
import { signsOf } from "./signs-desk.ts";

type Root = Ctx<PiRoamPrincipal>;
type AsServer = <T>(work: (root: Root) => Promise<T>, context: Context) => Promise<T>;

const Due = obj({ parcel: Parcel, home: WorkspaceId, captain: SessionId });
/** The parcels of one collie, for the clock. */
const ParcelDesk = captainsPlugin.local("parcel-desk", {
	version: 1,
	params: { thing: str() },
	members: {
		/**
		 * `ms` more went by with Pi on: tells of what is late, and ends what is on its way for too long, whatever became of
		 * who carried it. Answers whom something is on its way to.
		 */
		look: method(obj({ ms: int() }), arr(SessionId)),
		/** The next one to `to`; `null`: none. */
		next: method(obj({ to: SessionId }), union([Due, nul()])),
		/** Pi has it, `began` being when it was first sent. */
		arrived: method(obj({ id: str(), began: EpochMs })),
		/** It won't arrive: neither do those after it to the same session. */
		lost: method(obj({ id: str(), why: str() })),
		/** One to a collie that is stopped waits until somebody wrote to it. */
		hold: method(obj({ id: str() })),
		/** What became of those taken back. */
		taken: method(obj({ id: str(), all: arr(Recall) })),
	},
});

/** The waits after each failure, the last one from then on; and how long one try may take. */
const AGAIN_MS = [MINUTE / 60, MINUTE / 12, MINUTE / 3, MINUTE];
const TRY_MS = 5 * MINUTE;
/** Not there after so long, its collie is told, and told again as it gives up. */
const LATE_MS = 10 * MINUTE;
const LOST_MS = 120 * MINUTE;
/** For how long it is known what an archived session is not to work on. */
const KEPT_MS = 60 * 24 * 60 * MINUTE;
/** How often all there is on its way is looked at. */
const LOOK_MS = MINUTE;

let wake: ((thing: string, to: SessionId) => void) | undefined;
let leave: ((thing: string, to: SessionId) => void) | undefined;

const start = (text: string) => JSON.stringify(text.length <= 120 ? text : `${text.slice(0, 120)}…`);

/** The id Pi keeps one of collie `captain` under. */
const keptAs = (captain: SessionId, id: string) => `inputs:agent:${captain}:${id}`;

export function parcelsOf(self: Self<PiRoamPrincipal>, thing: IdOf<typeof LogbookKind>) {
	const value = Parcels.at(self, thing);
	const book = Books.at(self, thing);
	const post = async (parcel: Omit<Parcel, "at" | "late" | "ran">, ctx: Root): Promise<void> => {
		await value.update(
			(all) =>
				all.some(({ id, to }) => id === parcel.id && to === parcel.to)
					? all
					: [...all, { ...parcel, at: epochNow(), late: false, ran: 0 }],
			ctx,
		);
		wake?.(thing, parcel.to);
	};
	return {
		value,
		/** Keeps it: from here on it goes by itself. */
		post,
		/** Whether something is still on its way to `session`. */
		waits: onItsWay(self, thing),
		/** Whether what it was sent is being taken back: what it is told next goes after that. */
		isRecalled: (session: SessionId) =>
			value.value.value.some(({ to, takes }) => to === session && takes !== undefined),
		/**
		 * What is on its way to `session` goes no further; whether there was anything. Pi may have taken it in this very
		 * moment and say so later: it is taken back there too, and until then the session begins nothing with it.
		 */
		drop: async (session: SessionId, ctx: Root): Promise<boolean> => {
			let some = false;
			await value.update((all) => {
				const its = all.filter(({ to, takes }) => to === session && takes === undefined);
				some = its.length > 0;
				return some ? withRecall(all, session, book.value.value.captain, "collie") : all;
			}, ctx);
			if (!some) return false;
			leave?.(thing, session);
			wake?.(thing, session);
			return true;
		},
	};
}

/**
 * `all` with nothing on its way to `session` but one that takes back what was: `by` its collie, which stops the session
 * whatever it does, or by itself.
 */
function withRecall(all: readonly Parcel[], session: SessionId, captain: SessionId | null, by: Parcel["by"]): Parcel[] {
	const its = all.filter(({ to }) => to === session);
	const ids = its.flatMap(({ id, takes }) => takes ?? (captain === null ? [] : [keptAs(captain, id)]));
	const others = all.filter(({ to }) => to !== session);
	const [first] = its;
	if (first === undefined) return others;
	const recall: Parcel = {
		...{ id: `recall:${first.id}`, to: session, name: first.name, text: first.text, by },
		...{ whenBusy: "followUp", at: epochNow(), ran: 0, late: by === "plugin", takes: ids },
	};
	return [...others, recall];
}

const allowed = (principal: PiRoamPrincipal) =>
	constant(
		principal.kind === "worker" ? allow({ session: principal.session }) : deny("collies: for a session's worker"),
	);

export function serveParcels(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(
		Recalled,
		({ thing }, _principal, { session }, self) => {
			const { value } = Parcels.at(self, thing as IdOf<typeof LogbookKind>);
			return {
				ids: async () => value.value.flatMap(({ to, takes }) => (to === session ? [...(takes ?? [])] : [])),
			};
		},
		{ admit: (_params, principal) => allowed(principal) },
	);
	host.serve(ParcelDesk, (params, self) => {
		const thing = params.thing as IdOf<typeof LogbookKind>;
		const parcels = parcelsOf(self, thing);
		const book = Books.at(self, thing);
		const owed = owedOf(self, thing);
		const signs = signsOf(self, thing);
		const { value } = parcels;
		const reportedSince = (session: SessionId, since: number) =>
			book.value.value.reports.find((each) => each.session === session && each.at >= since)?.at;
		const find = (id: string) => value.value.value.find((each) => each.id === id);
		const remove = (id: string, ctx: Root) => value.update((all) => all.filter((each) => each.id !== id), ctx);
		/** To the collie; what goes to itself is not told of. */
		const tell = async (about: Parcel, what: string, text: string, ctx: Root, since?: EpochMs) => {
			const { captain } = book.value.value;
			if (captain === null || about.to === captain) return;
			const id = `parcel:${what}:${about.id}`;
			const news = since === undefined ? {} : { news: { session: about.to, since } };
			await parcels.post({ id, to: captain, name: "", text, by: "plugin", whenBusy: "followUp", ...news }, ctx);
		};
		const lost = async (one: Parcel, why: string, ctx: Root) => {
			const { captain } = book.value.value;
			// What is for the collie itself is kept for when it can be told.
			if (one.to === captain) {
				await owed.holdNote(one.id, one.text, ctx);
				return remove(one.id, ctx);
			}
			await tell(
				one,
				"lost",
				`"${one.name}" (session ${one.to}) hasn't got your message, ${start(one.text)}: ${why}. It is sent no more, and the ` +
					"session won't work on it if Pi gives it that after all: release it and start another if it is still needed.",
				ctx,
			);
			await owed.neverBegan(one.to, ctx);
			await value.update((all) => withRecall(all, one.to, captain, "plugin"), ctx);
			leave?.(thing, one.to);
			wake?.(thing, one.to);
			return null;
		};
		const late = async (one: Parcel, ctx: Root) => {
			const text =
				one.takes === undefined
					? `is open, but hasn't taken your message yet, ${start(one.text)}: Pi is slow to start it. It is still being sent, ` +
						"so don't send it again nor start another session for it. You are told when it has it, or if it can't be given."
					: `was told to leave your message, ${start(one.text)}, and hasn't answered yet: Pi is slow to start it. It won't ` +
						"work on it. What you tell it now waits until it answers.";
			await tell(one, "late", `"${one.name}" (session ${one.to}) ${text}`, ctx);
			await value.update((all) => {
				for (const each of all) if (each.id === one.id) each.late = true;
				return all;
			}, ctx);
		};
		return {
			look: async ({ ms }, ctx) => {
				const { home } = book.value.value;
				if (value.value.value.length === 0 || home === null) return [];
				const here = new Set<string>((await sessionsIn(home, ctx)).map(({ workspace }) => workspace));
				// What was taken back from a session put away waits, for one day it may be restored.
				const rests = ({ to, takes }: Parcel) => takes !== undefined && !here.has(to);
				const isOver = (each: Parcel) => rests(each) && epochNow() - each.at > KEPT_MS;
				if (value.value.value.some(isOver)) await value.update((all) => all.filter((each) => !isOver(each)), ctx);
				// Written only while something hangs on it.
				const counts = (each: Parcel) => !rests(each) && (each.takes === undefined || !each.late);
				if (value.value.value.some(counts))
					await value.update((all) => {
						for (const each of all) if (counts(each)) each.ran += ms;
						return all;
					}, ctx);
				for (const one of [...value.value.value]) {
					if (find(one.id) === undefined) continue;
					if (one.ran > LOST_MS && one.takes === undefined)
						await lost(one, `Pi didn't take it in ${Math.round(LOST_MS / MINUTE / 60)} hours`, ctx);
					else if (one.ran > LATE_MS && !one.late) await late(one, ctx);
				}
				return [...new Set(value.value.value.filter((each) => !rests(each)).map(({ to }) => to))];
			},
			next: async ({ to }, ctx) => {
				const { home, captain } = book.value.value;
				// Its report says more: news from before it would come out of order.
				const isOld = ({ to: whom, news }: Parcel) =>
					whom === to && news !== undefined && reportedSince(news.session, news.since) !== undefined;
				if (value.value.value.some(isOld)) await value.update((all) => all.filter((each) => !isOld(each)), ctx);
				const parcel = value.value.value.find((each) => each.to === to);
				return parcel === undefined || home === null || captain === null ? null : { parcel, home, captain };
			},
			arrived: async ({ id, began }, ctx) => {
				const one = find(id);
				const { captain } = book.value.value;
				if (one === undefined) return null;
				// It has work from here on, and every clock counts from here; before it is no more on its way, so that none
				// sees it at rest in between. One quick to answer reported by now, on this.
				if (one.to !== captain) {
					await signs.gave(one.to, ctx, reportedSince(one.to, began) === undefined ? undefined : began);
					await owed.began(one.to, ctx);
				}
				if (one.late && reportedSince(one.to, began) === undefined)
					await tell(
						one,
						"arrived",
						`"${one.name}" (session ${one.to}) has now the message that was late, ${start(one.text)}, and goes on with it.`,
						ctx,
						began,
					);
				return remove(id, ctx);
			},
			lost: async ({ id, why }, ctx) => {
				const one = find(id);
				return one === undefined ? null : lost(one, why, ctx);
			},
			taken: async ({ id, all }, ctx) => {
				const one = find(id);
				if (one === undefined) return null;
				if (all.some(({ became }) => became === "done"))
					await tell(
						one,
						"done",
						`"${one.name}" (session ${one.to}) had your message all the same, ${start(one.text)}, and worked on it before it ` +
							"could be taken back: look at what it did before you give that work to another.",
						ctx,
					);
				return remove(id, ctx);
			},
			hold: async ({ id }, ctx) => {
				const one = find(id);
				if (one !== undefined) await owed.holdNote(id, one.text, ctx);
				return remove(id, ctx);
			},
		};
	});
	contribute(host, captainsPlugin.id("parcel-clock"), (self) => {
		const runtime = self.registry(ServerRuntime);
		self.onLive(async (ctx) => {
			/** Those being carried, by collie and session. */
			const going = new Map<string, { again: boolean; cancel: (reason: Error) => void }>();
			/** Something could not be carried or looked at: it is looked at again sooner. */
			let isSoon = false;
			let poked = Promise.withResolvers<void>();
			const asServer: AsServer = (work, context) => runtime.value.host.root(work, context);
			const carry = (thing: string, to: SessionId): void => {
				const key = `${thing} ${to}`;
				const now = going.get(key);
				// Told of one more as the last one arrived: it looks once more.
				if (now !== undefined) {
					now.again = true;
					return;
				}
				const { context, cancel } = withCancel(ctx);
				const mine = { again: false, cancel };
				going.set(key, mine);
				void asServer((root) => carryAll(thing, to, asServer, root), context)
					.catch((error: unknown) => {
						if (context.abortSignal?.aborted === true) return;
						isSoon = true;
						reportError("collies: what was on its way to a session was not carried", error, ctx);
					})
					.finally(() => {
						cancel();
						if (going.get(key) === mine) going.delete(key);
						if (mine.again && ctx.abortSignal?.aborted !== true) carry(thing, to);
					});
			};
			wake = carry;
			leave = (thing, to) => {
				const key = `${thing} ${to}`;
				const now = going.get(key);
				going.delete(key);
				now?.cancel(new Error("collies: it is sent no more"));
			};
			const [mine, its] = [wake, leave];
			try {
				void asServer((root) => whenBack(() => poked.resolve(), root), ctx).catch((error: unknown) => {
					if (ctx.abortSignal?.aborted !== true)
						reportError("collies: a collie that is restored is seen at the next look", error, ctx);
				});
				// What was on its way as Pi stopped goes on; and what nobody carries, for whatever reason, is carried again.
				for (let last = epochNow(), fails = 0; ctx.abortSignal?.aborted !== true; ) {
					const now = epochNow();
					// A server that stood still, or a clock put right, is no time on its way.
					const ms = Math.max(0, Math.min(now - last, 2 * LOOK_MS));
					last = now;
					isSoon = false;
					poked = Promise.withResolvers<void>();
					try {
						await inTime(
							(context) =>
								asServer(
									(root) =>
										lookAll(
											ms,
											carry,
											() => {
												isSoon = true;
											},
											asServer,
											root,
										),
									context,
								),
							ctx,
							10 * LOOK_MS,
						);
						fails = 0;
					} catch (error) {
						ctx.abortSignal?.throwIfAborted();
						isSoon = true;
						if (fails++ === 0) reportError("collies: what was on its way could not be looked for", error, ctx);
					}
					// In steps: one that fails meanwhile is not left for the whole of it.
					for (let step = 0; step < 6 && !(isSoon && step > 0); step++) {
						const back = poked.promise.then(() => true);
						if (await Promise.race([back, pause(LOOK_MS / 6, ctx).then(() => false)])) break;
						ctx.abortSignal?.throwIfAborted();
					}
				}
			} finally {
				if (wake === mine) wake = undefined;
				if (leave === its) leave = undefined;
			}
		});
	});
}

/** Calls `back` as soon as a collie is there that wasn't: made, or restored. */
async function whenBack(back: () => void, root: Root): Promise<void> {
	const pi = await (await root.get(Things, {})).pi({}, root);
	const screen = captainsPlugin.id("parcel-watch");
	const { list } = await root.get(SelectionList, { screen, selection: Captains.name, workspace: pi });
	const watch = await list.watch(root);
	const here = () => new Set<string>(list.value.rows.map(({ row }) => row));
	let before = here();
	try {
		watch.start(async () => {
			const now = here();
			const isBack = [...now].some((each) => !before.has(each));
			before = now;
			if (isBack) back();
		});
		await untilAborted(root);
	} finally {
		await watch.stop();
	}
}

/** Every collie that isn't put away: one that can't be looked at keeps no other waiting. */
async function lookAll(
	ms: number,
	carry: (thing: string, to: SessionId) => void,
	failed: () => void,
	asServer: AsServer,
	root: Root,
): Promise<void> {
	const all = await homes(root, captainsPlugin.id("parcel-clock"));
	await Promise.all(
		all.map((home) =>
			inTime(
				(context) =>
					asServer(async (own) => {
						const thing = await logbookOf(home, own);
						if (thing === undefined) return;
						for (const to of await (await own.get(ParcelDesk, { thing })).look({ ms }, own)) carry(thing, to);
					}, context),
				root,
			).catch((error: unknown) => {
				root.abortSignal?.throwIfAborted();
				failed();
				reportError("collies: what a collie has on its way could not be looked at", error, root);
			}),
		),
	);
}

/** Gives `to` all that is on its way to it, in order. */
async function carryAll(thing: string, to: SessionId, asServer: AsServer, root: Root): Promise<void> {
	const desk = await root.get(ParcelDesk, { thing });
	/** When the one that goes now was first sent. */
	let first: { readonly id: string; readonly began: EpochMs } | undefined;
	for (let fails = 0; ; ) {
		root.abortSignal?.throwIfAborted();
		const due = await desk.next({ to }, root);
		if (due === null) return;
		const { parcel, home, captain } = due;
		const { id } = parcel;
		const rows = await sessionsIn(home, root);
		const row = rows.find((each) => sessionOf(each.workspace) === to);
		if (row === undefined) {
			// With no collie here either all of it was put away: kept, and looked at again once it is back. What is to be taken
			// back stays too: the session may be restored, and asks before it begins.
			if (parcel.takes === undefined && rows.some((each) => sessionOf(each.workspace) === captain))
				await desk.lost({ id, why: "it was archived, or it left your flock" }, root);
			return;
		}
		if (to === captain && (await isStopped(home, captain, root))) {
			await desk.hold({ id }, root);
			continue;
		}
		if (first?.id !== id) first = { id, began: epochNow() };
		try {
			if (parcel.takes !== undefined) {
				const all = await inTime((context) => asServer((own) => take(parcel, own), context), root, TRY_MS);
				await desk.taken({ id, all }, root);
				fails = 0;
				continue;
			}
			await inTime((context) => asServer((own) => give(due, own), context), root, TRY_MS);
		} catch (error) {
			root.abortSignal?.throwIfAborted();
			if (fails === 0) reportError("collies: a message to a session is tried again", error, root);
			await pause(AGAIN_MS[Math.min(fails++, AGAIN_MS.length - 1)]!, root);
			continue;
		}
		fails = 0;
		await desk.arrived(first, root);
	}
}

/** Takes back what Pi may have of it already, and stops the session if it is at it. */
async function take({ to, takes = [], by }: Parcel, root: Root): Promise<Recall[]> {
	const all = await (await root.get(RecallDesk, { session: to })).takeBack({ ids: [...takes] }, root);
	if (by === "collie" || all.some(({ became }) => became === "runs"))
		await (await root.get(SessionControl, { session: to })).stop({}, root);
	return [...all];
}

async function give({ parcel, home, captain }: Static<typeof Due>, root: Root): Promise<void> {
	const { id, to, text, by, whenBusy } = parcel;
	const author =
		by === "collie"
			? ({ kind: "agent", session: captain, name: await nameOf(home, root) } as const)
			: ({ kind: "plugin", plugin: captainsPlugin.name, name: "Collies" } as const);
	const control = await root.get(SessionControl, { session: to });
	await control.send({ text, author, requestId: id, whenBusy }, root);
}
