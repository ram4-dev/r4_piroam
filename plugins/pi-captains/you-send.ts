// From the collie's session to the server: a piece's files, in parts, read where the conversation works as its own tools
// read them; and how a call waits out a server that restarts.

import { type Context, isChordError, sleep, uuidv7, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { chord, type ExecutionEnv } from "@earendil-works/pi-roam/v1/worker";
import type { LogbookId } from "./contract.ts";
import { type Piece, You } from "./you-contract.ts";
import { type Media, PART_BYTES } from "./you-media.ts";

/** The waits before each further try: a server restarting is back within them. */
const RETRY_MS = [1_000, 5_000, 20_000, 60_000];

/** The server has not what came before. */
class Again extends Error {}

/** Does `work`, and again while the server can't be reached. What it refuses, no try will do better. */
export async function trying<T>(work: () => Promise<T>, context: Context): Promise<T> {
	for (let attempt = 0; ; attempt++)
		try {
			return await work();
		} catch (error) {
			context.abortSignal?.throwIfAborted();
			const refused = isChordError(error, "forbidden") || isChordError(error, "invalid");
			const passes = error instanceof Again || (isChordError(error) && !refused);
			const wait = RETRY_MS[attempt];
			if (!passes || wait === undefined) throw error;
			await sleep(wait, context);
		}
}

const must = <T>(result: { ok: true; value: T } | { ok: false; error: Error }): T => {
	if (!result.ok) throw result.error;
	return result.value;
};

type Chat = { readonly workspace: WorkspaceId; readonly thing: LogbookId };

async function sendOne(chat: Chat, path: string, as: Media, env: ExecutionEnv, context: Context): Promise<string> {
	const reader = must(await env.openBinaryReader(must(await env.absolutePath(path, context)), undefined, context));
	try {
		const { size } = must(await reader.info(context));
		const upload = uuidv7();
		return await chord(async (ctx) => {
			const you = await ctx.get(You, chat);
			for (let at = 0; ; ) {
				const bytes = must(await reader.read(at, PART_BYTES, ctx));
				const came = await you.upload({ upload, as, size, at, bytes }, ctx);
				if (came.kind === "kept") return came.kept;
				if (came.kind === "again") throw new Again("the server restarted as it came");
				at += bytes.length;
			}
		}, context);
	} finally {
		await reader.close(context);
	}
}

/** Sends the files of `piece`; answers each as the server kept it, in their order. */
export async function sendFiles(
	chat: Chat,
	{ kind, files = [] }: Piece,
	env: ExecutionEnv | undefined,
	context: Context,
): Promise<string[]> {
	if (files.length > 0 && env === undefined) throw new Error("Not shown. files: you work on no machine now");
	const kept: string[] = [];
	for (const [at, { path }] of files.entries())
		try {
			const as = kind === "video" ? "video" : "image";
			kept.push(await trying(() => sendOne(chat, path, as, env!, context), context));
		} catch (error) {
			context.abortSignal?.throwIfAborted();
			const why = error instanceof Error ? error.message : String(error);
			throw new Error(`Not shown. files ${at + 1}, ${path}: ${why}`, { cause: error });
		}
	return kept;
}
