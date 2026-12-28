// The set: a Pi of its own with made-up collies, each sheep of theirs a session at work, on a model that answers by a
// script. The same server, page and tools as the plugin's browser tests; nothing of a real person or installation.

import { readFile } from "node:fs/promises";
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
	callAnswer,
	ids,
	openPage,
	owner,
	TEST_MODEL_PROVIDER,
	testModelProvider,
} from "@earendil-works/pi-roam/v1/testing";
import { Captain, type CrewRole, LogbookKind } from "../../contract.ts";
import { You } from "../../you-contract.ts";
import { PART_BYTES } from "../../you-media.ts";
import { fakeGithub, fakeIssue } from "../fake-github.ts";
import type words from "./textos.es.json";

export type Words = typeof words;
type Root = Ctx<PiRoamPrincipal>;
const PLUGIN = fileURLToPath(new URL("../../", import.meta.url));

/** What the page is seen at: its size in its own pixels, and how many of the screen's each one takes. */
export const VIEW = { width: 1152, height: 648 } as const;
export const DENSITY = 3;

/** Longer than any shot takes to record, and over by itself in any case. */
const WORK = callAnswer("bash", { command: "sleep 2400" });
type Sheep = {
	readonly name: string;
	readonly role?: CrewRole;
	readonly script?: readonly string[];
	readonly stop?: true;
	readonly issue?: string;
};
const ROLES: readonly (CrewRole | undefined)[] = ["worker", "worker", "verifier", "validation", "architect", undefined];

/** A picture's file as the tool `show` sends it: by parts, kept by the server. */
async function keep(
	you: { upload: (part: never, ctx: Root) => Promise<unknown> },
	path: string,
	ctx: Root,
): Promise<string> {
	const file = new Uint8Array(await readFile(path));
	const upload = uuidv7();
	for (let at = 0; ; at += PART_BYTES) {
		const part = { upload, as: "image", size: file.length, at, bytes: file.slice(at, at + PART_BYTES) };
		const came = (await you.upload(part as never, ctx)) as { kind: string; kept: string };
		if (came.kind === "kept") return came.kept;
	}
}

const REPO = "octocat/maceta";
export type OnSet = Awaited<ReturnType<typeof openSet>>;
/** `answers`: what the first collie's model says, one after the other. `waits`: a sheep that ended and is up to its owner; `rests`: all of them did;
 * `reports`: each one that worked says at length what it did, and goes on once it is told. */
export async function openSet(
	words: Words,
	{
		look,
		answers = ["Listo."],
		rests = false,
		waits = false,
		reports = false,
		dark = false,
	}: {
		look: string;
		answers?: readonly string[];
		rests?: boolean;
		waits?: boolean;
		reports?: boolean;
		dark?: boolean;
	},
) {
	const { collies, sesiones } = words.historia;
	// The issues of who ended, closed: that is what takes a sheep into the pen. On a GitHub that is a file here.
	const github = rests
		? fakeGithub({
				[REPO]: {
					issues: sesiones.principal.map((title, at) => fakeIssue(REPO, at + 1, { title, state: "CLOSED" })),
				},
			})
		: undefined;
	const page = await openPage(
		{
			plugins: [PLUGIN, look, TEST_MODEL_PROVIDER],
			as: owner,
			viewport: { ...VIEW, phone: false },
			colorScheme: dark ? "dark" : "light",
		},
		context,
	);
	const { server, browser } = page;
	const asServer = <T>(fn: (ctx: Root) => Promise<T>) => server.host.root(fn, context);
	const by = { kind: "person", person: page.as.person } as const;
	const pi = await asServer(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx));
	let models = 0;
	const model = async (script: readonly string[]) => {
		const provider = await testModelProvider(
			server,
			{ workspace: pi, by: page.as, script, name: `Modelo ${++models}` },
			context,
		);
		return { provider, model: ids.model("faux-1"), thinking: "off" } as const;
	};
	const collie = async (
		name: string,
		icon: string,
		script: readonly string[],
		sheep: readonly Sheep[],
		repos: readonly string[] = [],
	) => {
		const input = { mission: "", icon, repos: [...repos], model: await model(script) };
		const home = await asServer(
			async (ctx) =>
				(await makeWorkspace(await ctx.get(Things, {}), Captain, { workspace: pi, name, input, by }, ctx))
					.workspace,
		);
		const { thing, captain } = await asServer(async (ctx) => {
			const { list } = await ctx.get(ThingsList, { workspace: home, kind: LogbookKind.name, from: "" });
			const { rows } = await until(list, (all) => all.rows.length > 0, ctx);
			const thing = idOf(LogbookKind, rows[0]!)!;
			const held = await ctx.get(LogbookKind.contract, { workspace: home, thing });
			const book = await until(withTicks(held, "read")!.book, (each) => each.captain !== null, ctx);
			await withTicks(held, "edit")!.setLimit({ limit: 40 }, ctx);
			return { thing, captain: book.captain as SessionId };
		});
		const principal = { kind: "worker", session: captain } as const;
		const bookOf = (ctx: Root) => ctx.get(LogbookKind.contract, { workspace: captain, thing });
		const workOf = (held: Awaited<ReturnType<typeof bookOf>>) => withTicks(held, "work");
		type Work = NonNullable<ReturnType<typeof workOf>>;
		const lead = <T>(fn: (book: Work, ctx: Root) => Promise<T>) =>
			server.host.root(async (ctx) => fn(workOf(await bookOf(ctx))!, ctx), context, { principal });
		const sessions = new Map<string, SessionId>();
		if (repos.length > 0) await lead((book, ctx) => book.refresh({ force: true }, ctx));
		for (const { name: called, role, script: says = [WORK], stop, issue } of sheep) {
			const asked = {
				name: called,
				brief: "Seguí.",
				call: `video-${name}-${sessions.size}`,
				model: await model(says),
				role,
				issue,
			};
			const { session } = await lead((book, ctx) => book.start(asked, ctx));
			if (stop) await lead((book, ctx) => book.stopCrew({ session }, ctx));
			sessions.set(called, session);
		}
		/** Puts pieces in its owner's chat, as its tool `show` does. */
		const show = async (piece: Record<string, unknown> & { files?: readonly { path: string }[] }) =>
			server.host.root(
				async (ctx) => {
					const you = await ctx.get(You, { workspace: captain, thing });
					const kept: string[] = [];
					for (const { path } of piece.files ?? []) kept.push(await keep(you as never, path, ctx));
					await you.show({ piece, kept }, ctx);
				},
				context,
				{ principal },
			);
		return { name, home, captain, sessions, lead, show };
	};
	try {
		const told = new Map(words.historia.pila.map(([name, report]) => [name!, report!]));
		const all = (names: readonly string[], from: number): Sheep[] =>
			names.map((name, at) => ({
				name,
				role: ROLES[(from + at) % ROLES.length],
				...(rests ? { stop: true as const } : {}),
				...(reports && told.has(name) ? { script: [told.get(name)!, WORK] } : {}),
			}));
		const [asks, ...others] = [sesiones.principal[2]!, ...sesiones.principal.filter((_, at) => at !== 2)];
		const canela = await collie(
			collies.principal,
			"collie:gorra:4da363",
			answers,
			[
				...all(others, 0),
				{ name: asks, role: "verifier" as const, script: waits ? ["Las pruebas pasaron.", WORK] : [WORK] },
			].map(
				(each, at): Sheep => (rests ? { name: each.name, script: ["Listo."], issue: `${REPO}#${at + 1}` } : each),
			),
			rests ? [REPO] : [],
		);
		const tango = await collie(collies.segundo, "collie:lentes:3a62c4", ["Listo."], all(sesiones.segundo, 0));
		const mora = await collie(collies.tercero, "collie:boina:c4823a", ["Listo."], all(sesiones.tercero, 1));
		return {
			...page,
			canela,
			tango,
			mora,
			asks: canela.sessions.get(asks)!,
			/** To the Lobby, every collie in it. */
			lobby: async () => {
				await page.open(`/at/w/${pi}?app=${CodingApp}`);
				await browser.click("[data-captains-lobby]");
				await browser.wait('document.querySelector("[data-lobby=ready] canvas") !== null');
			},
			/** To the first collie's chat with its owner. */
			you: async () => {
				await page.open(`/at/w/${canela.home}?app=${CodingApp}`);
				await browser.wait('document.querySelector("[data-you=ready] [data-you-pane]") !== null');
			},
			close: async () => {
				await page.close(context);
				github?.close();
			},
		};
	} catch (error) {
		await page.close(context);
		throw error;
	}
}
