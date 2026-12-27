// Whose word a run goes by. An agent does what it is told, by whoever tells it: so before it touches a person's feed,
// all that was said to it in this run has to be known as theirs, from the entry that began it to the last. No limit to
// how far back it looks: what can't be read whole isn't known.

import type { Context, IdOf, JsonValue, PersonId } from "@earendil-works/pi-roam/v1";
import { drawnInput, inputAuthor, inputChat } from "@earendil-works/pi-roam/v1/harness";
import { CompactionEntry, chord, type hook, LiveDoc, type ToolTask } from "@earendil-works/pi-roam/v1/worker";
import { getThingWith } from "@earendil-works/pi-roam/v1/worker/harness";
import type { DeskKind } from "./contract.ts";
import { DeskKind as Kind } from "./contract.ts";

type Before = NonNullable<Parameters<typeof hook<typeof ToolTask>>[1]["beforeTool"]>;
type Api = Pick<Parameters<Before>[1], "conversationId" | "entries" | "snapshot">;
type Desk = IdOf<typeof DeskKind>;
const PAGE = 200;

/** The entry this run began with; `undefined`: it isn't known. */
export async function runOf(api: Pick<Api, "conversationId" | "snapshot">, context: Context) {
	return (await api.snapshot(LiveDoc, api.conversationId, context))?.run?.first;
}
export async function isTheirWord(api: Api, person: string, desk: Desk, context: Context): Promise<boolean> {
	const first = await runOf(api, context);
	if (first === undefined) return false;
	const asked = new Map<string, Promise<boolean>>();
	const isTheirs = (from: { session: never } | { automation: never }) => {
		const key = JSON.stringify(from);
		const known =
			asked.get(key) ??
			chord(async (ctx) => (await getThingWith(Kind, desk, "setUp", ctx)).isTheirs({ from }, ctx), context);
		asked.set(key, known);
		return known;
	};
	let words = 0;
	for (let cursor: Parameters<Api["entries"]>[2]; ; ) {
		const page = await api.entries({ minEntryId: first, order: "ascending" }, PAGE, cursor, context);
		for (const entry of page.items) {
			const author = inputAuthor(entry);
			if (author === undefined) {
				// Said to it by nobody that is known; what it was told before, made short, is no new word.
				if (entry.model?.some(({ role }) => role === "user") === true && !CompactionEntry.is(entry)) return false;
				continue;
			}
			words += 1;
			// With it goes what others said to each other.
			if ((inputChat(entry)?.messages ?? 0) > 0) return false;
			if (author.kind === "person") {
				if ((author.person as PersonId as string) !== person) return false;
			} else if (author.kind === "agent") {
				if (!(await isTheirs({ session: author.session as never }))) return false;
			} else if (author.kind === "plugin" && author.plugin === "ram4.automations") {
				const { automation } = (drawnInput(entry)?.data ?? {}) as { automation?: JsonValue };
				if (typeof automation !== "string" || !(await isTheirs({ automation: automation as never }))) return false;
			} else return false;
		}
		cursor = page.next;
		if (cursor === undefined) return words > 0;
	}
}
