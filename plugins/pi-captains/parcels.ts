// What is on its way to a session, kept until Pi takes it. A session may take minutes to take its first message: Pi backs
// it up whole as it starts, and it writes nothing down until that ends (docs/sesiones-grandes). So nobody waits for it:
// what is sent is kept here and carried by one clock for the whole server, in order for each session, tried again after a
// failure or a restart (Pi places the same one once). A collie is told of what is late and of what never arrived.

import {
	arr,
	type Context,
	type Ctx,
	contribute,
	EpochMs,
	epochNow,
	type FacetHost,
	type IdOf,
	method,
	nul,
	obj,
	type PiRoamPrincipal,
	reportError,
	type Self,
	SessionId,
	type Static,
	sessionOf,
	str,
	union,
	WorkspaceId,
	withCancel,
} from "@earendil-works/pi-roam/v1";
import { ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import { homes, logbookOf, pause } from "./board-clock.ts";
import type { LogbookKind } from "./contract.ts";
import { Books, isStopped, nameOf, sessionsIn } from "./logbook.ts";
import { MINUTE } from "./minute.ts";
import { onItsWay, Parcel, Parcels } from "./on-its-way.ts";
import { owedOf } from "./owed-desk.ts";
import { inTime } from "./places.ts";
import { captainsPlugin } from "./plugin.ts";
import { signsOf } from "./signs-desk.ts";

type Root = Ctx<PiRoamPrincipal>;
type AsServer = <T>(work: (root: Root) => Promise<T>, context: Context) => Promise<T>;

const Due = obj({ parcel: Parcel, home: WorkspaceId, captain: SessionId });
/** The parcels of one collie, for the clock. */
const ParcelDesk = captainsPlugin.local("parcel-desk", {
	version: 1,
	params: { thing: str() },
	members: {
		/** Whom something is on its way to. */
		to: method(obj({}), arr(SessionId)),
		/** The next one to `to`; `null`: none. */
		next: method(obj({ to: SessionId }), union([Due, nul()])),
		/** Pi has it, `began` being when it was first sent. */
		arrived: method(obj({ id: str(), began: EpochMs })),
		late: method(obj({ id: str() })),
		/** It won't arrive: neither do those after it to the same session. */
		lost: method(obj({ id: str(), why: str() })),
		/** One to a collie that is stopped waits until somebody wrote to it. */
		hold: method(obj({ id: str() })),
	},
});

/** The waits after each failure, the last one from then on; and how long one try may take. */
const AGAIN_MS = [MINUTE / 60, MINUTE / 12, MINUTE / 3, MINUTE];
const TRY_MS = 5 * MINUTE;
/** Not there after so long, its collie is told, and told again as it gives up. */
const LATE_MS = 10 * MINUTE;
const LOST_MS = 120 * MINUTE;

let wake: ((thing: string, to: SessionId) => void) | undefined;
let leave: ((thing: string, to: SessionId) => void) | undefined;

const start = (text: string) => JSON.stringify(text.length <= 120 ? text : `${text.slice(0, 120)}…`);

export function parcelsOf(self: Self<PiRoamPrincipal>, thing: IdOf<typeof LogbookKind>) {
	const value = Parcels.at(self, thing);
	const post = async (parcel: Omit<Parcel, "at" | "late">, ctx: Root): Promise<void> => {
		await value.update(
			(all) =>
				all.some(({ id, to }) => id === parcel.id && to === parcel.to)
					? all
					: [...all, { ...parcel, at: epochNow(), late: false }],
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
		/** What is on its way to `session` goes no further; whether there was anything. */
		drop: async (session: SessionId, ctx: Root): Promise<boolean> => {
			if (!value.value.value.some(({ to }) => to === session)) return false;
			await value.update((all) => all.filter(({ to }) => to !== session), ctx);
			leave?.(thing, session);
			return true;
		},
	};
}

export function serveParcels(host: FacetHost<PiRoamPrincipal>): void {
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
		return {
			to: async () => [...new Set(value.value.value.map(({ to }) => to))],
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
			late: async ({ id }, ctx) => {
				const one = find(id);
				if (one === undefined || one.late) return null;
				await tell(
					one,
					"late",
					`"${one.name}" (session ${one.to}) is open, but hasn't taken your message yet, ${start(one.text)}: Pi is slow to ` +
						"start it. It is still being sent, so don't send it again nor start another session for it. You are told when it has it, or if it can't be given.",
					ctx,
				);
				return value.update((all) => {
					for (const each of all) if (each.id === id) each.late = true;
					return all;
				}, ctx);
			},
			lost: async ({ id, why }, ctx) => {
				const one = find(id);
				if (one === undefined) return null;
				await tell(
					one,
					"lost",
					`"${one.name}" (session ${one.to}) never got your message, ${start(one.text)}: ${why}. It is not at work on it, and ` +
						"the message is no longer kept: release the session and start another if it is still needed.",
					ctx,
				);
				await owed.neverBegan(one.to, ctx);
				return value.update((all) => all.filter(({ to }) => to !== one.to), ctx);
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
						if (context.abortSignal?.aborted !== true)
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
				// What a restart cut off goes on.
				for (let tries = 0; ctx.abortSignal?.aborted !== true; tries++) {
					try {
						await asServer(async (root) => {
							for (const home of await homes(root, captainsPlugin.id("parcel-clock"))) {
								const thing = await logbookOf(home, root);
								if (thing === undefined) continue;
								for (const to of await (await root.get(ParcelDesk, { thing })).to({}, root)) carry(thing, to);
							}
						}, ctx);
						break;
					} catch (error) {
						ctx.abortSignal?.throwIfAborted();
						if (tries === 0) reportError("collies: what was on its way could not be looked for", error, ctx);
						await pause(MINUTE * Math.min(2 ** tries, 30), ctx);
					}
				}
				await new Promise<void>((resolve) => {
					if (ctx.abortSignal?.aborted === true) resolve();
					else ctx.abortSignal?.addEventListener("abort", () => resolve(), { once: true });
				});
			} finally {
				if (wake === mine) wake = undefined;
				if (leave === its) leave = undefined;
			}
		});
	});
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
		const { id, at } = parcel;
		const rows = await sessionsIn(home, root);
		const row = rows.find((each) => sessionOf(each.workspace) === to);
		if (row === undefined) {
			// With no collie here either all of it was put away: kept, for the next start of Pi that finds it back.
			if (rows.some((each) => sessionOf(each.workspace) === captain))
				await desk.lost({ id, why: "it was archived, or it left your flock" }, root);
			return;
		}
		if (to === captain && (await isStopped(home, captain, root))) {
			await desk.hold({ id }, root);
			continue;
		}
		if (first?.id !== id) first = { id, began: epochNow() };
		// Beside the try, which may be what takes long.
		const late = setTimeout(
			() =>
				void desk.late({ id }, root).catch((error: unknown) => {
					if (root.abortSignal?.aborted !== true)
						reportError("collies: a collie was not told that a message is late", error, root);
				}),
			Math.max(0, at + LATE_MS - epochNow()),
		);
		try {
			await inTime((context) => asServer((own) => give(due, own), context), root, TRY_MS);
		} catch (error) {
			root.abortSignal?.throwIfAborted();
			if (epochNow() - at > LOST_MS) {
				const why = error instanceof Error ? error.message : String(error);
				await desk.lost({ id, why: `it was tried for ${Math.round(LOST_MS / MINUTE / 60)} hours (${why})` }, root);
				return;
			}
			if (fails === 0) reportError("collies: a message to a session is tried again", error, root);
			await pause(AGAIN_MS[Math.min(fails++, AGAIN_MS.length - 1)]!, root);
			continue;
		} finally {
			clearTimeout(late);
		}
		fails = 0;
		await desk.arrived(first, root);
	}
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
