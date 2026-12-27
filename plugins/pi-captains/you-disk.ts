// The files of the owners' chats on the server's own disk, in a folder of the Pi's data that only its user reads. Each is
// named by what is in it, so the same file is there once, whoever shows it. It comes in parts, under a name of its own
// until all of it is there. Which collie shows which is the store's to say (`you-store.ts`).

import { createHash, type Hash, randomUUID } from "node:crypto";
import { appendFile, mkdir, readdir, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { invalid } from "@earendil-works/pi-roam/v1";
import { lines } from "./lines.ts";
import { type Media, readMedia } from "./you-media.ts";

const KEPT = /^[0-9a-f]{64}$/;
const PART = ".part";
/** What was sent and not shown, whole or not, is let go of after so long. */
export const UNSHOWN_MS = 60 * 60_000;

type Coming = { readonly temp: string; readonly type: string; readonly hash: Hash; written: number; at: number };
export type Part = {
	/** The sender's own name for it. */
	readonly upload: string;
	readonly as: Media;
	readonly size: number;
	/** Where in it this part goes. */
	readonly at: number;
	readonly bytes: Uint8Array;
};
export type Came =
	| { readonly kind: "more" }
	/** This server has not what came before: it is to be sent from its start. */
	| { readonly kind: "again" }
	/** All of it is there: `keep` or `drop` it. `kept`: its name from then on. */
	| { readonly kind: "whole"; readonly kept: string; readonly type: string };

export function diskIn(folder: string) {
	const coming = new Map<string, Coming>();
	const parts = lines<string>();
	const drop = async (upload: string) => {
		const one = coming.get(upload);
		coming.delete(upload);
		if (one !== undefined) await rm(join(folder, one.temp), { force: true });
	};
	return {
		pathOf: (kept: string) => join(folder, kept),
		take: ({ upload, as, size, at, bytes }: Part): Promise<Came> =>
			parts(upload, async () => {
				if (at === 0) {
					await drop(upload);
					const read = readMedia(as, bytes, size);
					if ("wrong" in read) throw invalid("args", read.wrong);
					await mkdir(folder, { recursive: true, mode: 0o700 });
					const temp = `${randomUUID()}${PART}`;
					coming.set(upload, { temp, type: read.type, hash: createHash("sha256"), written: 0, at: Date.now() });
				}
				const one = coming.get(upload);
				if (one === undefined || one.written !== at) {
					await drop(upload);
					return { kind: "again" };
				}
				if (bytes.length === 0 || at + bytes.length > size) {
					await drop(upload);
					throw invalid("args", "it is not as long as it was said to be; send it again");
				}
				await appendFile(join(folder, one.temp), bytes, { mode: 0o600 });
				one.hash.update(bytes);
				one.written += bytes.length;
				if (one.written < size) return { kind: "more" };
				return { kind: "whole", kept: one.hash.digest("hex"), type: one.type };
			}),
		drop,
		keep: async (upload: string, kept: string) => {
			await rename(join(folder, coming.get(upload)!.temp), join(folder, kept));
			coming.delete(upload);
		},
		remove: (name: string) => rm(join(folder, name), { force: true }),
		/** Lets go of what stopped coming; answers the files there are. */
		tidy: async (now: number): Promise<string[]> => {
			for (const [upload, { at }] of coming) if (now - at > UNSHOWN_MS) await drop(upload);
			// None yet: no folder.
			const names = await readdir(folder).catch(() => []);
			const known = new Set([...coming.values()].map(({ temp }) => temp));
			for (const name of names)
				if (name.endsWith(PART) && !known.has(name)) await rm(join(folder, name), { force: true });
			return names.filter((name) => KEPT.test(name));
		},
	};
}
