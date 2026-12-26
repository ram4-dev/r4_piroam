// Which files each collie's chat shows. A file stays while a piece or an answer has it, and goes with the last one. The
// rows say so, in the same commit as the pieces; the disk follows, and what a cut in between leaves there goes as the
// server starts.

import {
	type Ctx,
	epochNow,
	eq,
	invalid,
	type PiRoamPrincipal,
	query,
	reportError,
	type StoreSelf,
	type Table,
	type TableDefinition,
	type Tx,
} from "@earendil-works/pi-roam/v1";
import type { LogbookId } from "./contract.ts";
import { lines } from "./lines.ts";
import type { Piece } from "./you-contract.ts";
import { type diskIn, type Part, UNSHOWN_MS } from "./you-disk.ts";
import { Files, newestPieces, newestTalk, type Pieces, type Talk } from "./you-tables.ts";

type Root = Ctx<PiRoamPrincipal>;
type TableOf<D> = D extends TableDefinition<infer C, infer K> ? Table<C, K> : never;
type Parts = {
	readonly self: StoreSelf<PiRoamPrincipal>;
	readonly pieces: TableOf<typeof Pieces>;
	readonly talk: TableOf<typeof Talk>;
	readonly files: TableOf<typeof Files>;
	readonly disk: () => ReturnType<typeof diskIn>;
};
/** What goes as others come: the ids of what is taken away or replaced, and the piece in its place. */
type Change = { readonly pieces?: readonly string[]; readonly talk?: readonly string[]; readonly now?: Piece };

const keptOf = (...all: readonly (Piece | undefined)[]): string[] =>
	all.flatMap((piece) => piece?.files ?? []).flatMap(({ kept }) => kept ?? []);

export function shelfOf({ self, pieces, talk, files, disk }: Parts) {
	/** What comes to a file of the disk and what takes it away, one at a time. */
	const byFile = lines<string>();
	/** Takes from the disk those of `names` no collie has: after the commit that let go of them. */
	const clear = async (names: readonly string[], ctx: Root): Promise<void> => {
		for (const name of names)
			await byFile(name, async () => {
				const ofIt = query(Files).where((row) => eq(row.kept, name));
				if ((await self.tx((tx) => tx.page(files, ofIt, 1), ctx)).items.length === 0) await disk().remove(name);
				// It has no row, so the next start takes it.
			}).catch((error: unknown) => reportError("collies: a file nobody shows is still on the disk", error, ctx));
	};
	/** How many of the pieces and answers of `logbook`, but for those that go, have each file. */
	const uses = async (tx: Tx, logbook: LogbookId, { pieces: gone = [], talk: unsaid = [], now }: Change) => {
		const count = new Map<string, number>();
		const add = (piece: Piece | undefined) => {
			for (const kept of new Set(keptOf(piece))) count.set(kept, (count.get(kept) ?? 0) + 1);
		};
		add(now);
		for await (const row of tx.rows(pieces, newestPieces({ logbook }))) if (!gone.includes(row.id)) add(row.piece);
		for await (const row of tx.rows(talk, newestTalk({ logbook })))
			if (!unsaid.includes(row.id)) add(row.reply?.piece);
		return count;
	};
	/**
	 * Has `logbook` keep at most `most` bytes with one more file, `kept`: the oldest pieces lose theirs, first those its
	 * owner has seen, never one that waits. Answers the files that went.
	 */
	const makeRoom = async (
		tx: Tx,
		logbook: LogbookId,
		{ kept, size, most }: { readonly kept: string; readonly size: number; readonly most: number },
	): Promise<string[]> => {
		const sizes = new Map<string, number>();
		for await (const row of tx.rows(
			files,
			query(Files).where((each) => eq(each.logbook, logbook)),
		))
			if (row.kept !== kept) sizes.set(row.kept, row.size);
		let over = [...sizes.values()].reduce((sum, each) => sum + each, size) - most;
		if (over <= 0) return [];
		const count = await uses(tx, logbook, {});
		const may = [];
		for await (const row of tx.rows(pieces, newestPieces({ logbook }))) if (!row.waits) may.unshift(row);
		const gone: string[] = [];
		for (const { id, piece } of [...may.filter(({ seen }) => seen), ...may.filter(({ seen }) => !seen)]) {
			const names = new Set(keptOf(piece).filter((name) => name !== kept));
			if (over <= 0) break;
			if (names.size === 0) continue;
			const left = piece.files!.map(({ kept: name, ...file }) =>
				name === undefined || names.has(name) ? file : { ...file, kept: name },
			);
			tx.update(pieces, { logbook, id }, { piece: { ...piece, files: left } });
			for (const name of names) {
				count.set(name, count.get(name)! - 1);
				if (count.get(name)! > 0) continue;
				tx.delete(files, { logbook, kept: name });
				gone.push(name);
				over -= sizes.get(name) ?? 0;
			}
		}
		if (over > 0) throw invalid("args", "there is no room for it: what this collie keeps waits for its owner");
		return gone;
	};

	return {
		clear,
		/** `piece` shows its files from now on. */
		claim: async (tx: Tx, logbook: LogbookId, piece: Piece): Promise<void> => {
			for (const kept of new Set(keptOf(piece))) {
				if ((await tx.get(files, { logbook, kept })) === undefined)
					throw invalid("args", "files: the server has them no more; call again");
				tx.update(files, { logbook, kept }, { shown: true });
			}
		},
		/** Lets go of the files of `out` that nothing else has. Answers those to clear, once this is committed. */
		release: async (
			tx: Tx,
			logbook: LogbookId,
			out: readonly (Piece | undefined)[],
			change: Change,
		): Promise<string[]> => {
			const going = new Set(keptOf(...out));
			if (going.size === 0) return [];
			const count = await uses(tx, logbook, change);
			const gone = [...going].filter((kept) => !count.has(kept));
			for (const kept of gone) tx.delete(files, { logbook, kept });
			return gone;
		},
		/** Takes one part of a file; with the last one, the file is `logbook`'s to show. */
		take: async (logbook: LogbookId, { most, ...given }: Part & { readonly most: number }, ctx: Root) => {
			const part = { ...given, upload: `${logbook}:${given.upload}` };
			const came = await disk().take(part);
			if (came.kind !== "whole") return came;
			const { kept, type } = came;
			const { size } = part;
			let gone: string[] = [];
			try {
				await byFile(kept, async () => {
					await disk().keep(part.upload, kept);
					gone = await self.tx(async (tx) => {
						const went = await makeRoom(tx, logbook, { kept, size, most });
						const shown = (await tx.get(files, { logbook, kept }))?.shown ?? false;
						tx.put(files, { logbook, kept, type, size, at: epochNow(), shown });
						return went;
					}, ctx);
				});
			} catch (error) {
				await disk().drop(part.upload);
				await clear([kept], ctx);
				throw error;
			}
			await clear(gone, ctx);
			return { kind: "kept" as const, kept };
		},
		/** Lets go of what was sent and never shown, and of what a cut left on the disk. */
		tidy: async (ctx: Root): Promise<void> => {
			const now = epochNow();
			const there = await disk().tidy(now);
			const gone = await self.tx(async (tx) => {
				const late: string[] = [];
				const known = new Set<string>();
				for await (const { logbook, kept, shown, at } of tx.rows(files, query(Files)))
					if (shown || now - at <= UNSHOWN_MS) known.add(kept);
					else {
						tx.delete(files, { logbook, kept });
						late.push(kept);
					}
				return [...late, ...there.filter((name) => !known.has(name))];
			}, ctx);
			await clear(gone, ctx);
		},
	};
}
