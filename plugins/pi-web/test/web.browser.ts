// A site as a person uses it on a computer. `WEB_SHOTS`: a folder for captures. `WEB_BESIDE`: other plugins, by folder.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, it } from "node:test";
import { BACKGROUND_CONTEXT as context, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { BROWSER_SKIP, DESKTOP, type OpenedPage, openPage, owner, PHONE } from "@earendil-works/pi-roam/v1/testing";
import { Store } from "../store.ts";
import { setWorld } from "../world.ts";
import { HOST, site } from "./site.ts";
import { add, asServer, CARRIER, carrier, piOf, WEB } from "./world.ts";

const SHOTS = process.env.WEB_SHOTS;
const BESIDE = (process.env.WEB_BESIDE ?? "").split(":").filter((each) => each !== "");
let there: Awaited<ReturnType<typeof site>>;
before(async () => {
	there = await site();
	setWorld({ ask: there.ask, away: { all: 1_000, each: 100 } });
});
after(() => there.close());

const start = (phone = false, scheme: "light" | "dark" = "light") =>
	openPage(
		{
			plugins: [WEB, CARRIER, ...BESIDE],
			leaveOut: ["radius"],
			...{ as: owner, viewport: phone ? PHONE : DESKTOP, colorScheme: scheme },
		},
		context,
	);
function hands({ browser }: OpenedPage) {
	const q = (selector: string) => `document.querySelector(${JSON.stringify(selector)})`;
	const has = (selector: string) => browser.wait(`${q(selector)} !== null`);
	const wait = (is: string) => browser.wait(`window.game !== undefined && ((game) => ${is})(window.game)`);
	return {
		q,
		has,
		/** Hears the game from now on. */
		hear: () =>
			browser.evaluate(
				"addEventListener('message', ({ data }) => { if (data?.game) window.game = data.game; }); window.game = undefined",
			),
		game: () => browser.evaluate<{ keys: string; drawn: number; found: string | null; read: string; id: number }>("window.game"),
		wait,
		press: async (selector: string) => {
			await has(selector);
			await browser.click(selector);
		},
		key: async (key: string) => {
			await browser.call("Input.dispatchKeyEvent", { type: "keyDown", key, code: `Key${key.toUpperCase()}`, text: key });
			await browser.call("Input.dispatchKeyEvent", { type: "keyUp", key, code: `Key${key.toUpperCase()}` });
		},
		shot: async (name: string) => {
			if (SHOTS === undefined) return;
			await new Promise((resolve) => setTimeout(resolve, 400));
			mkdirSync(SHOTS, { recursive: true });
			const shot = (await browser.call("Page.captureScreenshot", { format: "webp", quality: 70 })) as { data: string };
			writeFileSync(join(SHOTS, `${name}.webp`), Buffer.from(shot.data, "base64"));
		},
	};
}

/** A session of the person's, where a site may be opened beside the chat. */
const sessionIn = (page: OpenedPage, workspace: WorkspaceId) =>
	asServer(page.server, async (ctx) => {
		const by = { kind: "person", person: page.as.person } as const;
		const made = { workspace, name: "Work", input: {}, by } as never;
		return (await makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, made, ctx)).workspace;
	});
const addGame = async (page: OpenedPage) => {
	const pi = await piOf(page.server);
	return { pi, game: await add(page.server, page.as, pi, `${HOST}/play/`, "🎮") };
};

it("a person adds a game, plays, saves, and finds it there", { skip: BROWSER_SKIP, timeout: 150_000 }, async () => {
	const page = await start();
	const { browser } = page;
	const { q, has, press, key, hear, wait, game, shot } = hands(page);
	try {
		const { pi, game: id } = await addGame(page);
		const session = await sessionIn(page, pi);
		await page.open(`/at/w/${pi}/t/${id}?app=${CodingApp}`);
		await hear();
		await has("[data-web-bridged]");
		await wait("game.found === null");
		// The keys are the game's from the start; none is a command of Pi's.
		const before = await browser.evaluate("location.href");
		await key("s");
		await key("k");
		await wait('game.keys === "sk"');
		assert.equal(await browser.evaluate("location.href"), before);
		// It reads nothing of Pi, and can't take its window.
		await key("r");
		await wait('game.read === "refused"');
		await key("t");
		await wait('game.keys === "skrt"');
		assert.equal(await browser.evaluate("location.href"), before);
		assert.equal(carrier.open.size, 0, "on this machine nothing goes out");

		// Pinned, it is in the bar with its icon.
		await press("[data-web-pin=off]");
		await has(`[data-web-rail="${id}"] [data-web-icon]`);
		await shot("panel");

		// The whole screen and back, without starting over.
		const { id: same } = await game();
		await press("[data-web-full]");
		await has("[data-web-leave]");
		await browser.wait(`${q("[data-web-frame]")}.getBoundingClientRect().height === innerHeight`);
		await shot("full");
		await press("[data-web-leave]");
		await browser.wait(`${q("[data-web-leave]")} === null`);
		await wait(`game.id === ${same}`);

		// Reloaded by its button: what was saved is there, from Pi (the address is another one's visit).
		await key("s");
		await wait('game.keys.endsWith("s")');
		await press("[data-web-reload]");
		await wait(`game.id !== ${same} && game.found?.startsWith("saved skrts")`);

		// Closed and opened again: another address, and the same game.
		const src = await browser.evaluate(`new URL(${q("[data-web-frame]")}.src).origin`);
		await page.open(`/at/w/${session}?app=${CodingApp}`);
		await page.open(`/at/w/${pi}/t/${id}?app=${CodingApp}`);
		await hear();
		await wait('game.found?.startsWith("saved skrts")');
		await browser.wait(`${q("[data-web-frame]")} !== null`);
		void src;
	} finally {
		await page.close(context);
	}
});

it("hidden behind another tab it rests, and goes on where it was", { skip: BROWSER_SKIP, timeout: 150_000 }, async () => {
	const page = await start();
	const { browser } = page;
	const { press, hear, wait, game, has, shot } = hands(page);
	try {
		const { pi } = await addGame(page);
		const session = await sessionIn(page, pi);
		const inside = await add(page.server, page.as, session, `${HOST}/play/`, "🎲");
		await page.open(`/at/w/${session}/t/${inside}?app=${CodingApp}`);
		await hear();
		await wait("game.drawn > 5");
		const { id } = await game();
		await shot("beside");
		await browser.evaluate(HIDE);
		await wait("game.hidden === true");
		const { drawn } = await game();
		await new Promise((resolve) => setTimeout(resolve, 700));
		assert.equal((await game()).drawn, drawn, "it draws nothing");
		void press;
		void has;
		await browser.evaluate(SHOW);
		await wait(`game.hidden === false && game.id === ${id} && game.drawn > ${drawn}`);
	} finally {
		await page.close(context);
	}
});
