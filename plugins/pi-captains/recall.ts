// On a session's worker: what its collie took back is not worked on. Pi may have such a message in the session's queue
// already, and begin with it as soon as it can, also after a restart and before the server says anything. So before the
// first request of each run the server is asked, and a run that began with one of those waits there to be stopped.

import {
	AssistantEntry,
	allow,
	awaitWithContext,
	type Context,
	constant,
	contribute,
	deny,
	type FacetHost,
	type PiRoamPrincipal,
	reportError,
	until,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import { conversationId } from "@earendil-works/pi-roam/v1/harness";
import { chord, GenerationTask, hook, LiveDoc } from "@earendil-works/pi-roam/v1/worker";
import { type OpenHarness, SessionHarness, SessionSettings } from "@earendil-works/pi-roam/v1/worker/harness";
import { captainsPlugin } from "./plugin.ts";
import { type Recall, RecallDesk, Recalled } from "./recall-contract.ts";

const SERVER = allow({});
const NOT_SERVER = deny("collies: for the server only");
/**
 * How long the server is asked, whether it answers an error or nothing, and how long each time: a session is not kept
 * from its work for ever.
 */
const ASK_MS = Number(process.env.RAM4_COLLIES_ASK_MS ?? 60_000);
const ONCE_MS = ASK_MS / 4;

let opened: { readonly value: OpenHarness | undefined } | undefined;

type ConversationId = ReturnType<typeof conversationId>;
/** How each of `ids` that Pi has is in the conversation `id`. */
async function look(open: OpenHarness, id: ConversationId, ids: readonly string[], context: Context) {
	const conversation = await open.durable.conversation(id, context);
	if (conversation === undefined) return [];
	return conversation.commit(async (tx) => {
		const { run } = await tx.doc(LiveDoc, id);
		const all = [];
		for (const each of ids) {
			const sent = await tx.submissionByRequest(id, each);
			if (sent === undefined) continue;
			let worked = false;
			if (sent.entry !== undefined) {
				const since = { conversationId: id, minEntryId: sent.entry, order: "ascending" } as const;
				// The first thing it said or did comes right after what it was given.
				const { items } = await tx.scanEntries(since, 50);
				worked = items.some((entry) => {
					const said = AssistantEntry.is(entry) ? entry.model?.[0] : undefined;
					return said?.role === "assistant" && said.content.length > 0;
				});
			}
			const runs = run?.inputs.includes(sent.id) === true;
			all.push({ id: each, sent: sent.id, isQueued: sent.status === "queued", runs, worked });
		}
		return all;
	}, context);
}

/** Takes `ids` out of the queue of the conversation `id`; one that runs is for the server to stop, as anybody would. */
async function takeBack(open: OpenHarness, id: ConversationId, ids: readonly string[], context: Context) {
	for (const { sent, isQueued } of await look(open, id, ids, context))
		if (isQueued) await open.durable.abortSubmission(sent, context, id);
	const now = await look(open, id, ids, context);
	return ids.map((each): Recall => {
		const { runs = false, worked = false } = now.find((sent) => sent.id === each) ?? {};
		return { id: each, runs, worked };
	});
}

export function serveRecall(host: FacetHost<PiRoamPrincipal>): void {
	contribute(host, captainsPlugin.id("recall-harness"), (self) => {
		opened = self.registry(SessionHarness);
	});
	host.serve(
		RecallDesk,
		(_params, _principal, _admitted, self) => {
			const harness = self.registry(SessionHarness);
			const settings = self.registry(SessionSettings);
			return {
				takeBack: async ({ ids }, ctx) => {
					const open = (await until(harness, (value) => value !== undefined, ctx))!;
					const known = (await until(settings, (value) => value != null, ctx))!;
					if (!known.known) return ids.map((id) => ({ id, runs: false, worked: false }));
					return takeBack(open, conversationId(known.main), ids, ctx);
				},
			};
		},
		{ admit: (_params, principal) => constant(principal.kind === "server" ? SERVER : NOT_SERVER) },
	);
}

/** The runs asked about already, by their messages. */
const cleared = new Set<string>();

/** The hook of a crew session under logbook `thing`; `main`: whether a conversation is the session's own. */
export const recallHook = (thing: string, main: (conversation: string) => boolean) =>
	hook(GenerationTask, {
		beforeRequest: async (_request, api, context) => {
			const open = opened?.value;
			if (open === undefined || !main(String(api.conversationId))) return undefined;
			const live = await open.durable.snapshot(LiveDoc, api.conversationId, context);
			const run = live?.run?.inputs.join(" ") ?? "";
			if (run === "" || cleared.has(run)) return undefined;
			// One taken back goes no further: the server is about to stop it, and that ends this wait.
			for (let isTaken = false; ; ) {
				const ids = await asked(thing, context);
				// Known to be taken back, no silence of the server's lets it go on.
				if (ids === undefined && isTaken) continue;
				if (ids === undefined) break;
				const runs =
					ids.length > 0 && (await look(open, api.conversationId, ids, context)).some((each) => each.runs);
				if (!runs) break;
				isTaken = true;
				await pause(1_000, context);
			}
			cleared.add(run);
			return undefined;
		},
	});

/** Until `ms` went by; rejects once `context` ends. */
async function pause(ms: number, context: Context): Promise<void> {
	await awaitWithContext(new Promise<void>((resolve) => setTimeout(resolve, ms)), context);
}

/** What was taken back; `undefined`: the server didn't say. */
async function asked(thing: string, context: Context): Promise<readonly string[] | undefined> {
	const from = Date.now();
	for (;;) {
		const once = withAbortSignal(AbortSignal.timeout(ONCE_MS), context);
		try {
			const answer = chord(async (ctx) => (await ctx.get(Recalled, { thing })).ids({}, ctx), once);
			return await awaitWithContext(answer, once);
		} catch (error) {
			context.abortSignal?.throwIfAborted();
			if (Date.now() - from >= ASK_MS) {
				reportError("collies: it is not known whether a session's work was taken back", error, context);
				return undefined;
			}
			await pause(Math.min(1_000, ONCE_MS), context);
		}
	}
}
