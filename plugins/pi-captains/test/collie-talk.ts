// What a test says to a session of a collie's place, and what its requests carried.
import type { SessionId } from "@earendil-works/pi-roam/v1";
import { withTicks } from "@earendil-works/pi-roam/v1";
import { AgentConversation, SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import { ROOT_CONVERSATION } from "@earendil-works/pi-roam/v1/testing";
import { captainsPlugin } from "../plugin.ts";
import type { CaptainServer } from "./captain-server.ts";

type Server = Pick<CaptainServer, "captain" | "root">;

/** Sends the collie `text` and waits until it answered: its answer. */
export async function ask({ captain: session, root }: Server, text: string): Promise<string> {
	const answers = () =>
		root(async (ctx) => (await ctx.get(SessionControl, { session })).answer({ entries: 100 }, ctx));
	const before = (await answers()).answers.length;
	await root(async (ctx) => {
		const author = { kind: "plugin", plugin: captainsPlugin.name, name: "Test" } as const;
		await (await ctx.get(SessionControl, { session })).send({ text, author, requestId: text }, ctx);
	});
	for (let tries = 0; tries < 300; tries++) {
		const now = await answers();
		if (now.state === "idle" && now.answers.length > before) return now.answers.at(-1)!.text;
		await new Promise((resolve) => setTimeout(resolve, 100));
	}
	throw new Error(`no answer to "${text}"`);
}

/** The sections of `session`'s prompt, as its newest request had them. */
export async function shown({ captain, root }: Server, session: SessionId = captain): Promise<Record<string, string>> {
	const { items } = await root(async (ctx) =>
		withTicks(await ctx.get(AgentConversation, { session, conversation: ROOT_CONVERSATION }), "read")!.entries(
			{ limit: 100, order: "descending" },
			ctx,
		),
	);
	const now = new Map<string, string>();
	// Each request brings only those new or changed then, `null` for one gone; the oldest come first.
	for (const { model } of items as { model?: { role: string; sections?: Record<string, string | null> }[] }[])
		for (const { role, sections } of model ?? [])
			for (const [key, text] of Object.entries((role === "system" && sections) || {}))
				if (text === null) now.delete(key);
				else now.set(key, text);
	return Object.fromEntries(now);
}
