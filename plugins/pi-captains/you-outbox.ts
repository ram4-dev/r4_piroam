// What a person said and the server has not confirmed yet, kept on their device: a cut or a reload loses none of it. Each
// goes by the same id however often it is sent, so the server takes it once. It is sent in the order it was said, from
// the page and not from what shows it: closing the chat stops nothing.

import {
	arr,
	BACKGROUND_CONTEXT,
	type Ctx,
	type EpochMs,
	int,
	isChordError,
	obj,
	oneOf,
	opt,
	type PersonId,
	Request,
	type RequestId,
	type Static,
	str,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { plugin, slotOf, useHost, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { useCallback, useEffect, useMemo, useRef } from "react";
import type { LogbookId } from "./contract.ts";
import { captainsPlugin } from "./plugin.ts";
import { requestOf } from "./you-asked.ts";
import { type Answered, type Exchange, You } from "./you-contract.ts";
import { CHAT } from "./you-pieces.ts";

const Out = obj({
	/** The same each time it is sent. */
	requestId: str(),
	/** `dismiss`: what was asked doesn't matter any more. */
	how: oneOf("answer", "say", "dismiss"),
	/** What it is about, or `CHAT`; and what that was called. */
	piece: str(),
	title: str(),
	text: str(),
	/** An answer's: the piece as they had it in front of them. */
	rev: str(),
	at: int(),
	/** The server didn't take it, and why: it is told to them, with its words, until they see to it. */
	refused: opt(oneOf("no", "already", "changed")),
});
export type Out = Static<typeof Out>;
const Outbox = plugin(captainsPlugin.name).pageSlot<readonly Out[]>("you-outbox", {
	initial: [],
	stored: { version: 1, schema: arr(Out), evict: "last" },
});

type Host = ReturnType<typeof useHost>;
type Ended =
	| { readonly kind: "taken"; readonly answered?: Static<typeof Answered> }
	| { readonly kind: "refused"; readonly why: unknown };
type Listener = (out: Out, ended: Ended) => void;
type Chat = { readonly workspace: WorkspaceId; readonly thing: LogbookId };

const FIRST_MS = 1_000;
const LONGEST_MS = 15_000;
/** The chats whose outbox is being sent, and who is told how each thing ended. */
const sending = new Set<string>();
const listening = new Map<string, Set<Listener>>();

/** Whether the server said no. Whatever else goes wrong, it may have taken it: it is asked again. */
const isRefusal = (error: unknown) => isChordError(error, "invalid") || isChordError(error, "forbidden");

/** Answers what Pi has, or says that it doesn't matter any more. */
async function tellPi(request: RequestId, { how, text }: Out, ctx: Ctx): Promise<Static<typeof Answered>> {
	const held = await ctx.get(Request, { request });
	try {
		if (how === "dismiss") await held.decline!({}, ctx);
		else await held.answer!({ answer: { text } }, ctx);
		return { kind: "taken" };
	} catch (error) {
		if (!isRefusal(error)) throw error;
		// Settled: by this same one, whose answer was lost, or by something else before it.
		const { outcome, yourAnswer, youDeclined, answers = [] } = await held.read!({}, ctx);
		if (outcome === null) throw error;
		const said = (value: unknown) => (value as { readonly text?: string } | null | undefined)?.text ?? "";
		if (how === "dismiss" ? youDeclined === true : said(yourAnswer) === text) return { kind: "taken" };
		const [first] = answers;
		const who = { person: first?.person ?? ("" as PersonId), name: first?.name ?? "", at: outcome.at };
		return { kind: "already", answer: { what: said(first?.answer), ...who } };
	}
}

/** What stays to be told of it: that it was refused; and with nobody to hear it now, that it came too late. */
function refusalOf(ended: Ended, isHeard: boolean): Out["refused"] {
	if (ended.kind === "refused") return "no";
	const kind = ended.answered?.kind;
	return isHeard || kind === undefined || kind === "taken" ? undefined : kind;
}

async function sendAll(host: Host, chat: Chat): Promise<void> {
	const { thing } = chat;
	if (sending.has(thing)) return;
	sending.add(thing);
	const box = slotOf(host, Outbox, thing);
	try {
		for (let failed = 0; ; ) {
			const out = box.read().find(({ refused }) => refused === undefined);
			if (out === undefined) return;
			let ended: Ended;
			try {
				const answered = await host.root(async (ctx) => {
					const { requestId, piece, text, rev } = out;
					const request = requestOf(piece);
					if (request !== undefined && out.how !== "say") return tellPi(request, out, ctx);
					const you = await ctx.get(You, chat);
					if (out.how === "answer") return you.answer({ id: piece, rev, choice: text, requestId }, ctx);
					await you.say({ text, requestId, ...(piece === CHAT ? {} : { id: piece }) }, ctx);
					return undefined;
				}, BACKGROUND_CONTEXT);
				ended = { kind: "taken", ...(answered === undefined ? {} : { answered }) };
			} catch (error) {
				if (!isRefusal(error)) {
					await new Promise((done) => setTimeout(done, Math.min(FIRST_MS * 2 ** failed, LONGEST_MS)));
					failed++;
					continue;
				}
				ended = { kind: "refused", why: error };
			}
			failed = 0;
			const heard = [...(listening.get(thing) ?? [])];
			const refused = refusalOf(ended, heard.length > 0);
			box.set((all) =>
				all.flatMap((each) => {
					if (each.requestId !== out.requestId) return [each];
					return refused === undefined ? [] : [{ ...each, refused }];
				}),
			);
			for (const listener of heard) listener(out, ended);
		}
	} finally {
		sending.delete(thing);
	}
}

/**
 * What is not confirmed yet and what was refused, the oldest first; how to say one more thing, and to be done with a
 * refused one. `onEnd`: how each ended.
 */
export function useOutbox(chat: Chat, onEnd: Listener) {
	const host = useHost();
	const { workspace, thing } = chat;
	const [box, setBox] = usePageSlot(Outbox, thing);
	const now = useRef(onEnd);
	now.current = onEnd;
	useEffect(() => {
		const all = listening.get(thing) ?? new Set();
		const listener: Listener = (out, ended) => now.current(out, ended);
		listening.set(thing, all.add(listener));
		return () => void all.delete(listener);
	}, [thing]);
	// Also what a reload found here.
	const waits = box.some(({ refused }) => refused === undefined);
	useEffect(() => {
		if (waits) void sendAll(host, { workspace, thing });
	}, [waits, host, workspace, thing]);
	const send = useCallback(
		(out: Omit<Out, "at">) => {
			setBox((all) => [...all, { ...out, at: Date.now() }]);
			void sendAll(host, { workspace, thing });
		},
		[setBox, host, workspace, thing],
	);
	/** As the talk has what was said, not sent yet. */
	const said = useMemo(
		() =>
			box
				.filter(({ how, refused }) => how === "say" && refused === undefined)
				.map(
					({ requestId, piece, title, text, at }): Exchange => ({
						...{ id: requestId, how: "say", piece, title, text, at: at as EpochMs, sent: false, reply: null },
						...{ person: "" as never, name: "" },
					}),
				)
				.toReversed(),
		[box],
	);
	const drop = useCallback((id: string) => setBox((all) => all.filter(({ requestId }) => requestId !== id)), [setBox]);
	const [going, refused] = useMemo(
		() => [box.filter((out) => out.refused === undefined), box.filter((out) => out.refused !== undefined)],
		[box],
	);
	return { going, refused, said, send, drop };
}
