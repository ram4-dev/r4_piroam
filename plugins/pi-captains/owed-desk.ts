// One collie's unattended reports on the server. A report is stored before anything is sent, and only what Pi says of
// the messages it went with counts as received; the collie, its owner or the flock itself end it.

import {
	type Ctx,
	type EpochMs,
	epochNow,
	epochPlus,
	type FacetHost,
	type IdOf,
	type PiRoamPrincipal,
	reportError,
	type Self,
	type SessionId,
	sessionOf,
	uuidv7,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { raiseAsServer, ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import { LogbookKind, type Outcome } from "./contract.ts";
import { lines } from "./lines.ts";
import { Books, nameOf, sessionsIn } from "./logbook.ts";
import { MINUTE } from "./minute.ts";
import { onItsWay } from "./on-its-way.ts";
import { AGAIN_MOST, againText, dueNow, firstLines, fitting, isWanted } from "./owed.ts";
import {
	type Attend,
	type Attended,
	CollieEar,
	DEFAULT_EVERY,
	EMPTY_OWED,
	type Owed,
	OwedAll,
	OwedDesk,
	type OwedKept,
	type OwedPast,
	Unattended,
} from "./owed-contract.ts";
import { turnToStart } from "./pauses.ts";
import { inTime } from "./places.ts";
import { captainsPlugin } from "./plugin.ts";
import { isOver, NO_TURNS, type Review, Turns } from "./reviews.ts";
import { processOf, signsOf, stoppedNow } from "./signs-desk.ts";
import { Pendings } from "./waiting.ts";
import { YouStore } from "./you-contract.ts";

type Root = Ctx<PiRoamPrincipal>;

/** Apart from the book: an older version of the plugin leaves it be. */
export const Oweds = captainsPlugin.thingValue(LogbookKind, "owed", {
	version: 1,
	schema: OwedAll,
	empty: EMPTY_OWED,
});

/** Who reviews whose work: apart, so that what is kept of the reports stays as it was. */
export const Reviews = captainsPlugin.thingValue(LogbookKind, "reviews", {
	version: 1,
	schema: Turns,
	empty: NO_TURNS,
});

const KEPT_PAST = 200;
/** The collie is at work and something is due: looked at again this soon. */
const BUSY_MS = MINUTE / 2;
/** Nothing is due: a look all the same, for sessions that left. */
const REST_MS = 60 * MINUTE;
const LATEST_WAIT_MS = 5 * 365 * 86_400_000;

/** The ids Pi's sessions keep an input under, by its author (`authorKey` of their `session-control.ts`). */
export const orderCarrier = (captain: SessionId, call: string) => `inputs:agent:${captain}:captain:${call}`;
export const reportCarrier = (session: SessionId, run: string) => `inputs:agent:${session}:report:${run}`;
const AGAIN = `inputs:plugin:${captainsPlugin.name}:owed:`;

/** Of each collie, one look at a time; and how often in a row it could not be told. */
const looking = lines<string>();
const failing = new Map<string, number>();
/** Since when a collie rests with a message of these in its queue: Pi may leave it there after a restart. */
const leftAt = new Map<string, number>();

/** The same of what a person wrote in their own chat, and how often it was told since. */
const unreadAt = new Map<string, { readonly at: number; readonly times: number }>();

let wake: ((desk: { home: WorkspaceId; thing: string }) => void) | undefined;
/** The clock looks at a collie soon after `pokeOwed`, while it runs. */
export function onOwed(fn: NonNullable<typeof wake>): () => void {
	wake = fn;
	return () => {
		if (wake === fn) wake = undefined;
	};
}

function close(kept: OwedAll, row: OwedKept, how: OwedPast["how"], note = row.note): void {
	const { run, session, name, outcome, at, start } = row;
	kept.rows = kept.rows.filter((each) => each.run !== run);
	kept.past = [
		...kept.past.filter((each) => each.run !== run),
		{ run, session, name, outcome, at, start, how, note, closedAt: epochNow() },
	].slice(-KEPT_PAST);
}

/** `row` is its session's newest no more: over if the collie had it; else it still goes to it, and is over then. */
function leave(kept: OwedAll, row: OwedKept, how: NonNullable<OwedKept["after"]>): void {
	if (row.got !== null) close(kept, row, how);
	else if (row.after === null || how !== "replaced") row.after = how;
}

/** Back to the collie: what `row` waited for is over. */
function reopen(row: OwedKept, now: EpochMs, soon: boolean): void {
	Object.assign(row, { state: "open", since: now, on: null, until: null, times: 0, soon, carriers: [] });
}

export function owedOf(self: Self<PiRoamPrincipal>, thing: IdOf<typeof LogbookKind>) {
	const value = Oweds.at(self, thing);
	const book = Books.at(self, thing);
	const runtime = self.registry(ServerRuntime);
	const turns = Reviews.at(self, thing);
	const you = self.get(YouStore, {});
	const isOnItsWay = onItsWay(self, thing);
	const pendings = Pendings.at(self, thing);
	const reviewing = () => turns.value.value.reviews;
	/** Ends the reviews `over` says; nothing is written where there is none. */
	const endReviews = async (over: (review: Review) => boolean, ctx: Root): Promise<void> => {
		if (!reviewing().some(over)) return;
		await turns.update((all) => {
			all.reviews = all.reviews.filter((each) => !over(each));
			return all;
		}, ctx);
	};
	/**
	 * Ends what waited for `row`'s other session, unless somebody else reviews its work still: then for that one. After
	 * `endReviews`. Whether it came back to the collie.
	 */
	const comeBack = (row: OwedKept, now: EpochMs, soon: boolean): boolean => {
		const other = reviewing().findLast((each) => each.session === row.session);
		if (other === undefined) reopen(row, now, soon);
		else Object.assign(row, { on: other.by, since: now });
		return other === undefined;
	};

	/** Changes what is kept; what `fn` answers comes back as plain data. */
	const change = async <T>(fn: (kept: OwedAll) => T, ctx: Root): Promise<T> => {
		let said: string | undefined;
		await value.update((kept) => {
			said = JSON.stringify(fn(kept));
			return kept;
		}, ctx);
		return (said === undefined ? undefined : JSON.parse(said)) as T;
	};
	const poke = () => {
		const { home } = book.value.value;
		if (home !== null) wake?.({ home, thing });
	};
	const asServer = <T>(work: (root: Root) => Promise<T>, ctx: Root): Promise<T> =>
		inTime((context) => runtime.value.host.root(work, context), ctx);

	const fatesOf = (captain: SessionId, ids: string[], ctx: Root) =>
		asServer(async (root) => (await root.get(CollieEar, { session: captain })).fates({ ids }, root), ctx);

	/**
	 * Asks Pi for the messages the reports of `runs` went with, and keeps what it says: those that arrived did. Answers
	 * the runs that still wait in the collie's queue.
	 */
	const settle = async (captain: SessionId, runs: readonly string[], ctx: Root): Promise<readonly string[]> => {
		const { rows } = value.value.value;
		const ids = [
			...new Set(rows.flatMap(({ run, carriers }) => (runs.includes(run) ? carriers.map(({ id }) => id) : []))),
		];
		if (ids.length === 0) return [];
		const fates = await fatesOf(captain, ids, ctx);
		const known = new Map(fates.map((each) => [each.id, each]));
		return change((kept) => {
			const queued: string[] = [];
			for (const row of kept.rows) {
				if (!runs.includes(row.run)) continue;
				const left: OwedKept["carriers"] = [];
				for (const { id, sent } of row.carriers) {
					const fate = known.get(id);
					// Pi took it and knows it by no such id: another version of Pi's. It isn't told as if it were lost.
					const placed = fate?.fate === "placed" || (fate?.fate === "none" && sent);
					if (placed) {
						row.got ??= fate.at ?? epochNow();
						row.full = null;
					} else if (fate?.fate !== "dropped") left.push({ id, sent });
					if (fate?.fate === "queued") queued.push(row.run);
				}
				row.carriers = left;
			}
			for (const row of kept.rows.filter(({ after, got }) => after !== null && got !== null))
				close(kept, row, row.after!);
			return queued;
		}, ctx);
	};
	const rowOf = (session: SessionId) =>
		value.value.value.rows.find((each) => each.session === session && each.after === null);
	/** The run of `session`'s report, if the collie has received it. */
	const received = async (session: SessionId, ctx: Root): Promise<string | undefined> => {
		const { captain } = book.value.value;
		const row = rowOf(session);
		if (row === undefined || captain === null) return undefined;
		if (row.got !== null) return row.run;
		await settle(captain, [row.run], ctx);
		const now = await change(({ rows }) => rows.find(({ run }) => run === row.run) ?? null, ctx);
		return now === null || now.got === null ? undefined : now.run;
	};
	const end = async (runs: readonly string[], how: OwedPast["how"], ctx: Root, note?: string): Promise<void> => {
		await change((kept) => {
			for (const row of kept.rows.filter(({ run }) => runs.includes(run))) close(kept, row, how, note);
		}, ctx);
	};

	const look = async (home: WorkspaceId, now: EpochMs, ctx: Root): Promise<number | null> => {
		const { rows, held } = value.value.value;
		const written = await you.unread({ logbook: thing }, ctx);
		if (rows.length + held.length + reviewing().length + written.length === 0) return null;
		const { captain, owner, reports } = book.value.value;
		if (captain === null) return null;
		const things = await ctx.get(Things, {});
		const [place] = await things.archivedOf({ workspaces: [home] }, ctx);
		if (place === undefined) return null;
		// Put away with its flock: as it is until a person restores it.
		if (place.archived) return 6 * REST_MS;
		const here = new Map(
			(await sessionsIn(home, ctx)).map((row) => [
				sessionOf(row.workspace),
				row.presence.kind === "present" ? row.presence : undefined,
			]),
		);
		const own = here.get(captain);
		const shows = (session: SessionId) => ["working", "needs-you"].includes(here.get(session)?.attention ?? "none");
		// To Pi one whose work is on its way is at rest.
		const works = (session: SessionId) => shows(session) || isOnItsWay(session);
		const busy = shows(captain);
		const stopped = own !== undefined && stoppedNow(own);
		const mail =
			written.length === 0 || own === undefined
				? null
				: await writtenTo(captain, written, { busy, stopped, now }, ctx);
		// Its session reported again while an older version of the plugin was in use, which sent it on by itself.
		const newerSent = (row: OwedKept) =>
			row.after === null && reports.some(({ session, at }) => session === row.session && at > row.at);
		// Of those that are about to end, or end once they arrived: whether they did.
		const leaving = rows.filter(
			(row) => row.got === null && (row.after !== null || !here.has(row.session) || newerSent(row)),
		);
		if (leaving.length > 0 && own !== undefined && !stopped && (await isUp(captain, busy, ctx)))
			await settle(
				captain,
				leaving.map(({ run }) => run),
				ctx,
			);
		const every = (value.value.value.every || DEFAULT_EVERY) * MINUTE;
		// Over where the one that reviews left, or isn't at work at all; and where its request for a machine got lost.
		const isAsked = (ticket: string | null) => pendings.value.value.some(({ id }) => id === ticket);
		await endReviews((each) => isOver(each, { here, works, isAsked, every, now }), ctx);
		const kept = await change((all) => {
			for (const row of [...all.rows]) {
				if (newerSent(row)) leave(all, row, "replaced");
				else if (!here.has(row.session)) leave(all, row, "gone");
				else if (row.state === "date" && row.until !== null && row.until <= now) reopen(row, now, true);
				else if (row.state === "session" && row.on === null) {
					// Of one that waited for a machine to review it.
					if (!reviewing().some((each) => each.session === row.session && each.by === null))
						comeBack(row, now, true);
				} else if (row.state === "session" && row.on !== null) {
					// Its report brings this one back at once; here, when none came: it left, or isn't at work at all.
					const over = !here.has(row.on) || (!works(row.on) && now - row.since >= every);
					if (over) comeBack(row, now, true);
				}
			}
			all.warned = all.warned.filter((run) => all.rows.some((row) => row.run === run && row.state === "open"));
			return all;
		}, ctx);
		const waits = [REST_MS];
		if (kept.held.length > 0 && own !== undefined) {
			waits.push(MINUTE);
			if (!busy && !stopped) await tellHeld(captain, kept.held, ctx);
		}
		if (reviewing().length > 0) waits.push(every);
		else if (kept.rows.length === 0 && kept.held.length === 0) return mail?.wait ?? null;
		if (mail !== null) waits.push(mail.wait);
		for (const { state, until } of kept.rows) {
			if (state === "date" && until !== null) waits.push(until - now);
			if (state === "session") waits.push((kept.every || DEFAULT_EVERY) * MINUTE);
		}
		const open = kept.rows.filter(({ state }) => state === "open");
		// Its process fell: it reads nothing until something starts it.
		const down = open.length > 0 && !(await isUp(captain, busy, ctx));

		const late = kept.late * MINUTE;
		// Told once of each: one that came after the last notice is another, though an older one is still there.
		const untold = open.filter(({ run }) => !kept.warned.includes(run));
		if (late > 0 && untold.length > 0) {
			const longest = untold.filter(({ since }) => now - since >= late);
			if (longest.length === 0) waits.push(Math.min(...untold.map(({ since }) => since)) + late - now);
			else {
				const first = longest.reduce((a, b) => (a.since <= b.since ? a : b));
				const doing =
					own === undefined
						? "away"
						: down
							? "down"
							: busy
								? "working"
								: own.attention === "failed"
									? "failed"
									: stopped
										? "stopped"
										: "idle";
				const name = await nameOf(home, ctx);
				await raiseAsServer(
					things,
					Unattended,
					{
						workspace: home,
						input: {
							...{ home, collie: captain, name, doing, since: first.since },
							reports: open.map(({ run, session, name, at }) => ({ run, session, name, at })),
						},
						why: open
							.map((row) => row.name)
							.join(", ")
							.slice(0, 300),
						by: { kind: "plugin", plugin: captainsPlugin.name },
						// Asked again after a cut, it is the same one.
						key: `unattended:${thing}:${first.run}:${first.since}`,
						to: [owner ?? (await things.owner({}, ctx))],
					},
					ctx,
				);
				await change((all) => {
					all.warned = open.map(({ run }) => run);
				}, ctx);
			}
		}

		// Told now of what a person wrote, it is told of its flock another time.
		if (own !== undefined && mail?.told !== true)
			waits.push(await again(captain, open, { on: kept.every > 0, busy, stopped, down, now }, ctx));
		// Whether those arrived is looked at again.
		if (value.value.value.rows.some(({ after }) => after !== null)) waits.push(5 * MINUTE);
		return Math.max(MINUTE / 60, Math.min(...waits));
	};

	/** Whether the collie's process runs, or it needs none now. */
	const isUp = async (captain: SessionId, busy: boolean, ctx: Root): Promise<boolean> =>
		!busy || processOf(await runtime.value.runner(ctx), captain).process === "up";

	/**
	 * Asked for its messages, its process starts, goes on with its work and reads what waits in its queue. One that can't
	 * start is tried again.
	 */
	const lift = async (captain: SessionId, now: EpochMs, ctx: Root): Promise<number> => {
		const turn = turnToStart(now);
		if (turn > 0) return turn;
		await fatesOf(captain, [], ctx).catch(() => ctx.abortSignal?.throwIfAborted());
		return 2 * MINUTE;
	};

	/**
	 * What a person wrote in their own chat (`ids`) and may wait in the collie's queue, where a restart of Pi may leave
	 * it: at rest it should have read it. A word from here gets the queue going; what they wrote isn't sent again.
	 */
	const writtenTo = async (
		captain: SessionId,
		ids: readonly string[],
		{ busy, stopped, now }: Record<"busy" | "stopped", boolean> & { readonly now: EpochMs },
		ctx: Root,
	): Promise<{ readonly wait: number; readonly told: boolean } | null> => {
		const wait = (ms: number) => ({ wait: ms, told: false });
		if (!(await isUp(captain, busy, ctx))) return wait(await lift(captain, now, ctx));
		const fates = await fatesOf(captain, [...ids], ctx);
		const read = fates.flatMap(({ id, fate }) => (fate === "queued" ? [] : [id]));
		if (read.length > 0) await you.read({ logbook: thing, ids: read }, ctx);
		const left = unreadAt.get(thing);
		unreadAt.delete(thing);
		if (read.length === ids.length) return null;
		if (busy) return wait(BUSY_MS);
		if (stopped) return wait(MINUTE);
		const { at, times } = left ?? { at: now, times: 0 };
		const due = at + (times === 0 ? MINUTE : (value.value.value.every || DEFAULT_EVERY) * MINUTE);
		if (now < due || times >= AGAIN_MOST) {
			unreadAt.set(thing, { at, times });
			return wait(now < due ? due - now : REST_MS);
		}
		await asServer(async (root) => {
			await (await root.get(SessionControl, { session: captain })).send(
				{
					text: "Your owner wrote to you in their own chat, and it was left unread. You have it now: answer it there.",
					author: { kind: "plugin", plugin: captainsPlugin.name, name: "Collies" },
					requestId: `unread:${uuidv7()}`,
					whenBusy: "followUp",
				},
				root,
			);
		}, ctx);
		unreadAt.set(thing, { at: now, times: times + 1 });
		return { wait: MINUTE, told: true };
	};

	/** One message for all that waited while it was stopped. Cut off, the same ones are placed once. */
	const tellHeld = async (captain: SessionId, held: OwedAll["held"], ctx: Root): Promise<void> => {
		const ids = held.map(({ id }) => id);
		await asServer(async (root) => {
			await (await root.get(SessionControl, { session: captain })).send(
				{
					text: held.map(({ text }) => text).join("\n\n---\n"),
					author: { kind: "plugin", plugin: captainsPlugin.name, name: "Collies" },
					requestId: `held:${ids.length}:${ids[0]!.slice(-150)}`,
					whenBusy: "followUp",
				},
				root,
			);
		}, ctx);
		await change((all) => {
			all.held = all.held.filter(({ id }) => !ids.includes(id));
		}, ctx);
	};

	/** Tells the collie again what is due, all in one; how long until the next time. */
	const again = async (
		captain: SessionId,
		open: readonly OwedKept[],
		{ on, busy, stopped, down, now }: Record<"on" | "busy" | "stopped" | "down", boolean> & { now: EpochMs },
		ctx: Root,
	): Promise<number> => {
		// The first time a report goes doesn't depend on whether it is sent again.
		const every = (value.value.value.every || DEFAULT_EVERY) * MINUTE;
		const wanted = (rows: readonly OwedKept[]) => rows.filter((row) => isWanted(row, on));
		const next = (rows: readonly OwedKept[]) => dueNow(wanted(rows), every, now).next;
		// Only a look sends these, one at a time: one Pi didn't take by now was cut off.
		const cut = (row: OwedKept) => row.carriers.some(({ id, sent }) => !sent && id.startsWith(AGAIN));
		if (!open.some(cut) && next(open) > 0) return next(open);
		if (down) return lift(captain, now, ctx);
		if (busy || stopped) leftAt.delete(thing);
		if (busy) return BUSY_MS;
		// Stopped, it stays so until somebody writes to it. Pi doesn't say who stopped it: a person is taken for granted.
		if (stopped) return MINUTE;
		const runs = open.map(({ run }) => run);
		const queued = await settle(captain, runs, ctx);
		const rows = (await change((all) => {
			for (const row of all.rows) {
				if (!cut(row) || queued.includes(row.run)) continue;
				row.carriers = row.carriers.filter(({ id, sent }) => sent || !id.startsWith(AGAIN));
				// It never went: not counted.
				Object.assign(row, { soon: true, times: Math.max(0, row.times - 1) });
			}
			return all.rows.filter(({ run, state }) => state === "open" && runs.includes(run));
		}, ctx)) as OwedKept[];
		// What waits in its queue it reads by itself, but at rest it should have by now: told again, it reads both.
		if (queued.length === 0) leftAt.delete(thing);
		else if (!leftAt.has(thing)) leftAt.set(thing, now);
		const rests = now - (leftAt.get(thing) ?? now) >= MINUTE;
		const isLeft = (row: OwedKept) =>
			rests && queued.includes(row.run) && row.times < AGAIN_MOST && now - row.last >= every;
		const ready = wanted(rows.filter(({ run }) => !queued.includes(run)));
		const left = rows.filter(isLeft);
		if (ready.length + left.length === 0) return rests ? every : MINUTE;
		const isFirst = (row: OwedKept) => row.got === null && !queued.includes(row.run);
		const soonest = dueNow(ready, every, now).due;
		const due = fitting(
			rows.filter((row) => left.includes(row) || soonest.includes(row)),
			isFirst,
		);
		if (due.length === 0) return queued.length > 0 && !rests ? Math.min(MINUTE, next(ready)) : next(ready);
		const id = uuidv7();
		const text = againText(due, now, isFirst);
		await change((all) => {
			for (const row of all.rows) {
				if (!due.some(({ run }) => run === row.run)) continue;
				row.carriers = [...row.carriers, { id: `${AGAIN}${id}`, sent: false }];
				// The first time is not again.
				Object.assign(row, {
					times: due.some((each) => each.run === row.run && isFirst(each)) ? 0 : row.times + 1,
					last: now,
					soon: false,
				});
			}
		}, ctx);
		try {
			await asServer(async (root) => {
				await (await root.get(SessionControl, { session: captain })).send(
					{
						text,
						author: { kind: "plugin", plugin: captainsPlugin.name, name: "Collies" },
						requestId: `owed:${id}`,
						whenBusy: "followUp",
					},
					root,
				);
			}, ctx);
		} catch (error) {
			ctx.abortSignal?.throwIfAborted();
			const fails = (failing.get(thing) ?? 0) + 1;
			failing.set(thing, fails);
			if (fails === 1) reportError("collies: a collie was not told again of its flock's reports", error, ctx);
			return Math.min(every, MINUTE * 2 ** fails);
		}
		failing.delete(thing);
		return change((all) => {
			for (const row of all.rows)
				for (const carrier of row.carriers) if (carrier.id === `${AGAIN}${id}`) carrier.sent = true;
			return next(all.rows.filter(({ state }) => state === "open"));
		}, ctx);
	};

	/** The message `session` was given last, while its turn is not known to be over. */
	const orderOf = (session: SessionId | null) =>
		turns.value.value.orders.find((each) => each.session === session)?.order ?? null;
	/** The report of `session` waits for the end of the turn `on` was given last. */
	const waitFor = (session: SessionId, on: SessionId | null, ctx: Root) =>
		turns.update((all) => {
			const order = on === null ? null : orderOf(on);
			all.waits = all.waits.filter((each) => each.session !== session);
			if (on !== null && order !== null) all.waits.push({ session, on, order });
			return all;
		}, ctx);
	/** The work of `session` is reviewed by one more; its report, if the collie had it, waits for that one. */
	const reviewed = async (
		session: SessionId,
		{ by, name, ticket }: Pick<Review, "by" | "name" | "ticket">,
		ctx: Root,
	): Promise<void> => {
		const run = await received(session, ctx).catch(() => undefined);
		const since = epochNow();
		const order = orderOf(by);
		await turns.update((all) => {
			const same = (each: Review) =>
				each.session === session && (by === null ? each.ticket === ticket : each.by === by);
			all.reviews = [...all.reviews.filter((each) => !same(each)), { session, by, name, ticket, order, since }];
			return all;
		}, ctx);
		if (run !== undefined) {
			await change((all) => {
				const row = all.rows.find((each) => each.run === run);
				if (row !== undefined)
					Object.assign(row, { state: "session", since, on: by, until: null, times: 0, soon: false });
			}, ctx);
			await waitFor(session, by, ctx);
		}
		poke();
	};
	/** The one that reviews waited for a machine under `ticket`: it is open now as `by`; `null`: it won't be. */
	const reviewCame = async (ticket: string, by: SessionId | null, ctx: Root): Promise<void> => {
		const review = reviewing().find((each) => each.ticket === ticket && each.by === null);
		if (review === undefined) return;
		const since = epochNow();
		if (by === null) await endReviews((each) => each.ticket === ticket && each.by === null, ctx);
		else
			await turns.update((all) => {
				for (const each of all.reviews)
					if (each.ticket === ticket) Object.assign(each, { by, since, order: orderOf(by) });
				return all;
			}, ctx);
		const came = await change((all) => {
			const row = all.rows.find(
				(each) => each.session === review.session && each.state === "session" && each.on === null,
			);
			if (row === undefined) return false;
			if (by === null) comeBack(row, since, true);
			else Object.assign(row, { on: by, since });
			return by !== null;
		}, ctx);
		if (came) await waitFor(review.session, by, ctx);
		poke();
	};
	/**
	 * Of the messages others wait for `session` to be done with, those still in its queue: Pi keeps them there
	 * until the report of the turn before is kept. Not known: all of them, and it is looked at again.
	 */
	const unread = async (session: SessionId, ctx: Root): Promise<ReadonlySet<string>> => {
		const { reviews, waits } = turns.value.value;
		const ids = [
			...new Set([
				...reviews.flatMap(({ by, order }) => (by === session && order !== null ? [order] : [])),
				...waits.flatMap(({ on, order }) => (on === session ? [order] : [])),
			]),
		];
		if (ids.length === 0) return new Set();
		try {
			const fates = await fatesOf(session, ids, ctx);
			return new Set(fates.flatMap(({ id, fate }) => (fate === "queued" ? [id] : [])));
		} catch {
			ctx.abortSignal?.throwIfAborted();
			return new Set(ids);
		}
	};

	return {
		value,
		turns,
		reviewed,
		reviewCame,
		/** `session` was given the message Pi keeps as `order`. */
		ordered: (session: SessionId, order: string, ctx: Root) =>
			turns.update((all) => {
				all.orders = [...all.orders.filter((each) => each.session !== session), { session, order }].slice(-200);
				return all;
			}, ctx),
		/** `session` has now what was on its way to it: what waits for it counts from here. */
		began: async (session: SessionId, ctx: Root): Promise<void> => {
			const since = epochNow();
			if (reviewing().some(({ by }) => by === session))
				await turns.update((all) => {
					for (const each of all.reviews) if (each.by === session) each.since = since;
					return all;
				}, ctx);
			const waits = ({ state, on }: OwedKept) => state === "session" && on === session;
			if (value.value.value.rows.some(waits))
				await change((all) => {
					for (const row of all.rows) if (waits(row)) row.since = since;
				}, ctx);
			poke();
		},
		/** `session` won't have it: what waited for it goes back to the collie. */
		neverBegan: async (session: SessionId, ctx: Root): Promise<void> => {
			await endReviews(({ by }) => by === session, ctx);
			const now = epochNow();
			const waits = ({ state, on }: OwedKept) => state === "session" && on === session;
			if (value.value.value.rows.some(waits))
				await change((all) => {
					for (const row of all.rows) if (waits(row)) comeBack(row, now, true);
				}, ctx);
			poke();
		},
		/** `session` was given work: nobody reviews what it had done any more. */
		wentOn: (session: SessionId, ctx: Root) => endReviews((each) => each.session === session, ctx),
		look: ({ home, now }: { readonly home: WorkspaceId; readonly now: EpochMs }, ctx: Root) =>
			looking(thing, () => look(home, now, ctx)),
		/**
		 * Keeps the report of `run` before it is sent, once; `closed`: it needs no sending any more. `ready`: the text it
		 * was about to go with. `added`: what this one means for other reports, for the collie to read with it.
		 * `behind`: one before it of its session is not known to have arrived.
		 */
		keep: async (
			report: {
				readonly run: string;
				readonly session: SessionId;
				readonly name: string;
				readonly outcome: Outcome;
				readonly text: string;
				readonly full: string;
			},
			ctx: Root,
		) => {
			const { run, session, name, outcome, text, full } = report;
			const now = epochNow();
			const notYet = await unread(session, ctx);
			const isNew = ![...value.value.value.rows, ...value.value.value.past].some((each) => each.run === run);
			const { reviews, waits } = turns.value.value;
			// It ended: what it reviewed is reviewed, and what it did before is not what is there now.
			const early = (each: Review) => each.by === session && each.order !== null && notYet.has(each.order);
			if (isNew) {
				await endReviews((each) => each.session === session || (each.by === session && !early(each)), ctx);
				// At rest for a moment between the two turns, it isn't taken for idle.
				if (reviews.some(early))
					await turns.update((all) => {
						for (const each of all.reviews) if (early(each)) each.since = now;
						return all;
					}, ctx);
			}
			const waitsOn = (row: OwedKept) =>
				waits.some((each) => each.session === row.session && each.on === session && notYet.has(each.order)) ||
				reviews.some((each) => each.session === row.session && early(each));
			const kept = await change((all) => {
				const known = all.rows.find((each) => each.run === run);
				if (known !== undefined)
					return { at: known.at, closed: false, ready: known.ready ? known.full : null, added: "", behind: false };
				const past = all.past.find((each) => each.run === run);
				if (past !== undefined) return { at: past.at, closed: true, ready: null, added: "", behind: false };
				const added: string[] = [];
				const before = all.rows.find((each) => each.session === session && each.after === null);
				if (before !== undefined) {
					if (before.state !== "open")
						added.push(
							`Its report before this one was set aside by you: ${JSON.stringify(before.note)}. This one takes its place.`,
						);
					leave(all, before, "replaced");
				}
				const behind = all.rows.some((each) => each.session === session);
				const carrier = { id: reportCarrier(session, run), sent: false };
				for (const row of all.rows) {
					if (row.state !== "session" || row.on !== session) continue;
					if (waitsOn(row)) {
						row.since = now;
						continue;
					}
					if (!comeBack(row, now, false)) continue;
					row.carriers = [carrier];
					added.push(
						`${JSON.stringify(row.name)} (session ${row.session}) waited for this one: ${JSON.stringify(row.note)}. See to its report now.`,
					);
				}
				all.rows.push({
					...{ run, session, name, outcome, at: now, start: firstLines(text) },
					...{ state: "open", note: "", since: now, on: null, until: null, full, ready: false },
					...{ got: null, carriers: [carrier], times: 0, last: now, soon: false, after: null },
				});
				return { at: now, closed: false, ready: null, added: added.join("\n"), behind };
			}, ctx);
			poke();
			return kept;
		},
		/** What goes to the collie, all of it, about to be sent. */
		ready: (run: string, full: string, ctx: Root) =>
			change((all) => {
				const row = all.rows.find((each) => each.run === run);
				if (row !== undefined) Object.assign(row, { full, ready: true });
			}, ctx),
		/** Its collie is stopped: the report of `run` isn't sent now. It goes with the others once somebody wrote to it. */
		hold: (run: string, ctx: Root) =>
			change((all) => {
				const { session } = all.rows.find((each) => each.run === run) ?? {};
				// With those before it of its session that never arrived, if there are: in order.
				for (const row of all.rows) if (row.session === session && row.got === null) row.soon = true;
			}, ctx),
		/** Whether a report of `session` before that of `run` was lost on its way: this one then goes after it, with it. */
		lostBefore: async (captain: SessionId, session: SessionId, run: string, ctx: Root): Promise<boolean> => {
			const earlier = value.value.value.rows.filter((each) => each.session === session && each.run !== run);
			const runs = earlier.map((each) => each.run);
			const queued = await settle(captain, runs, ctx);
			return change(
				(all) =>
					all.rows.some((each) => runs.includes(each.run) && !queued.includes(each.run) && each.got === null),
				ctx,
			);
		},
		/** Another message of this plugin's to a stopped collie, kept until somebody wrote to it. */
		holdNote: async (id: string, text: string, ctx: Root) => {
			await change((all) => {
				if (!all.held.some((each) => each.id === id)) all.held.push({ id, text });
			}, ctx);
			poke();
		},
		/** Pi took the message of the report of `run`. */
		sent: (session: SessionId, run: string, ctx: Root) =>
			change((all) => {
				const id = reportCarrier(session, run);
				for (const row of all.rows) for (const each of row.carriers) if (each.id === id) each.sent = true;
			}, ctx),
		received,
		told: (run: string, ctx: Root) => end([run], "told", ctx),
		poke,
		released: async (session: SessionId, ctx: Root) => {
			// Released before the collie had its report, it still gets it.
			await received(session, ctx).catch(() => ctx.abortSignal?.throwIfAborted());
			await change((all) => {
				for (const row of all.rows.filter((each) => each.session === session)) leave(all, row, "released");
			}, ctx);
			await endReviews((each) => each.session === session || each.by === session, ctx);
			poke();
		},
		mark: async (run: string, ctx: Root) => {
			const session = value.value.value.rows.find((each) => each.run === run)?.session;
			await end([run], "person", ctx);
			await endReviews((each) => each.session === session, ctx);
		},
		times: async (times: { readonly every?: number | undefined; readonly late?: number | undefined }, ctx: Root) => {
			await change((all) => {
				all.every = times.every ?? all.every;
				all.late = times.late ?? all.late;
			}, ctx);
			poke();
		},
		/** The collie says what became of a report it received; `crew`: the sessions of its flock. */
		attend: async (
			{ session, state, note, on, until, review }: Attend,
			crew: ReadonlySet<SessionId>,
			ctx: Root,
		): Promise<Attended> => {
			const now = epochNow();
			const back = until === undefined ? undefined : Date.parse(until);
			if (state === "session" && (on === undefined || on === session || !crew.has(on)))
				return { session, ok: false, why: "`on` is another session of your flock, the one it waits for" };
			if (state === "date" && (back === undefined || !(back > now) || back - now > LATEST_WAIT_MS))
				return { session, ok: false, why: "`until` is a time to come, in ISO 8601 with its offset" };
			const run = await received(session, ctx);
			const said = await change((all): Attended => {
				let row = all.rows.find((each) => each.session === session && each.after === null);
				if (row !== undefined && row.run !== run)
					return {
						session,
						ok: false,
						why: "its newest report is still on its way to you: see to it when you have it",
					};
				if (row === undefined) {
					// The newest: one before it may have ended later.
					const past = all.past.filter((each) => each.session === session).sort((a, b) => b.at - a.at)[0];
					if (past === undefined) return { session, ok: false, why: "no report of it waits for you" };
					// Said twice, it is said once. Told and then set to wait, it waits.
					if (state === "done") return { session, ok: true, why: "it was seen to already" };
					if (!crew.has(session)) return { session, ok: false, why: "it left your flock" };
					all.past = all.past.filter((each) => each.run !== past.run);
					const { closedAt: _closedAt, how: _how, ...facts } = past;
					all.rows.push({
						...facts,
						...{ state: "open", since: now, on: null, until: null, full: null, ready: true },
						...{ got: now, carriers: [], times: 0, last: now, soon: false, after: null },
					});
					row = all.rows.at(-1)!;
				}
				if (state === "done") close(all, row, "done", note);
				else
					Object.assign(row, {
						...{ state, note, since: now, times: 0, soon: false },
						on: state === "session" ? on! : null,
						until: state === "date" ? epochPlus(now, back! - now) : null,
					});
				return { session, ok: true };
			}, ctx);
			if (said.ok && state === "session" && review === true)
				await reviewed(session, { by: on!, name: "", ticket: null }, ctx);
			else if (said.ok) {
				// Set to wait for one that reviews it, it is in review still.
				const goesOn = (each: Review) => state === "session" && each.by === on;
				await endReviews((each) => each.session === session && !goesOn(each), ctx);
				await waitFor(session, state === "session" ? on! : null, ctx);
			}
			poke();
			return said;
		},
	};
}

/** What is told of them: without the reports whole, and without how they went. */
export const shownOwed = (
	{ every, late, rows }: OwedAll,
	{ silent, lift }: { readonly silent: number; readonly lift: boolean },
): Owed => ({
	...{ every, late, silent, lift },
	rows: rows.map(({ run, session, name, outcome, at, start, state, note, since, on, until, after }) => ({
		...{ run, session, name, outcome, at, start, state, note, since, on, until, after },
	})),
});

export function serveOwedDesk(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(OwedDesk, ({ thing }, self) => {
		const owed = owedOf(self, thing as IdOf<typeof LogbookKind>);
		const signs = signsOf(self, thing as IdOf<typeof LogbookKind>);
		return {
			poke: () => {
				owed.poke();
				return Promise.resolve(null);
			},
			look: async (at, ctx) => {
				const [first, second] = [
					await owed.look(at, ctx),
					// One that can't be read now is no reason to tell the collie nothing of its reports.
					await looking(`signs ${thing}`, () => signs.look(at.home, at.now, ctx)).catch((error: unknown) => {
						ctx.abortSignal?.throwIfAborted();
						reportError("collies: signs of a flock could not be looked for", error, ctx);
						return 10 * MINUTE;
					}),
				];
				return first === null || second === null ? (first ?? second) : Math.min(first, second);
			},
		};
	});
}
