// What the page knows of how each message was marked, and the way to say whether that was right.

import { BACKGROUND_CONTEXT } from "@earendil-works/pi-roam/v1";
import { useHeld, useHost } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useMemo, useState } from "react";
import { type Answer, Feedback, learns } from "./feedback.contract.ts";
import type { Answers } from "./feeds.tsx";
import type { Row } from "./merge.ts";

const STATE = ["feedback"] as const;
const NONE = [] as const;
/**
 * How each message is marked while it isn't read, by its conversation and its hour: opened or done with, its row no
 * longer says it, and this does. Of one that came already read nobody knows: it may have been marked before.
 */
const marks = new Map<string, Answer["marked"]>();
/** Those that were answered here, and what: how they are drawn after it says nothing of how they were. */
const told = new Map<string, boolean>();
/** Done with: on its way out, its row says one thing and then another. */
const leaving = new Set<string>();
const keyOf = ({ source, id, at }: Pick<Row, "source" | "id" | "at">) => `${source} ${id} ${at}`;
export function noticed(answers: Answers): void {
	for (const [source, { rows }] of Object.entries(answers)) {
		if (!learns(source)) continue;
		// One found by its words says nothing of how it was.
		for (const row of rows.filter(({ reach }) => reach === undefined)) {
			const key = keyOf({ ...row, source });
			if (told.has(key) || leaving.has(key)) continue;
			if (row.waits) marks.set(key, "yes");
			else if (row.unread !== 0) marks.set(key, "no");
			else if (!marks.has(key)) marks.set(key, "");
		}
	}
}
const ruleOf = (row: Row): string =>
	row.waits ? (row.why ?? "direct") : row.muted ? "muted" : row.first === true ? "first" : "none";
const cut = (text: string, most: number) => text.slice(0, most).toWellFormed();

/** How it is set, and when there is something to read again: only for the screen that says it. */
export function useFeedbackState() {
	const hold = useHeld(Feedback, {}, STATE);
	return hold.kind === "ready" ? hold.held.data.feedback : undefined;
}
export type Feeds = ReturnType<typeof useFeedback>;
export function useFeedback(answers: Answers, attention: Answers, raised: ReadonlyMap<string, string>) {
	const host = useHost();
	const hold = useHeld(Feedback, {}, NONE);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const [, setRound] = useState(0);
	useEffect(() => {
		noticed(answers);
		noticed(attention);
		// What was marked before it was drawn is offered from now on.
		setRound((before) => before + 1);
	}, [answers, attention]);
	const plain = held?.plain;
	return useMemo(() => {
		type Plain = NonNullable<typeof plain>;
		const run = <T>(fn: (of: Plain, ctx: Parameters<Parameters<typeof host.root<T>>[0]>[0]) => Promise<T>) =>
			plain === undefined
				? Promise.reject(new Error("inbox: not ready"))
				: host.root((ctx) => fn(plain, ctx), BACKGROUND_CONTEXT);
		const of = ({ source, id, at }: Row) => ({ source: source as Answer["source"], conversation: id, came: at });
		return {
			run,
			/** Whether to ask about one that is being done with. It never fails: then it isn't asked. */
			asks: (row: Row): Promise<boolean> =>
				row.waits && learns(row.source)
					? run((plain, ctx) => plain.asks(of(row), ctx)).catch(() => false)
					: Promise.resolve(false),
			/** Keeps what the person says. Gives what takes it back. `row`: as it was before it was done with. */
			answer: async (row: Row, important: boolean): Promise<() => Promise<void>> => {
				const key = keyOf(row);
				// Before it is raised, and its row says otherwise.
				const before = told.get(key);
				told.set(key, important);
				const back = () => (before === undefined ? told.delete(key) : told.set(key, before));
				const id = await run((plain, ctx) =>
					plain.answer(
						{
							...of(row),
							...{ marked: row.waits ? "yes" : (marks.get(key) ?? ""), rule: ruleOf(row), important },
							reason: row.waits ? cut(row.reason ?? "", 120) : "",
							raise: important && !row.waits,
						},
						ctx,
					),
				).catch((error: unknown) => {
					back();
					throw error;
				});
				setRound((before) => before + 1);
				return async () => {
					await run((plain, ctx) => plain.forget({ id }, ctx));
					back();
					setRound((before) => before + 1);
				};
			},
			/** Whether it can be said of it that it was important, and nobody marked it. */
			misses: (row: Row | undefined): row is Row =>
				plain !== undefined &&
				row !== undefined &&
				learns(row.source) &&
				row.reach === undefined &&
				!row.waits &&
				told.get(keyOf(row)) !== true &&
				// Marked, unless they said that it wasn't and change their mind.
				(marks.get(keyOf(row)) !== "yes" || (told.has(keyOf(row)) && row.unread !== 0)),
			/** Right before it is done with. */
			leaves: (row: Row): void => {
				if (row.waits && learns(row.source)) leaving.add(keyOf(row));
			},
			/** Done with, or put away: no longer raised. Gives what raises it again; `undefined`: it wasn't. */
			lower: async (row: Row): Promise<(() => Promise<void>) | undefined> => {
				const id = raised.get(`${row.source} ${row.id}`);
				if (id === undefined) return undefined;
				const raise = (up: boolean) =>
					run((plain, ctx) => plain.raise({ id, conversation: row.id, up }, ctx)).then(() => undefined);
				await raise(false);
				return () => raise(true);
			},
			/** That chat or sender was left out: its words go. */
			left: (row: Row): void => {
				if (learns(row.source)) void run((plain, ctx) => plain.left({}, ctx)).catch(() => undefined);
			},
		};
	}, [host, plain, raised]);
}
