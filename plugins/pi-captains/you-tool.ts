// What the collie itself gets for its chat with its owner: the tool `show`, and a safety net for a run that was told
// something there and ended without it. Only the collie of a flock gets either.

import {
	AssistantEntry,
	arr,
	bool,
	type Context,
	contribute,
	described,
	epochNow,
	type FacetHost,
	int,
	num,
	obj,
	opt,
	type PiRoamPrincipal,
	reportError,
	sessionOf,
	str,
} from "@earendil-works/pi-roam/v1";
import { conversationId, drawnInput } from "@earendil-works/pi-roam/v1/harness";
import {
	chord,
	defineExtension,
	type EntryId,
	GenerationTask,
	hook,
	StringEnum,
} from "@earendil-works/pi-roam/v1/worker";
import {
	defineTool,
	HarnessPlugins,
	type HeldThing,
	HeldThings,
	SessionSettings,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { LogbookKind } from "./contract.ts";
import { CaptainToolSets } from "./contract.worker.ts";
import { plainOrCode } from "./plain.ts";
import { captainsPlugin } from "./plugin.ts";
import { ALSO_MAX, OwnerSaid, type Piece, SAID_MAX, type SaidData, You } from "./you-contract.ts";
import { choicesOf, isGoodbye, isRepeated, KINDS, readPiece, refusal, STAGES } from "./you-pieces.ts";
import { sendFiles, trying } from "./you-send.ts";

/** The rule and the tool in one text: it is sent with every request, so each word of it is paid for each time. */
export const DESCRIPTION = `Puts one piece in your owner's own chat.
The same \`id\` changes a piece in its place: a job is one card.
Prefer a picture, a video or a number to words. Titles of up to 6 words, text of up to 20, in their language, no jargon, no ids or paths.
\`decision\`, \`question\` and \`choice\` wait on top until answered, and in Pi's Inbox: ask one thing, and nowhere else.`;

/** When to show and when not: read before every request, beside the rest of what a collie is told. */
export const RULES = `Your owner has a chat of their own and seldom reads this one: there they see only what you \`show\`. Most turns show nothing.
- Show what they asked for or wait for, what they have to decide, and what went wrong that they should know of. A report, coordination, a notice, a check or a step: never.
- Say a thing once. What can wait goes into one piece as they write or as the job ends.
- An \`<owner-message>\` or \`<owner-answer>\` comes from there: answer it with \`show\`. What they write here, answer here.`;

type Held = Pick<HeldThing<typeof LogbookKind>, "thing" | "workspace">;

/** Loose on purpose: what doesn't fit is said back in words (`readPiece`). `own`: the logbook of this collie. */
export const showTool = (own: () => Held | undefined) =>
	defineTool({
		name: "show",
		// The model's alone, as what it shows is.
		direct: true,
		callers: ["model"],
		scope: "main",
		description: DESCRIPTION,
		parameters: obj({
			id: str(),
			kind: StringEnum(KINDS),
			title: opt(str()),
			text: opt(str()),
			stage: opt(described(StringEnum(STAGES), "job")),
			session: opt(described(str(), "The flock session behind it")),
			files: opt(
				described(
					arr(obj({ path: str(), label: opt(str()) })),
					"On your machine. compare: before, after; choice: one each; decision, question, try, trouble, text: one image at most",
				),
			),
			actions: opt(described(arr(str()), "Buttons. decision, question: 2 or 3; try: 1")),
			pick: opt(described(int(), "choice: the one you recommend, from 1")),
			spends: opt(described(bool(), "decision: costs money or can't be undone")),
			value: opt(described(str(), "number, trouble")),
			series: opt(described(arr(obj({ label: str(), value: num() })), "number: 2 to 8")),
			url: opt(described(str(), "try: https")),
			report: opt(described(str(), "Where the detail is")),
			short: opt(described(str(), 'Its name in passing: "the logo"')),
			about: opt(described(str(), 'text: the piece whose message it answers, or "chat"')),
		}),
		// The same piece again changes nothing.
		replay: "safe",
		execute: async (piece, api, context) => {
			const held = own();
			if (held === undefined) throw new Error("collies: your logbook can't be reached now; try again");
			const read = readPiece(piece);
			if ("wrong" in read) throw new Error(refusal(read.wrong));
			const chat = { workspace: held.workspace, thing: held.thing };
			const kept = await sendFiles(chat, read.piece, api.env, context);
			const put = () => chord(async (ctx) => (await ctx.get(You, chat)).show({ piece, kept }, ctx), context);
			const { answer } = await trying(put, context);
			const { about, piece: put1 } = read;
			const one = { at: epochNow(), id: about ?? put1.id, isReply: about !== undefined, piece: put1 };
			// What was in its place is not there to be read any more.
			const others = shows.filter(({ id, isReply }) => id !== one.id || isReply !== one.isReply);
			shows = [...others.slice(-MOST_SHOWS), one];
			const said = answer?.what === "" ? "that they won't" : `"${answer?.what}"`;
			const text =
				answer === null
					? choicesOf(read.piece).length > 0
						? "Shown; it waits for them. If you end here, end with just the question: their phone shows your last words."
						: 'Shown. What you end with they read too; with nothing to add, end with just "Done".'
					: `Shown. They answered it already: ${said}.`;
			return { output: [{ type: "text", text }] };
		},
	});

type AfterRun = NonNullable<Parameters<typeof hook<typeof GenerationTask>>[1]["afterRun"]>;
type Api = Parameters<AfterRun>[1];
type ConversationId = Api["conversationId"];

/** What this session showed lately, by any of its ways to call a tool: when, on which piece, and what. */
let shows: readonly {
	readonly at: number;
	readonly id: string;
	readonly isReply: boolean;
	readonly piece: Pick<Piece, "title" | "text">;
}[] = [];
const MOST_SHOWS = 50;

/** Whether a run that showed `showed` ended with nothing more to read: no words, a goodbye, or what is there already. */
const isNothingNew = (words: string, showed: typeof shows): boolean =>
	words.trim() === "" ||
	isGoodbye(words) ||
	isRepeated(
		words,
		showed.map(({ piece }) => piece),
	);

/** What the run was told from the owner's chat, also while it worked, and when it began. */
async function saidIn(api: Api, first: EntryId, last: EntryId, context: Context) {
	const said: string[] = [];
	let began: number | undefined;
	const range = { minEntryId: first, maxEntryId: last, order: "ascending" } as const;
	for (let cursor: Parameters<Api["entries"]>[2]; ; ) {
		const page = await api.entries(range, 100, cursor, context);
		for (const entry of page.items) {
			began ??= entry.model?.[0]?.timestamp;
			if (entry.kind === OwnerSaid.kind) said.push((drawnInput(entry)?.data as SaidData).id);
		}
		cursor = page.next;
		if (cursor === undefined) return { said, began: began ?? Number.POSITIVE_INFINITY };
	}
}

/** When the last final answer before entry `first` was given, as Pi dates it; 0: none near. */
async function answeredBefore(api: Api, first: EntryId, context: Context): Promise<number> {
	const range = { maxEntryId: first, order: "descending" } as const;
	let cursor: Parameters<Api["entries"]>[2];
	for (let pages = 0; pages < 5; pages++) {
		const page = await api.entries(range, 100, cursor, context);
		for (const { id, model } of page.items) {
			const message = id < first ? model?.[0] : undefined;
			if (message?.role !== "assistant" || message.content.some(({ type }) => type === "toolCall")) continue;
			// Of thinking alone too: Pi marks it as unread.
			if (message.content.some((part) => (part.type === "text" ? part.text : "x").trim() !== ""))
				return message.timestamp;
		}
		cursor = page.next;
		if (cursor === undefined) break;
	}
	return 0;
}

/**
 * A run that was told something in the owner's chat and showed no answer to it: its last words are one. Asked again
 * after a restart, it changes nothing more.
 */
const netHook = (own: () => Held | undefined, isMain: (conversation: ConversationId) => boolean) =>
	hook(GenerationTask, {
		afterRun: async (run, api, context) => {
			const held = own();
			if (held === undefined || !isMain(api.conversationId)) return undefined;
			const { said, began } = await saidIn(api, run.first, run.last, context);
			const showed = shows.filter(({ at }) => at >= began);
			const last = showed.at(-1);
			if (said.length === 0 && last === undefined) return undefined;
			const message = (await api.entry(AssistantEntry, run.answer, context))?.model?.[0];
			const words =
				message?.role === "assistant"
					? message.content.flatMap((part) => (part.type === "text" ? [part.text] : [])).join("")
					: "";
			// They read words, not Markdown.
			const text = plainOrCode(words, SAID_MAX - 1);
			if (text === "" && last === undefined) return undefined;
			const also =
				last === undefined || isNothingNew(words, showed)
					? {}
					: {
							also: {
								id: last.id,
								run: String(run.answer),
								text: words.slice(0, ALSO_MAX),
								cut: words.length > ALSO_MAX,
							},
						};
			const before = await answeredBefore(api, run.first, context);
			const at = epochNow();
			const settle = () =>
				chord(async (ctx) => {
					await (await ctx.get(You, { workspace: held.workspace, thing: held.thing })).settle(
						{ said, text, at, before, ...also },
						ctx,
					);
				}, context);
			await trying(settle, context).catch((error: unknown) => {
				context.abortSignal?.throwIfAborted();
				reportError("collies: a collie's last words did not reach its owner's chat", error, context);
			});
			return undefined;
		},
	});

export function serveYouTools(host: FacetHost<PiRoamPrincipal>): void {
	contribute(host, captainsPlugin.id("you-tools"), (self) => {
		const things = self.registry(HeldThings);
		/** The nearest logbook, when this session is its collie. */
		const own = (): Held | undefined => {
			const held = things.value?.things.get(LogbookKind.name)?.at(-1) as HeldThing<typeof LogbookKind> | undefined;
			if (held === undefined) return undefined;
			return held.ref.book?.value.captain === sessionOf(held.workspace) ? held : undefined;
		};
		const settings = self.registry(SessionSettings);
		// A subagent's runs are no words of the collie's.
		const isMain = (conversation: ConversationId) => {
			const now = settings.value;
			return now?.known !== true || conversationId(now.main) === conversation;
		};
		self.contribute(CaptainToolSets, {
			about: "What your owner sees goes through `show`, a tool of its own.",
			prompt: RULES,
			tools: () => [showTool(own)],
		});
		self.contribute(HarnessPlugins, [
			defineExtension({ name: captainsPlugin.id("you"), hooks: [netHook(own, isMain)] }),
		]);
	});
}
