// A real Pi with this plugin and an invented internet: a network, a blog with its pictures, and a model that does as told.

import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	type IdOf,
	idOf,
	type PiRoamPrincipal,
	type SessionId,
	ThingsList,
	until,
	type Watchable,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { fauxAssistantMessage, fauxProvider, fauxText, makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	ids,
	owner as machineOwner,
	type PagePerson,
	type TestServer,
	testModelProvider,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { getCurrentTools } from "@earendil-works/pi-roam/v1/worker";
import { DeskKind, type PlanChange, type Settings } from "../contract.ts";
import { FIRST, type Mine } from "../desk.ts";
import type { Step } from "../network.ts";
import { setWorld } from "../world.ts";

export const ROOT = fileURLToPath(new URL("../", import.meta.url));
export type Root = Ctx<PiRoamPrincipal>;

const CRC = Array.from({ length: 256 }, (_, n) => {
	let c = n;
	for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
	return c >>> 0;
});
const chunk = (name: string, data: Buffer): Buffer => {
	const body = Buffer.concat([Buffer.from(name), data]);
	let c = 0xffffffff;
	for (const byte of body) c = CRC[(c ^ byte) & 0xff]! ^ (c >>> 8);
	const [size, sum] = [Buffer.alloc(4), Buffer.alloc(4)];
	size.writeUInt32BE(data.length);
	sum.writeUInt32BE((c ^ 0xffffffff) >>> 0);
	return Buffer.concat([size, body, sum]);
};
/** A picture of one color, as big as asked. */
export function png(width: number, height: number, [r, g, b]: readonly [number, number, number]): Buffer {
	const head = Buffer.alloc(13);
	head.writeUInt32BE(width, 0);
	head.writeUInt32BE(height, 4);
	head.set([8, 2, 0, 0, 0], 8);
	const row = Buffer.concat([Buffer.from([0]), Buffer.concat(Array(width).fill(Buffer.from([r, g, b])))]);
	const all = deflateSync(Buffer.concat(Array(height).fill(row)));
	return Buffer.concat([
		Buffer.from("\x89PNG\r\n\x1a\n", "latin1"),
		...[chunk("IHDR", head), chunk("IDAT", all), chunk("IEND", Buffer.alloc(0))],
	]);
}

export type Extra = Readonly<Record<string, unknown>>;
export const did = "did:plc:abcdefghijklmnopqrstuvwx";
/** A post as Bluesky's API gives it. */
export function blue(
	id: string,
	text: string,
	{ handle = "ana.bsky.social", minutes = 10, ...more }: Extra & { handle?: string; minutes?: number } = {},
) {
	return {
		uri: `at://${did}/app.bsky.feed.post/${id}`,
		author: {
			did,
			handle,
			displayName: handle.split(".")[0],
			avatar: `https://cdn.bsky.app/img/avatar/${handle}.png`,
		},
		record: { text, createdAt: new Date(Date.now() - minutes * 60_000).toISOString(), langs: ["en"] },
		...{ likeCount: 40, repostCount: 4, replyCount: 0, ...more },
	};
}
const json = (value: unknown): Step => ({
	status: 200,
	type: "application/json",
	body: Buffer.from(JSON.stringify(value)),
});

/** What each request finds; `state.posts`: by handle. */
export function outside() {
	const state = {
		posts: {} as Record<string, unknown[]>,
		/** By the start of the address, before anything else. */
		also: {} as Record<string, () => Step>,
		asked: [] as string[],
		off: false,
		/** What the model says to each kind of question. */
		choose: undefined as ((posts: { id: string; text: string }[]) => string) | undefined,
		tell: undefined as ((posts: { id: string; text: string }[]) => string) | undefined,
		judge: undefined as ((posts: { id: string; text: string }[]) => string) | undefined,
		/** Every request the model got. */
		heard: [] as { system: string; text: string; tools: number }[],
		wrong: [] as string[],
	};
	const ask = async (url: URL): Promise<Step> => {
		const at = url.href;
		state.asked.push(at);
		if (state.off) throw new Error("offline");
		const special = Object.entries(state.also).find(([start]) => at.startsWith(start));
		if (special !== undefined) return special[1]();
		if (url.pathname.endsWith("getAuthorFeed"))
			return json({ feed: (state.posts[url.searchParams.get("actor")!] ?? []).map((post) => ({ post })) });
		if (url.pathname.endsWith("searchPosts")) return json({ posts: state.posts[url.searchParams.get("q")!] ?? [] });
		if (url.pathname.endsWith("getPostThread")) return json({ thread: { replies: [] } });
		if (url.hostname === "hn.algolia.com") return json({ hits: [] });
		if (/\.(png|jpg)$/.test(url.pathname)) {
			const hue = [...at].reduce((sum, letter) => sum + letter.charCodeAt(0), 0);
			return { status: 200, type: "image/png", body: png(64, 40, [hue % 200, (hue * 7) % 200, (hue * 13) % 200]) };
		}
		return { status: 404, type: "text/plain", body: Buffer.alloc(0) };
	};
	const faux = fauxProvider({ provider: "faux" });
	/** What the model says to a question. */
	const reply = (text: string): string => {
		const posts = JSON.parse(/<posts>\n([\s\S]*)\n<\/posts>/.exec(text)?.[1] ?? "[]") as {
			id: string;
			text: string;
		}[];
		if (/^Choose/.test(text))
			return state.choose?.(posts) ?? JSON.stringify(posts.map(({ id }) => ({ id, project: null })));
		if (/^You proofread/.test(text)) return "[]";
		if (/^Each "note"/.test(text)) return state.judge?.(posts) ?? "[]";
		if (/^Suggest/.test(text)) return '["speech recognition", "https://evil.example/x", "WebRTC"]';
		const tell = posts.map(({ id, text: was }) => ({
			...{ id, text: `ES ${was}`, quote: null, replies: [], project: "Karaoke", topic: "Audio" },
			why: "Probá el modelo nuevo en la separación de voces.",
		}));
		return state.tell?.(posts) ?? JSON.stringify(tell);
	};
	const answer = (given: unknown) => {
		const { messages } = given as { messages: { role: string; content: unknown }[] };
		const said = messages.map(({ content }) =>
			typeof content === "string" ? content : (content as { text?: string }[]).map(({ text = "" }) => text).join(""),
		);
		const text = said.at(-1)!;
		state.heard.push({ system: said.join("\n"), text, tools: getCurrentTools(messages as never).length });
		return says(reply(text));
	};
	const provider = {
		...faux.provider,
		streamSimple: (...args: Parameters<typeof faux.provider.streamSimple>) => {
			faux.setResponses([answer as never]);
			return faux.provider.streamSimple(...args);
		},
	};
	const world = {
		...{ ask, provider: provider as never, pace: { first: 200, every: 200 } },
		heard: (error: unknown) => state.wrong.push(String((error as Error)?.stack ?? error)),
	};
	setWorld(world);
	return { state, world, reply, close: () => setWorld(undefined) };
}
const says = (text: string) => fauxAssistantMessage([fauxText(text)]);

export async function inside(server: TestServer) {
	const asServer = <T>(fn: (ctx: Root) => Promise<T>) => server.host.root(fn, context);
	const pi = await asServer(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx));
	const desk = await asServer(async (ctx) => {
		const { list } = await ctx.get(ThingsList, { workspace: pi, kind: DeskKind.name, from: "" });
		const { rows } = await until(list, (now) => now.rows.length > 0, within("the desk", ctx));
		return idOf(DeskKind, rows[0]!)! as IdOf<typeof DeskKind>;
	});
	const owner = await machineOwner(server, context);
	const as = async <T>(who: PagePerson, fn: (read: Read, ctx: Root) => Promise<T>): Promise<T> =>
		(await server.client(who, context)).root(async (ctx) => {
			const held = await ctx.get(DeskKind.contract, { workspace: pi, thing: desk });
			try {
				return await fn(withTicks(held, "read")!, ctx as Root);
			} finally {
				held.release();
			}
		}, context);
	const read = <T>(fn: (read: Read, ctx: Root) => Promise<T>) => as(owner, fn);
	const mine = (ready: (now: Mine) => boolean, what: string, who = owner) =>
		as(who, async (own, ctx) =>
			until(
				own.mine as unknown as Watchable<Mine & { ready: boolean }>,
				(now) => now.ready && ready(now),
				within(what, ctx),
			),
		);
	const model = async () => ({
		provider: await testModelProvider(server, { workspace: pi, by: owner, script: [] }, context),
		...{ model: ids.model("faux-1"), thinking: "off" as const },
	});
	/** Keeps some settings and waits for what they bring. */
	const set = async (part: Partial<Settings>, who = owner) => {
		const before = (await as(who, (own, ctx) => own.settings({}, ctx))).settings;
		await as(who, (own, ctx) => own.change({ ...before, ...part }, ctx));
		// The first time, with nothing that looks by itself: asked for, as the person would.
		if (before.sources.length === 0 && part.on !== true) await as(who, (own, ctx) => own.refresh({}, ctx));
	};
	const looked = (after = 0, who = owner) => mine(({ working, last }) => !working && last > after, "a look", who);
	/** As the agent of a session the person made, called `name`. */
	const agentSets = async (change: PlanChange, name: string) => {
		const session = await asServer(async (ctx) => {
			const by = { kind: "person", person: owner.person } as const;
			return (
				await makeWorkspace(
					await ctx.get(Things, {}),
					SessionWorkspace,
					{ workspace: pi, name, input: {}, by },
					ctx,
				)
			).workspace;
		});
		await server.host.root(
			async (ctx) => {
				const held = await (ctx as Root).get(DeskKind.contract, { workspace: session as WorkspaceId, thing: desk });
				try {
					await withTicks(held, "setUp")!.setPlan({ change, run: "" }, ctx as Root);
				} finally {
					held.release();
				}
			},
			context,
			{ principal: { kind: "worker", session: session as string as SessionId } },
		);
	};
	return { ...{ agentSets, pi, desk, owner, as, read, mine, set, looked, asServer }, model };
}
export const KARAOKE = {
	...FIRST,
	...{ projects: [{ name: "Karaoke", about: "Separates voices from songs, in the browser" }] },
	...{ sources: ["@ana.bsky.social"], language: "es-AR" as const, on: false },
};
const heldOf = (ctx: Root) => ctx.get(DeskKind.contract, {} as never);
/** Only for its type. */
const readOf = (held: Awaited<ReturnType<typeof heldOf>>) => withTicks(held, "read");
export type Read = NonNullable<ReturnType<typeof readOf>>;
