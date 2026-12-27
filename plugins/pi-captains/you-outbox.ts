// What a person said and the server has not confirmed yet, kept on their device: a cut or a reload loses none of it. Each
// goes by the same id however often it is sent, so the server takes it once. It is sent in the order it was said, from
// the page and not from what shows it: closing the chat stops nothing.

import {
	arr,
	BACKGROUND_CONTEXT,
	type EpochMs,
	int,
	isChordError,
	obj,
	oneOf,
	type Static,
	str,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { plugin, slotOf, useHost, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { useCallback, useEffect, useMemo, useRef } from "react";
import type { LogbookId } from "./contract.ts";
import { captainsPlugin } from "./plugin.ts";
import { type Answered, type Exchange, You } from "./you-contract.ts";
import { CHAT } from "./you-pieces.ts";

const Out = obj({
	/** The same each time it is sent. */
	requestId: str(),
	how: oneOf("answer", "say"),
	/** What it is about, or `CHAT`; and what that was called. */
	piece: str(),
	title: str(),
	text: str(),
	/** An answer's: the piece as they had it in front of them. */
	rev: str(),
	at: int(),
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

async function sendAll(host: Host, chat: Chat): Promise<void> {
	const { thing } = chat;
	if (sending.has(thing)) return;
	sending.add(thing);
	const box = slotOf(host, Outbox, thing);
	try {
		for (let failed = 0; ; ) {
			const [out] = box.read();
			if (out === undefined) return;
			let ended: Ended;
			try {
				const answered = await host.root(async (ctx) => {
					const you = await ctx.get(You, chat);
					const { requestId, piece, text, rev } = out;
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
			box.set((all) => all.filter(({ requestId }) => requestId !== out.requestId));
			for (const listener of listening.get(thing) ?? []) listener(out, ended);
		}
	} finally {
		sending.delete(thing);
	}
}

/** What is not confirmed yet, the oldest first, and how to say one more thing; `onEnd`: how each ended. */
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
	const waits = box.length > 0;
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
				.filter(({ how }) => how === "say")
				.map(
					({ requestId, how, piece, title, text, at }): Exchange => ({
						...{ id: requestId, how, piece, title, text, at: at as EpochMs, sent: false, reply: null },
						...{ person: "" as never, name: "" },
					}),
				)
				.toReversed(),
		[box],
	);
	return { box, said, send };
}
