// On a session's worker: the scripted model, and the attempts, all through the harness's public API.

import {
	AssistantEntry,
	allow,
	type Context,
	constant,
	contribute,
	defineFacet,
	deny,
	isChordError,
	type PersonId,
	type Provider,
	until,
} from "@earendil-works/pi-roam/v1";
import { type ConversationKey, conversationId, inputAuthor } from "@earendil-works/pi-roam/v1/harness";
import {
	chord,
	defineDoc,
	defineExtension,
	type EntryId,
	type EntryRecord,
	fauxAssistantMessage,
	fauxProvider,
	fauxToolCall,
	GenerationTask,
	hook,
	InboxDoc,
	LiveDoc,
	type SubmissionRecord,
	type TaskId,
} from "@earendil-works/pi-roam/v1/worker";
import {
	HarnessPlugins,
	type OpenHarness,
	SessionHarness,
	SessionSettings,
	thingHarness,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { ModelProviderCode } from "@earendil-works/pi-roam/v1/worker/providers";
import { stopConversation } from "@earendil-works/pi-roam/v1/worker/sessions";
import {
	AttemptEntry,
	Attempts,
	type Known,
	PROBE_PROVIDER,
	Presence,
	ProbeModel,
	probePlugin,
	type Step,
} from "./contract.ts";

/** The ends of this conversation's runs: its first and last entries, and whether the server was there then. */
type End = { first: EntryId; last: EntryId; server: "server-there" | "server-gone" | "none" };
const EndsDoc = defineDoc<{ ends: End[] }>({
	kind: probePlugin.id("ends"),
	version: 1,
	scope: "conversation",
	history: "latest",
	fork: "initial",
	initial: () => ({ ends: [] }),
	checkpointWhen: () => true,
});

/** An input nobody but others could have sent: not an attempt's. */
const isForeign = (entry: EntryRecord) =>
	!AttemptEntry.is(entry) && (inputAuthor(entry) !== undefined || entry.model?.[0]?.role === "user");

/** Attempt `attempt` as it is on record now, all read in one commit; and the task of the run that has it. */
async function look(open: OpenHarness, key: ConversationKey, attempt: string, ctx: Context & { incarnation: string }) {
	const id = conversationId(key);
	return open.durable.commit(async (tx) => {
		const known: Known = {
			...{
				status: "absent",
				reason: "",
				detail: "",
				sentBoot: "",
				nowBoot: ctx.incarnation,
				answer: "",
				mark: "none",
				counted: "none",
			},
			...{ outputTokens: 0, endedAt: 0, foreignInRun: 0, foreignBefore: 0, foreignQueued: 0, runs: false },
		};
		const record: SubmissionRecord | undefined = await tx.submissionByRequest(id, attempt);
		if (record?.type !== "input") return { known, record: undefined, task: undefined };
		known.status = record.status;
		if (record.status === "unanswered") {
			known.reason = record.reason;
			known.detail = typeof record.detail === "string" ? record.detail : JSON.stringify(record.detail ?? "");
		}
		if (record.status === "done") known.answer = String(record.answer);
		const live = await tx.doc(LiveDoc, id);
		const task: TaskId | undefined = live.run?.inputs.includes(record.id) === true ? live.run.taskId : undefined;
		known.runs = task !== undefined;
		const inbox = await tx.doc(InboxDoc, id);
		known.foreignQueued = inbox.items.filter((item) => item.id !== record.id).length;
		if (record.entry === undefined) return { known, record, task };
		const all: EntryRecord[] = [];
		for (let cursor: Parameters<typeof tx.scanEntries>[2]; ; ) {
			const page = await tx.scanEntries({ conversationId: id, order: "ascending" }, 200, cursor);
			all.push(...page.items);
			if (page.next === undefined) break;
			cursor = page.next;
		}
		const at = all.findIndex((entry) => entry.id === record.entry);
		const own = all[at]!;
		const data = own.data as { drawn?: { boot?: string } } | undefined;
		known.sentBoot = data?.drawn?.boot ?? "";
		const end = (await tx.doc(EndsDoc, id)).ends.find(({ first, last }) => first <= own.id && own.id <= last);
		const run = end === undefined ? guessed(all, at) : all.filter(({ id }) => end.first <= id && id <= end.last);
		const inRun = task === undefined ? run.filter(isForeign).length : live.run!.inputs.length - 1;
		known.foreignInRun = inRun;
		known.counted = task !== undefined ? "live" : end === undefined ? "guess" : "end";
		known.foreignBefore = all.filter((entry) => entry.id < run[0]!.id && isForeign(entry)).length;
		known.mark = end?.server ?? "none";
		for (const entry of run) {
			const message = entry.model?.[0];
			if (!AssistantEntry.is(entry) || message?.role !== "assistant") continue;
			known.outputTokens += message.usage.output;
			known.endedAt = message.timestamp;
		}
		return { known, record, task };
	}, ctx);
}

/**
 * The run of the input at `at`, only by the order of the entries: from the inputs right before it to its answer, or to
 * the next input after an error.
 */
function guessed(all: readonly EntryRecord[], at: number): EntryRecord[] {
	let first = at;
	while (first > 0 && isForeign(all[first - 1]!)) first--;
	let last = at;
	for (let n = at + 1; n < all.length; n++) {
		const entry = all[n]!;
		const message = entry.model?.[0];
		if (message?.role !== "assistant" && !isForeign(entry)) {
			if (AttemptEntry.is(entry)) break;
			continue;
		}
		last = n;
		if (message?.role === "assistant" && message.stopReason !== "toolUse") break;
	}
	return all.slice(first, last + 1);
}

function instructed(): Provider {
	const faux = fauxProvider({ provider: PROBE_PROVIDER, api: "probe" });
	return {
		...faux.provider,
		streamSimple: (model, context, options) => {
			const asked = context.messages.findLast(({ role }) => role === "user");
			const json = /<<(\{.*?\})>>/.exec(JSON.stringify(asked?.content).replaceAll('\\"', '"'))?.[1];
			const step = JSON.parse(json ?? '{"say":"ok"}') as Step;
			const ran = context.messages.at(-1)?.role === "toolResult";
			faux.setResponses([
				async () => {
					if ("sleep" in step && !ran)
						return fauxAssistantMessage([fauxToolCall("bash", { command: `sleep ${step.sleep}` })], {
							stopReason: "toolUse",
						});
					const wait = "think" in step ? step.think : "sleep" in step ? step.rest : undefined;
					if (wait !== undefined)
						await new Promise<void>((resolve) => {
							const timer = setTimeout(resolve, wait);
							options?.signal?.addEventListener("abort", () => {
								clearTimeout(timer);
								resolve();
							});
						});
					if ("fails" in step && step.fails !== undefined)
						return fauxAssistantMessage([], { stopReason: "error", errorMessage: step.fails });
					return fauxAssistantMessage("say" in step ? step.say : "listo");
				},
			]);
			return faux.provider.streamSimple(model, context, options);
		},
	};
}

export default defineFacet((host, self) => {
	thingHarness(self, ProbeModel);
	self.contribute(ModelProviderCode, [{ kind: ProbeModel.name, load: async () => instructed() }]);
	contribute(host, probePlugin.id("ends"), (own) => {
		const harness = own.registry(SessionHarness);
		const noted = hook(GenerationTask, {
			// Asks the server whether it is there, and notes the answer beside the run. Its server gone, the worker's own
			// host is closed already (`released`) or the call finds no link (`unavailable`): codes of Chord's, no text.
			onRunEnd: async (end, api, context) => {
				const { first, last } = end;
				if (first === undefined || last === undefined) return;
				const server = await chord(async (ctx) => (await ctx.get(Presence, {})).here({}, ctx), context).then(
					() => "server-there" as const,
					(error: unknown) =>
						isChordError(error, "unavailable") || isChordError(error, "released") ? "server-gone" : "none",
				);
				await harness.value?.durable.commit(async (tx) => {
					(await tx.doc(EndsDoc, api.conversationId)).ends.push({ first, last, server });
				}, context);
			},
		});
		own.contribute(HarnessPlugins, [defineExtension({ name: probePlugin.id("ends"), hooks: [noted] })]);
	});
	host.serve(
		Attempts,
		(_params, _principal, _admitted, object) => {
			const harness = object.registry(SessionHarness);
			const settings = object.registry(SessionSettings);
			const opened = async (ctx: Context) => {
				const open = (await until(harness, (value) => value !== undefined, ctx))!;
				const known = await until(settings, (value) => value != null, ctx);
				if (known?.known !== true) throw new Error("no main conversation");
				return { open, key: known.main };
			};
			return {
				send: async ({ attempt, text }, ctx) => {
					const { open, key } = await opened(ctx);
					const author = { kind: "plugin", plugin: probePlugin.name, name: "RStack Factory" } as const;
					// In the commit that admits the input: sent again by a later server, it keeps the first one's.
					const entry = { kind: AttemptEntry.kind, data: { attempt, boot: ctx.incarnation } };
					await open.submit(key, { text, requestId: attempt, author, entry, whenBusy: "followUp" }, ctx);
					return (await look(open, key, attempt, ctx)).known;
				},
				look: async ({ attempt }, ctx) => {
					const { open, key } = await opened(ctx);
					return (await look(open, key, attempt, ctx)).known;
				},
				cancel: async ({ attempt, how }, ctx) => {
					const { open, key } = await opened(ctx);
					const now = () => look(open, key, attempt, ctx);
					const { record } = await now();
					// Queued: taken back by itself, whoever else waits.
					if (record?.status === "queued") await open.durable.abortSubmission(record.id, ctx, conversationId(key));
					for (;;) {
						const { known, task } = await now();
						if (task === undefined) return { shared: false, known };
						if (how !== "stop" && known.foreignInRun > 0) return { shared: true, known };
						if (how === "look-then-stop" && known.foreignQueued > 0) return { shared: true, known };
						if (how === "stop" || how === "look-then-stop") {
							await stopConversation(open, key, ctx);
							return { shared: false, known: (await now()).known };
						}
						// The run may have gone on to its next task meanwhile, with others in it: look again.
						await open.ready(ctx);
						if ((await open.durable.abortTask(task, ctx)) === "marked") {
							await open.durable.waitForTask(task, ctx);
							const { known } = await now();
							if (how === "own-task-continue" && known.foreignQueued > 0) {
								const conversation = await open.durable.conversation(conversationId(key), ctx);
								// Refused while busy: then a run of somebody's takes them.
								await conversation?.submit({ type: "continue" }, ctx).catch(() => undefined);
							}
							return { shared: false, known };
						}
					}
				},
				foreign: async ({ id, text, person, whenBusy }, ctx) => {
					const { open, key } = await opened(ctx);
					const author =
						person === undefined
							? ({ kind: "plugin", plugin: probePlugin.name, name: "Otro" } as const)
							: // Cast: the test's own person.
								({ kind: "person", person: person as PersonId, name: "Nora" } as const);
					await open.submit(key, { text, requestId: id, author, whenBusy }, ctx);
					return {};
				},
				foreignState: async ({ id }, ctx) => {
					const { open, key } = await opened(ctx);
					return open.durable.commit(async (tx) => {
						const record = await tx.submissionByRequest(conversationId(key), id);
						return {
							...{ status: record?.status ?? "absent", reason: record?.reason ?? "" },
							answer: record?.answer === undefined ? "" : String(record.answer),
						};
					}, ctx);
				},
				contents: async (_args, ctx) => {
					const { open, key } = await opened(ctx);
					const { submissions, tasks } = await open.durable.inspect(ctx);
					return open.durable.commit(async (tx) => {
						const id = conversationId(key);
						const { items } = await tx.scanEntries({ conversationId: id, order: "ascending" }, 100);
						const live = await tx.doc(LiveDoc, id);
						return {
							...{ entries: items.length, inputs: submissions.length },
							...{ tasks: tasks.length, working: live.run !== undefined },
						};
					}, ctx);
				},
			};
		},
		{
			admit: (_params, principal) =>
				constant(principal.kind === "server" ? allow({}) : deny("probe: this takes the server only")),
		},
	);
});
