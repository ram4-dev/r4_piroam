// A page on a Pi of its own with a collie that shows its owner things: what the browser tests of their chat share.
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	idOf,
	type PiRoamPrincipal,
	type SessionId,
	ThingsList,
	until,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import {
	type Browser,
	ids,
	openPage,
	owner,
	SHOTS,
	TEST_MODEL_PROVIDER,
	testModelProvider,
	type Viewport,
} from "@earendil-works/pi-roam/v1/testing";
import { Captain, type CaptainInput, LogbookKind } from "../contract.ts";
import { You } from "../you-contract.ts";
import { connected } from "./you-connect.ts";

type Root = Ctx<PiRoamPrincipal>;

/** `beside`: the folders of other plugins, a look for one. `script`: what the collie's model answers. */
export async function youPage({
	viewport,
	script = ["ok"],
	made = {},
	beside = [],
	dark = false,
}: {
	readonly viewport: Viewport;
	readonly script?: string[];
	readonly made?: CaptainInput;
	readonly beside?: readonly string[];
	readonly dark?: boolean;
}) {
	await mkdir(SHOTS, { recursive: true });
	const { root, clear } = await connected();
	const colorScheme = dark ? "dark" : "light";
	const page = await openPage(
		{ plugins: [root, TEST_MODEL_PROVIDER, ...beside], as: owner, viewport, colorScheme },
		context,
	);
	const close = async () => {
		await page.close(context);
		await clear();
	};
	const asServer = <T>(fn: (ctx: Root) => Promise<T>) => page.server.host.root(fn, context);
	try {
		const home = await asServer(async (ctx) => {
			const things = await ctx.get(Things, {});
			const pi = await things.pi({}, ctx);
			const provider = await testModelProvider(page.server, { workspace: pi, by: page.as, script }, context);
			const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
			const by = { kind: "person", person: page.as.person } as const;
			const input = { mission: "", model, icon: "collie:mate:4da363", ...made };
			return (await makeWorkspace(things, Captain, { workspace: pi, name: "Canela", input, by }, ctx)).workspace;
		});
		const thing = await asServer(async (ctx) => {
			const list = await ctx.get(ThingsList, { workspace: home, kind: LogbookKind.name, from: "" });
			const { rows } = await until(list.list, (all) => all.rows.length > 0, ctx);
			return idOf(LogbookKind, rows[0]!)!;
		});
		const book = await asServer(async (ctx) => {
			const held = withTicks(await ctx.get(LogbookKind.contract, { workspace: home, thing }), "read")!;
			return until(held.book, ({ captain }) => captain !== null, ctx);
		});
		const captain = book.captain as SessionId;
		/** Runs `fn` on the chat as the collie itself. */
		const lead = <T>(fn: (you: Awaited<ReturnType<typeof chat>>, ctx: Root) => Promise<T>) =>
			page.server.host.root(async (ctx) => fn(await chat(ctx), ctx), context, {
				principal: { kind: "worker", session: captain },
			});
		const chat = (ctx: Root) => ctx.get(You, { workspace: captain, thing });
		return {
			...page,
			close,
			home,
			captain,
			lead,
			show: async (...pieces: readonly Record<string, unknown>[]) => {
				for (const piece of pieces) await lead((you, ctx) => you.show({ piece }, ctx));
			},
			visit: async () => {
				await page.open(`/at/w/${home}?app=${CodingApp}`);
				await page.browser.wait('document.querySelector("[data-you=ready] [data-you-pane]") !== null');
			},
			shot: (name: string) => page.browser.screenshot(join(SHOTS, `you-${name}.png`)),
		};
	} catch (error) {
		await close();
		throw error;
	}
}
export type YouPage = Awaited<ReturnType<typeof youPage>>;

export const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
/** Which piece is in front; "" the end. */
export const front = (browser: Browser) =>
	browser.evaluate<string>('document.querySelector("[data-you-pane]").dataset.youPane');
export const inFront = (browser: Browser, id: string) =>
	browser.wait(`document.querySelector("[data-you-pane]")?.dataset.youPane === ${JSON.stringify(id)}`);
