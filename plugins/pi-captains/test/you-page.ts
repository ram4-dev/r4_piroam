// A page on a Pi of its own with a collie that shows its owner things: what the browser tests of their chat share.
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	idOf,
	type PiRoamPrincipal,
	type SessionId,
	ThingsList,
	until,
	uuidv7,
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
import { PART_BYTES } from "../you-media.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

type Root = Ctx<PiRoamPrincipal>;

type Shown = {
	readonly kind: string;
	readonly files?: readonly { readonly path: string; readonly label?: string }[];
} & Record<string, unknown>;
type Chat = Awaited<ReturnType<Root["get"]>> & { readonly upload: (part: Part, ctx: Root) => Promise<Came> };
type Part = { upload: string; as: "image" | "video"; size: number; at: number; bytes: Uint8Array };
type Came = { readonly kind: "more" | "again" } | { readonly kind: "kept"; readonly kept: string };

/** The server's copy of the file at `path`, sent in parts as the tool does. */
async function keep(you: Chat, path: string, kind: string, ctx: Root): Promise<string> {
	const file = new Uint8Array(await readFile(path));
	const upload = uuidv7();
	for (let at = 0; ; at += PART_BYTES) {
		const part = { upload, as: kind === "video" ? "video" : "image", size: file.length, at } as const;
		const came = await you.upload({ ...part, bytes: file.slice(at, at + PART_BYTES) }, ctx);
		if (came.kind === "kept") return came.kept;
		if (came.kind === "again") throw new Error(`${path} was not taken whole`);
	}
}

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
	const colorScheme = dark ? "dark" : "light";
	const page = await openPage(
		{ plugins: [ROOT, TEST_MODEL_PROVIDER, ...beside], as: owner, viewport, colorScheme },
		context,
	);
	const close = async () => {
		await page.close(context);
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
			/** Shows them as `show` does: each with its files kept first. */
			show: async (...pieces: readonly Shown[]) => {
				for (const piece of pieces) {
					const kept: string[] = [];
					for (const { path } of piece.files ?? [])
						kept.push(await lead((you, ctx) => keep(you, path, piece.kind, ctx)));
					await lead((you, ctx) => you.show({ piece, kept }, ctx));
				}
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

/** `link.deaf()`: the page hears no answer; `cut()`: no link, over a reload too; `back()`. */
export const LINK = `(() => {
	const Real = WebSocket;
	const all = new Set();
	let deaf = false;
	const off = () => sessionStorage.getItem("link") === "off";
	window.WebSocket = class extends Real {
		constructor(url, ...rest) {
			super(off() ? "ws://127.0.0.1:9/" : url, ...rest);
			all.add(this);
			this.addEventListener("message", (event) => deaf && event.stopImmediatePropagation());
		}
	};
	window.link = {
		deaf: () => { deaf = true; },
		cut: () => { sessionStorage.setItem("link", "off"); for (const each of all) each.close(); },
		back: () => { deaf = false; sessionStorage.removeItem("link"); dispatchEvent(new Event("online")); },
	};
})()`;
export const link = async (browser: Browser, how: "deaf" | "cut" | "back") => {
	// Whether they may write here is known a moment after the pieces are.
	if (how !== "back") await browser.wait(`document.querySelector("[data-you-text]") !== null`);
	await browser.evaluate(`link.${how}()`);
};
