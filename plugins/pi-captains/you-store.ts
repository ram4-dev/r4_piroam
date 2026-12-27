// Every collie's chat with its owner, as the server keeps it. What a person says is written first and then sent by a
// job that outlives a failure and a restart, in the order they said it. It checks no caller: `you.ts` does.

import { join } from "node:path";
import {
	and,
	type Ctx,
	epochNow,
	eq,
	type FacetHost,
	invalid,
	lt,
	matchesWords,
	obj,
	PersonId,
	type PiRoamPrincipal,
	query,
	reportError,
	SessionId,
	sleep,
	type Tx,
	uuidv7,
} from "@earendil-works/pi-roam/v1";
import { ServerRuntime, ThingRecords } from "@earendil-works/pi-roam/v1/server";
import { LogbookId } from "./contract.ts";
import { OwedDesk } from "./owed-contract.ts";
import { captainsPlugin } from "./plugin.ts";
import { ALSO_MAX, type Ask, type Exchange, type Piece, type PieceRow, YouStore } from "./you-contract.ts";
import { diskIn } from "./you-disk.ts";
import { CHAT, choicesOf, cut, groupOf, isKept, isSameMatter, LIMITS, pieceWords, talkWords } from "./you-pieces.ts";
import { deliver, sentAs } from "./you-post.ts";
import { shelfOf } from "./you-shelf.ts";
import {
	Alone,
	Asks,
	type Book,
	Files,
	newestPieces,
	newestTalk,
	Pieces,
	Sent,
	Talk,
	Told as ToldAt,
} from "./you-tables.ts";

/** What each collie keeps. */
export const MOST_PIECES = 500;
export const MOST_TALK = 1_000;
/** What a holder of the chat gets live, besides all that waits. */
export const LIVE = 50;
const PAGE = 30;
/** Whose the collie's own words are in the talk. */
const NOBODY = "" as PersonId;
const TIDY_MS = 10 * 60_000;
/** The waits before another try to send: doubled from the first up to the longest, for as long as it takes. */
const FIRST_MS = 1_000;
const LONGEST_MS = 60_000;

/** One person's words to one collie, all that wait, one after another. */
const Post = captainsPlugin.job("you-post", {
	version: 1,
	args: obj({ logbook: LogbookId, captain: SessionId, person: PersonId }),
	result: obj({}),
	persist: { resume: "rerun" },
});

type Root = Ctx<PiRoamPrincipal>;
type Past = { readonly before?: string | undefined; readonly words?: string | undefined };

const pieceRow = ({ piece, rev, bornAt, changedAt, answer, seen, later }: PieceRow): PieceRow => ({
	...{ piece, rev, bornAt, changedAt, answer, seen, later },
});
const PIECE_READS = ["piece", "rev", "bornAt", "changedAt", "answer", "seen", "later"] as const;
const exchange = ({ id, how, piece, title, text, person, name, at, sent, reply }: Exchange): Exchange => ({
	...{ id, how, piece, title, text, person, name, at, sent, reply },
});
const TALK_READS = ["id", "how", "piece", "title", "text", "person", "name", "at", "sent", "reply"] as const;

const askRow = ({ logbook, key, id, captain, question, why, choices, request, state }: Ask): Ask => ({
	...{ logbook, key, id, captain, question, why, choices, request, state },
});
const ASK_READS = ["logbook", "key", "id", "captain", "question", "why", "choices", "request", "state"] as const;
/** What Pi's Inbox shows of a piece that asks: nobody answers there to other words than these. */
const askedIn = (piece: Piece) => ({
	question: piece.title ?? "",
	why: piece.text ?? "",
	choices: [...choicesOf(piece)],
});
const isAsked = ({ question, why, choices }: Ask, now: ReturnType<typeof askedIn>) =>
	JSON.stringify([question, why, choices]) === JSON.stringify([now.question, now.why, now.choices]);

/** A page of `rows` with all of `words`, and where the next one starts. */
async function pageOf<R, T>(
	rows: AsyncIterable<R>,
	{ words }: Past,
	{ row, said, place }: { row: (each: R) => T; said: (each: R) => string; place: (each: R) => string },
): Promise<{ rows: T[]; before?: string }> {
	const found: R[] = [];
	for await (const each of rows) {
		if (words !== undefined && !matchesWords(said(each), words)) continue;
		if (found.length === PAGE) return { rows: found.map(row), before: place(found.at(-1)!) };
		found.push(each);
	}
	return { rows: found.map(row) };
}

/**
 * Of `newestFirst`, the one that goes for another to come in: the oldest its owner is done with, else the oldest that
 * waits for nobody. None while there is room; refused where all wait.
 */
async function leaving<R>(
	newestFirst: AsyncIterable<R>,
	most: number,
	is: { done: (row: R) => boolean; waits: (row: R) => boolean },
): Promise<R | undefined> {
	const all: R[] = [];
	for await (const row of newestFirst) all.push(row);
	if (all.length < most) return undefined;
	const goes = all.findLast((row) => is.done(row) && !is.waits(row)) ?? all.findLast((row) => !is.waits(row));
	if (goes === undefined) throw invalid("args", `collies: ${most} wait already, and none of them may go`);
	return goes;
}

export function serveYouStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(YouStore, (_params, self) => {
		const pieces = self.table(Pieces);
		const talk = self.table(Talk);
		const files = self.table(Files);
		const asks = self.table(Asks);
		const sent = self.table(Sent);
		const toldAt = self.table(ToldAt);
		const aloneAt = self.table(Alone);
		const records = self.get(ThingRecords, {});
		const runtime = self.registry(ServerRuntime);
		let opened: ReturnType<typeof diskIn> | undefined;
		// Where, it is told once the server runs.
		const disk = () => {
			opened ??= diskIn(join(runtime.value.dataDir, captainsPlugin.name, "you"));
			return opened;
		};
		const shelf = shelfOf({ self, pieces, talk, files, disk });
		/** One commit, and then from the disk the files it let go of, which `work` adds to `gone`. */
		const commit = async <T>(work: (tx: Tx, gone: string[]) => Promise<T>, ctx: Root): Promise<T> => {
			const gone: string[] = [];
			const answer = await self.tx((tx) => work(tx, gone), ctx);
			await shelf.clear(gone, ctx);
			return answer;
		};
		// What a cut left goes now, and what is never shown an hour after it came.
		self.onLive(async (ctx) => {
			for (;;) {
				await shelf.tidy(ctx).catch((error: unknown) => {
					ctx.abortSignal?.throwIfAborted();
					reportError("collies: the files of the owners' chats could not be tidied", error, ctx);
				});
				await sleep(TIDY_MS, ctx);
			}
		});

		const nextToSend = async (tx: Tx, { logbook, person }: Book & { person: PersonId }) =>
			(
				await tx.page(
					talk,
					query(Talk).where((row) => and(eq(row.logbook, logbook), eq(row.person, person), eq(row.sent, false))),
					1,
				)
			).items[0];
		const post = self.job(Post, {
			run: async (line, ctx) => {
				for (let failed = 0; ; ) {
					const said = await self.tx((tx) => nextToSend(tx, line), ctx);
					if (said === undefined) return {};
					try {
						await runtime.value.host.root((root) => deliver(line.captain, exchange(said), root), ctx);
						await self.tx(async (tx) => {
							tx.update(talk, { logbook: said.logbook, id: said.id }, { sent: true });
							tx.put(sent, { logbook: said.logbook, id: sentAs(said) });
						}, ctx);
						// Whether it was read is looked at with what else the collie has to see to.
						await runtime.value.host.root(
							async (root) => (await root.get(OwedDesk, { thing: said.logbook })).poke(root),
							ctx,
						);
						failed = 0;
					} catch (error) {
						ctx.abortSignal?.throwIfAborted();
						if (failed === 0) reportError("collies: what a person said waits to reach their collie", error, ctx);
						await sleep(Math.min(FIRST_MS * 2 ** failed, LONGEST_MS), ctx);
						failed++;
					}
				}
			},
			// Something said as it ended, or it was cut off too often: it goes on.
			finish: async ({ args }, tx) => {
				if ((await nextToSend(tx, args)) !== undefined)
					tx.start(post, args, { key: `${args.logbook}:${args.person}` });
			},
		});

		const forget = ({ logbook }: Book, ctx: Root) =>
			commit(async (tx, gone) => {
				const its = query(Files).where((row) => eq(row.logbook, logbook));
				for await (const { kept } of tx.rows(files, its)) gone.push(kept);
				tx.deleteWhere(files, (row) => eq(row.logbook, logbook));
				tx.deleteWhere(pieces, (row) => eq(row.logbook, logbook));
				tx.deleteWhere(talk, (row) => eq(row.logbook, logbook));
				// Pi closes what was asked from a place that is gone.
				tx.deleteWhere(asks, (row) => eq(row.logbook, logbook));
				tx.deleteWhere(sent, (row) => eq(row.logbook, logbook));
				tx.delete(toldAt, { logbook });
				tx.delete(aloneAt, { logbook });
				return null;
			}, ctx);
		/** Runs `write`, whose rows then go with the logbook; refused, with nothing left, for one that is gone. */
		const keptWith = async <T>(logbook: LogbookId, write: () => Promise<T>, ctx: Root): Promise<T> => {
			const record = recordOf(logbook);
			const gone = () => invalid("args", "collies: this collie is gone");
			if (!(await records.isBound(record, ctx))) {
				if ((await records.reserve(record, ctx)).kind !== "changed") await records.commit(record, ctx);
				// Whoever did it.
				if (!(await records.isBound(record, ctx))) throw gone();
			}
			const written = await write();
			if (await records.isBound(record, ctx)) return written;
			// It went meanwhile, maybe after its rows were cleared.
			await forget({ logbook }, ctx);
			throw gone();
		};

		type Said = Pick<Exchange, "how" | "piece" | "title" | "text" | "person" | "name">;
		type Told = Book & { readonly captain: SessionId; readonly person: PersonId; readonly requestId: string };
		const wasSaid = async (
			tx: Tx,
			{ logbook, person, requestId }: Pick<Told, "logbook" | "person" | "requestId">,
		) => {
			const same = query(Talk).where((row) =>
				and(eq(row.logbook, logbook), eq(row.person, person), eq(row.request, requestId)),
			);
			return (await tx.page(talk, same, 1)).items.length > 0;
		};
		/** Writes it down and has it sent, both or neither. */
		const add = async (tx: Tx, { logbook, captain, person, requestId }: Told, said: Said, gone: string[]) => {
			const goes = await leaving(tx.rows(talk, newestTalk({ logbook })), MOST_TALK, {
				done: ({ reply, how }) => reply !== null || how === "also",
				waits: ({ sent }) => !sent,
			});
			if (goes !== undefined) {
				tx.delete(talk, { logbook, id: goes.id });
				gone.push(...(await shelf.release(tx, logbook, [goes.reply?.piece], { talk: [goes.id] })));
			}
			const written = {
				...said,
				logbook,
				id: uuidv7(),
				at: epochNow(),
				request: requestId,
				sent: false,
				reply: null,
			};
			tx.put(talk, written);
			tx.start(post, { logbook, captain, person }, { key: `${logbook}:${person}` });
		};
		const asksOf = (tx: Tx, { logbook, id }: Book & { readonly id: string }) =>
			tx.rows(
				asks,
				query(Asks).where((row) => and(eq(row.logbook, logbook), eq(row.id, id))),
			);
		/** Has what piece `id` asks now, `next`, asked in Pi's Inbox once, and nothing it asked before. */
		const askOnly = async (
			tx: Tx,
			{ logbook, id }: Book & { readonly id: string },
			next?: { readonly captain: SessionId; readonly piece: Piece },
		) => {
			const now = next === undefined ? undefined : askedIn(next.piece);
			let has = false;
			for await (const ask of asksOf(tx, { logbook, id })) {
				const { key, state } = ask;
				if (state === "closing") continue;
				if (now !== undefined && isAsked(ask, now)) has = true;
				else if (state === "new" || state === "over") tx.delete(asks, { logbook, key });
				else tx.update(asks, { logbook, key }, { state: "closing" });
			}
			if (next === undefined || now === undefined || has) return;
			const { captain } = next;
			tx.put(asks, { ...now, logbook, key: uuidv7(), id, captain, request: "", state: "new", open: true });
		};
		type Answers = { readonly what: string; readonly person: PersonId; readonly name: string };
		/** The answer of `row`, for good, and on its way to the collie. */
		const answered = async (tx: Tx, told: Told, row: PieceRow, { what, person, name }: Answers, gone: string[]) => {
			const { logbook } = told;
			const { id, title = "" } = row.piece;
			const answer = { what, person, name, at: epochNow() };
			tx.update(pieces, { logbook, id }, { answer, rev: uuidv7(), waits: false, seen: true, later: false });
			await add(tx, told, { how: "answer", piece: id, title, text: what, person, name }, gone);
		};
		/** What the collie said besides, on the piece it showed last and in the talk; once for each run. */
		const besides = async (
			tx: Tx,
			{ logbook, id, run, text }: Book & { readonly id: string; readonly run: string; readonly text: string },
			gone: string[],
		) => {
			const request = `also:${run}`;
			if (await wasSaid(tx, { logbook, person: NOBODY, requestId: request })) return;
			const row = id === CHAT ? undefined : await tx.get(pieces, { logbook, id });
			if (row !== undefined) {
				const both = row.piece.also === undefined || row.seen ? text : `${row.piece.also}\n\n${text}`;
				const piece = { ...row.piece, also: both.length > ALSO_MAX ? text : both };
				const now = { piece, seen: false };
				// One that waits is answered as it was shown: it is the same one still.
				const rev = groupOf(row) === "waits" ? row.rev : uuidv7();
				tx.update(pieces, { logbook, id }, { ...now, rev, waits: isKept({ ...row, ...now }) });
			}
			const goes = await leaving(tx.rows(talk, newestTalk({ logbook })), MOST_TALK, {
				done: ({ reply, how }) => reply !== null || how === "also",
				waits: ({ sent }) => !sent,
			});
			if (goes !== undefined) {
				tx.delete(talk, { logbook, id: goes.id });
				gone.push(...(await shelf.release(tx, logbook, [goes.reply?.piece], { talk: [goes.id] })));
			}
			const about = { piece: row === undefined ? CHAT : id, title: row?.piece.title ?? "" };
			const told = { person: NOBODY, name: "", at: epochNow(), sent: true, reply: null };
			tx.put(talk, { logbook, id: uuidv7(), how: "also", ...about, text, request, ...told });
		};
		const pieceIn = async (tx: Tx, key: Book & { readonly id: string }) => {
			const row = await tx.get(pieces, { logbook: key.logbook, id: key.id });
			if (row === undefined) throw invalid("args", `collies: there is no piece "${key.id}" any more`);
			return row;
		};

		return {
			pieces: self.queries(
				pieces,
				{ map: pieceRow, reads: PIECE_READS },
				{
					waiting: ({ logbook }: Book) =>
						query(Pieces)
							.where((row) => and(eq(row.logbook, logbook), eq(row.waits, true)))
							.orderBy((row) => row.rev, "desc"),
					newest: newestPieces,
				},
			),
			talk: self.queries(talk, { map: exchange, reads: TALK_READS }, { newest: newestTalk }),
			told: self.queries(
				toldAt,
				{ map: ({ at }): number => at, reads: ["at"] },
				{ one: ({ logbook }: Book) => query(ToldAt).where((row) => eq(row.logbook, logbook)) },
			),
			alone: self.queries(
				aloneAt,
				{ map: ({ at }): number => at, reads: ["at"] },
				{ one: ({ logbook }: Book) => query(Alone).where((row) => eq(row.logbook, logbook)) },
			),
			pastPieces: ({ logbook, past }, ctx) =>
				self.tx((tx) => {
					const all = newestPieces({ logbook });
					const { before } = past;
					const rows = before === undefined ? all : all.where((row) => lt(row.rev, before));
					return pageOf(tx.rows(pieces, rows), past, { row: pieceRow, said: pieceWords, place: ({ rev }) => rev });
				}, ctx),
			pastTalk: ({ logbook, past }, ctx) =>
				self.tx((tx) => {
					const all = newestTalk({ logbook });
					const { before } = past;
					const rows = before === undefined ? all : all.where((row) => lt(row.id, before));
					return pageOf(tx.rows(talk, rows), past, { row: exchange, said: talkWords, place: ({ id }) => id });
				}, ctx),
			show: ({ logbook, piece: given, captain }, ctx) =>
				keptWith(
					logbook,
					() =>
						commit(async (tx, gone) => {
							const { id } = given;
							const before = await tx.get(pieces, { logbook, id });
							// Nothing new, so nothing to look at again.
							const { also, ...was } = before?.piece ?? {};
							if (before !== undefined && JSON.stringify(was) === JSON.stringify(given))
								return { answer: before.answer };
							// What was said besides and they didn't see stays on it.
							const piece = also === undefined || before?.seen === true ? given : { ...given, also };
							await shelf.claim(tx, logbook, piece);
							const goes =
								before !== undefined
									? undefined
									: await leaving(tx.rows(pieces, newestPieces({ logbook })), MOST_PIECES, {
											done: ({ seen }) => seen,
											waits: ({ waits }) => waits,
										});
							if (goes !== undefined) tx.delete(pieces, { logbook, id: goes.id });
							const out = [before, goes].flatMap((row) => row ?? []);
							gone.push(
								...(await shelf.release(
									tx,
									logbook,
									out.map((row) => row.piece),
									{ pieces: out.map((row) => row.id), now: piece },
								)),
							);
							const same = before !== undefined && isSameMatter(before.piece, piece);
							const answer = same ? before.answer : null;
							const now = epochNow();
							const asks = captain !== undefined && groupOf({ piece, answer }) === "waits";
							await askOnly(tx, { logbook, id }, asks ? { captain, piece } : undefined);
							tx.put(pieces, {
								...{ logbook, id, piece, answer, rev: uuidv7(), seen: false },
								waits: isKept({ piece, answer, seen: false }),
								bornAt: before?.bornAt ?? now,
								changedAt: now,
								later: same && before.later,
							});
							return { answer };
						}, ctx),
					ctx,
				),
			reply: ({ logbook, about, piece }, ctx) =>
				commit(async (tx, gone) => {
					for await (const { id, piece: on, sent, reply } of tx.rows(talk, newestTalk({ logbook }))) {
						// What has not reached the collie, it does not answer.
						if (on !== about || !sent) continue;
						await shelf.claim(tx, logbook, piece);
						gone.push(...(await shelf.release(tx, logbook, [reply?.piece], { talk: [id], now: piece })));
						tx.update(talk, { logbook, id }, { reply: { piece, at: epochNow() } });
						return null;
					}
					throw invalid(
						"args",
						`about: your owner wrote nothing about "${about}"; leave it out to show a text of its own`,
					);
				}, ctx),
			settle: ({ logbook, said, text, at, before, also }, ctx) =>
				commit(async (tx, gone) => {
					const settled = new Set<string>();
					let isReply = false;
					for await (const row of tx.rows(talk, newestTalk({ logbook }))) {
						// The newest on each piece speaks for those before it.
						if (text === "" || !said.includes(row.id) || settled.has(row.piece)) continue;
						settled.add(row.piece);
						const on = row.piece === CHAT ? undefined : await tx.get(pieces, { logbook, id: row.piece });
						// Answered, or by what became of the piece itself.
						if (row.reply !== null || (on !== undefined && on.changedAt > row.at)) continue;
						const piece: Piece = { id: "", kind: "text", text: cut(text, LIMITS.plain) };
						tx.update(talk, { logbook, id: row.id }, { reply: { piece, at: epochNow() } });
						isReply = true;
					}
					if (also !== undefined && !isReply) await besides(tx, { logbook, ...also }, gone);
					// What came before this run is counted by itself: this one's says nothing of it.
					const last = (await tx.get(toldAt, { logbook }))?.at ?? 0;
					if (before > last) tx.put(aloneAt, { logbook, at: before });
					// Cut short here, the rest is in the other chat alone.
					if (isReply ? cut(text, LIMITS.plain) === text : also?.cut !== true) tx.put(toldAt, { logbook, at });
					return null;
				}, ctx),
			drop: ({ logbook, id }, ctx) =>
				commit(async (tx, gone) => {
					const row = await tx.get(pieces, { logbook, id });
					tx.delete(pieces, { logbook, id });
					await askOnly(tx, { logbook, id });
					gone.push(...(await shelf.release(tx, logbook, [row?.piece], { pieces: [id] })));
					return null;
				}, ctx),
			answer: ({ id, rev, choice, person, name, ...told }, ctx) =>
				keptWith(
					told.logbook,
					() =>
						commit(async (tx, gone) => {
							const { logbook } = told;
							if (await wasSaid(tx, { ...told, person })) return { kind: "taken" as const };
							const row = await pieceIn(tx, { logbook, id });
							if (row.answer !== null) {
								// Theirs too, by Pi's request, or by a click on another device.
								const isTheirs = row.answer.person === person && row.answer.what === choice;
								return isTheirs ? { kind: "taken" as const } : { kind: "already" as const, answer: row.answer };
							}
							// They said yes to what they had in front of them, and to nothing else.
							if (row.rev !== rev) return { kind: "changed" as const };
							if (!choicesOf(row.piece).includes(choice))
								throw invalid("args", `collies: "${choice}" is none of the answers of "${id}"`);
							await askOnly(tx, { logbook, id });
							await answered(tx, { ...told, person }, row, { what: choice, person, name }, gone);
							return { kind: "taken" as const };
						}, ctx),
					ctx,
				),
			say: ({ id, text, person, name, ...told }, ctx) =>
				keptWith(
					told.logbook,
					() =>
						commit(async (tx, gone) => {
							if (await wasSaid(tx, { ...told, person })) return null;
							const on = id === undefined ? undefined : (await pieceIn(tx, { logbook: told.logbook, id })).piece;
							const title = on?.title ?? "";
							await add(
								tx,
								{ ...told, person },
								{ how: "say", piece: id ?? CHAT, title, text, person, name },
								gone,
							);
							return null;
						}, ctx),
					ctx,
				),
			asks: self.queries(
				asks,
				{ map: askRow, reads: ASK_READS },
				{
					open: (_args: Record<never, never>) =>
						query(Asks)
							.where((row) => eq(row.open, true))
							.orderBy((row) => row.key, "asc"),
				},
			),
			askOf: ({ logbook, id, rev, choice }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(pieces, { logbook, id });
					if (row === undefined || row.answer !== null || row.rev !== rev) return null;
					if (!choicesOf(row.piece).includes(choice)) return null;
					for await (const ask of asksOf(tx, { logbook, id })) if (ask.state === "open") return askRow(ask);
					return null;
				}, ctx),
			askBegins: ({ logbook, key }, ctx) =>
				self.tx(async (tx) => {
					const ask = await tx.get(asks, { logbook, key });
					if (ask?.state === "new") tx.update(asks, { logbook, key }, { state: "raising" });
					return ask !== undefined;
				}, ctx),
			askRaised: ({ logbook, key, request }, ctx) =>
				self.tx(async (tx) => {
					const ask = await tx.get(asks, { logbook, key });
					const state = ask?.state === "raising" ? "open" : ask?.state;
					if (state !== undefined) tx.update(asks, { logbook, key }, { request, state });
					return null;
				}, ctx),
			settleAsk: ({ logbook, key, settled }, ctx) =>
				commit(async (tx, gone) => {
					const ask = await tx.get(asks, { logbook, key });
					if (ask === undefined) return null;
					const { id, captain, state } = ask;
					const row = await tx.get(pieces, { logbook, id });
					const waits = state !== "closing" && row !== undefined && row.answer === null;
					if (waits && settled.kind === "over") {
						tx.update(asks, { logbook, key }, { state: "over", open: false });
						return null;
					}
					tx.delete(asks, { logbook, key });
					if (!waits || settled.kind === "over") return null;
					const { person, name } = settled;
					const told = { logbook, captain, person, requestId: `ask:${key}` };
					const what = settled.kind === "answered" ? settled.text : "";
					await answered(tx, told, row, { what, person, name }, gone);
					const why = settled.kind === "declined" ? (settled.why ?? "") : "";
					if (why !== "") {
						const said = {
							how: "say" as const,
							piece: id,
							title: row.piece.title ?? "",
							text: why,
							person,
							name,
						};
						await add(tx, { ...told, requestId: `why:${key}` }, said, gone);
					}
					return null;
				}, ctx),
			unread: ({ logbook }, ctx) =>
				self.tx(async (tx) => {
					const ids: string[] = [];
					const its = query(Sent).where((row) => eq(row.logbook, logbook));
					for await (const { id } of tx.rows(sent, its)) ids.push(id);
					return ids;
				}, ctx),
			read: ({ logbook, ids }, ctx) =>
				self.tx(async (tx) => {
					for (const id of ids) tx.delete(sent, { logbook, id });
					return null;
				}, ctx),
			later: ({ logbook, id, later }, ctx) =>
				self.tx(async (tx) => {
					tx.update(pieces, { logbook, id }, { later });
					return null;
				}, ctx),
			seen: ({ logbook, id, rev }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(pieces, { logbook, id });
					if (row?.rev === rev)
						tx.update(pieces, { logbook, id }, { seen: true, waits: isKept({ ...row, seen: true }) });
					return null;
				}, ctx),
			forget,
			upload: ({ logbook, ...part }, ctx) => keptWith(logbook, () => shelf.take(logbook, part, ctx), ctx),
			file: ({ logbook, kept }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(files, { logbook, kept });
					return row?.shown === true ? { path: disk().pathOf(kept), type: row.type } : null;
				}, ctx),
			tidy: async (ctx) => {
				await shelf.tidy(ctx);
				return null;
			},
		};
	});
}

/** By which the things layer has a logbook's rows cleared as it is deleted (`ThingCleanups`, `you.ts`). */
export const recordOf = (logbook: LogbookId) => ({
	owner: captainsPlugin.name,
	token: `${captainsPlugin.name}.you:${logbook}`,
	thing: logbook,
});
