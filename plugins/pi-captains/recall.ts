// On a session's worker: what its collie took back is not worked on. Pi may have such a message in the session's queue
// already, and begin with it as soon as it can, also after a restart and before the server says anything. So before the
// first request of each run the server is asked, and a run that began with one of those waits there to be stopped.

import {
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
} from "@earendil-works/pi-roam/v1";
import { conversationId } from "@earendil-works/pi-roam/v1/harness";
import { chord, GenerationTask, hook, LiveDoc } from "@earendil-works/pi-roam/v1/worker";
import { type OpenHarness, SessionHarness, SessionSettings } from "@earendil-works/pi-roam/v1/worker/harness";
import { captainsPlugin } from "./plugin.ts";
import { type Recall, RecallDesk, Recalled } from "./recall-contract.ts";

const SERVER = allow({});
const NOT_SERVER = deny("collies: for the server only");
/** How long the server is asked again, when it doesn't answer: a session is not kept from its work for ever. */
const ASK_MS = 60_000;

let opened: { readonly value: OpenHarness | undefined } | undefined;

type ConversationId = ReturnType<typeof conversationId>;
/** How each of `ids` is in the conversation `id`; `runs`: the run under way began with it. */
async function look(open: OpenHarness, id: ConversationId, ids: readonly string[], context: Context) {
	const conversation = await open.durable.conversation(id, context);
	if (conversation === undefined) return [];
	return conversation.commit(async (tx) => {
		const { run } = await tx.doc(LiveDoc, id);
		const all = [];
		for (const each of ids) {
			const sent = await tx.submissionByRequest(id, each);
			if (sent !== undefined)
				all.push({ id: each, sent: sent.id, status: sent.status, runs: run?.inputs.includes(sent.id) === true });
		}
		return all;
	}, context);
}

/** Takes `ids` out of the queue of the conversation `id`; one that runs is for the server to stop, as anybody would. */
async function takeBack(open: OpenHarness, id: ConversationId, ids: readonly string[], context: Context) {
	const out = new Set<string>();
	for (const { id: each, sent, status } of await look(open, id, ids, context))
		if (status === "queued" && (await open.durable.abortSubmission(sent, context, id)) === "aborted") out.add(each);
	const now = await look(open, id, ids, context);
	return ids.map((each): Recall => {
		const one = now.find((sent) => sent.id === each);
		if (one === undefined) return { id: each, became: "none" };
		if (out.has(each) || (one.status === "unanswered" && !one.runs)) return { id: each, became: "withdrawn" };
		return { id: each, became: one.runs ? "runs" : "done" };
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
					if (!known.known) return ids.map((id) => ({ id, became: "none" as const }));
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
			for (;;) {
				const ids = await asked(thing, context);
				const runs =
					ids.length > 0 && (await look(open, api.conversationId, ids, context)).some((each) => each.runs);
				if (!runs) break;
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

async function asked(thing: string, context: Context): Promise<readonly string[]> {
	const from = Date.now();
	for (;;) {
		try {
			return await chord(async (ctx) => (await ctx.get(Recalled, { thing })).ids({}, ctx), context);
		} catch (error) {
			context.abortSignal?.throwIfAborted();
			if (Date.now() - from > ASK_MS) {
				reportError("collies: it is not known whether a session's work was taken back", error, context);
				return [];
			}
			await pause(1_000, context);
		}
	}
}
