// A site as a person uses it on a computer. `WEB_SHOTS`: a folder for captures. `WEB_BESIDE`: other plugins, by folder.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, it } from "node:test";
import {
	BACKGROUND_CONTEXT as context,
	SIGN_IN_STORAGE,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { PublicAddressKind } from "@earendil-works/pi-roam/v1/public-address";
import { makeWorkspace, OneThing, Things } from "@earendil-works/pi-roam/v1/server";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	BROWSER_SKIP,
	DESKTOP,
	type OpenedPage,
	openPage,
	owner,
	PHONE,
	person,
} from "@earendil-works/pi-roam/v1/testing";
import type { SiteId } from "../contract.ts";
import { Store } from "../store.ts";
import { setWorld } from "../world.ts";
import { DENIES, GAME, HOST, site } from "./site.ts";
import { ownAddress } from "./tls.ts";
import { add, as, asServer, CARRIER, carrier, piOf, WEB } from "./world.ts";

const SHOTS = process.env.WEB_SHOTS;
const BESIDE = (process.env.WEB_BESIDE ?? "").split(":").filter((each) => each !== "");
let isDown = false;
let there: Awaited<ReturnType<typeof site>>;
before(async () => {
	there = await site({
		"/leaves": (_asked, answer) =>
			void answer
				.writeHead(200, { "content-type": "text/html" })
				.end('<script>location.href = "https://elsewhere.example.org/"</script>'),
		"/other-kind": (_asked, answer) =>
			void answer
				.writeHead(200, { ...DENIES, "content-type": "application/xhtml+xml" })
				.end('<html xmlns="http://www.w3.org/1999/xhtml"><body><p>Hello</p></body></html>'),
		"/falls": (_asked, answer) => {
			if (isDown) answer.destroy();
			else answer.writeHead(200, { ...DENIES, "content-type": "text/html" }).end(GAME);
		},
		"/open": (_asked, answer) => void answer.writeHead(200, { "content-type": "text/html" }).end("hello"),
	});
	// As Radius's: another name than Pi's.
	carrier.address = (port) => `http://bridge.localhost:${port}`;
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
				"addEventListener('message', ({ data }) => { if (data?.game && (window.only ?? data.game.id) === data.game.id) window.game = data.game; }); window.game = undefined",
			),
		game: () =>
			browser.evaluate<{ keys: string; drawn: number; found: string | null; read: string; id: number }>(
				"window.game",
			),
		wait,
		press: async (selector: string) => {
			await has(selector);
			await browser.click(selector);
		},
		key: async (key: string) => {
			await browser.call("Input.dispatchKeyEvent", {
				type: "keyDown",
				key,
				code: `Key${key.toUpperCase()}`,
				text: key,
			});
			await browser.call("Input.dispatchKeyEvent", { type: "keyUp", key, code: `Key${key.toUpperCase()}` });
		},
		shot: async (name: string) => {
			if (SHOTS === undefined) return;
			await new Promise((resolve) => setTimeout(resolve, 400));
			mkdirSync(SHOTS, { recursive: true });
			const shot = (await browser.call("Page.captureScreenshot", { format: "webp", quality: 70 })) as {
				data: string;
			};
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
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
/** What Pi has of a site for the person. */
const inPi = (page: OpenedPage, site: SiteId) =>
	asServer(page.server, async (ctx) => {
		const { text } = await (await ctx.get(Store, {})).copy({ site, person: page.as.person }, ctx);
		return text;
	});
/** Something saved from another device of the person's. */
const fromElsewhere = (page: OpenedPage, site: SiteId, text: string) =>
	asServer(page.server, async (ctx) => {
		const store = await ctx.get(Store, {});
		const own = { site, person: page.as.person };
		const { rev: base } = await store.copy(own, ctx);
		return store.keep({ ...own, text, base, by: `other ${text}`, seq: 1, at: Date.now() }, ctx);
	});
const PRESS = ":not([disabled], [data-disabled])";
/** From here on what Pi's page sends goes nowhere, until `false`: then it goes, in its order. */
const silence = ({ browser }: OpenedPage, is: boolean) =>
	browser.evaluate(`(() => {
		const { prototype } = WebSocket;
		window.sends ??= prototype.send;
		window.unsent ??= [];
		prototype.send = ${is} ? function (what) { unsent.push([this, what]); } : sends;
		if (!${is}) for (const [socket, what] of unsent.splice(0)) sends.call(socket, what);
	})()`);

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
		// One row for each site: Pi's list leaves out what is pinned, and has it again after.
		const rows = `[...document.querySelectorAll('[data-coding-thing="${id}"]')].filter((each) => each.checkVisibility())`;
		await browser.wait(`${rows}.length === 1 && ${rows}[0].closest("[data-web-pinned]") !== null`);
		await press("[data-web-pin=on]");
		await browser.wait(`${rows}.length === 1 && ${rows}[0].closest("[data-coding-places]") !== null`);
		await press("[data-web-pin=off]");
		await browser.wait(`${rows}.length === 1 && ${rows}[0].closest("[data-web-pinned]") !== null`);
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
		await page.open(`/at/w/${session}?app=${CodingApp}`);
		await page.open(`/at/w/${pi}/t/${id}?app=${CodingApp}`);
		await hear();
		await wait('game.found?.startsWith("saved skrts")');
	} finally {
		await page.close(context);
	}
});

it(
	"hidden behind another tab it rests, and goes on where it was",
	{ skip: BROWSER_SKIP, timeout: 150_000 },
	async () => {
		const page = await start();
		const { browser } = page;
		const { press, hear, wait, game, has, shot } = hands(page);
		try {
			const { pi } = await addGame(page);
			const session = await sessionIn(page, pi);
			const one = await add(page.server, page.as, session, `${HOST}/play/`, "🎲", "Dice");
			await add(page.server, page.as, session, `${HOST}/play/`, "♟", "Chess");
			await page.open(`/at/w/${session}?app=${CodingApp}`);
			const beside = async (name: string) => {
				await press('[aria-label^="Add a view"]:last-of-type');
				const item = `[...document.querySelectorAll("[role=menuitem]")].find((each) => each.textContent === "${name}")`;
				await browser.wait(`${item} !== undefined`);
				await browser.evaluate(`${item}.click()`);
			};
			await beside("Dice");
			await has("[data-web-frame]");
			await hear();
			await wait("game.drawn > 5");
			const { id } = await game();
			await shot("beside");
			// Another one in the same pane: from here on, only the first is heard.
			await browser.evaluate(`window.only = ${id}`);
			await beside("Chess");
			await wait("game.hidden === true");
			const { drawn } = await game();
			await new Promise((resolve) => setTimeout(resolve, 700));
			assert.equal((await game()).drawn, drawn, "it draws nothing");
			await press(`[data-pane-tab="thing:${one}"]`);
			await wait(`game.hidden === false && game.id === ${id} && game.drawn > ${drawn}`);
		} finally {
			await page.close(context);
		}
	},
);

it(
	"a person adds a site from + New, and is told why one can't be",
	{ skip: BROWSER_SKIP, timeout: 90_000 },
	async () => {
		const page = await start();
		const { browser } = page;
		const { has, press, hear, wait, shot } = hands(page);
		try {
			const pi = await piOf(page.server);
			await page.open(`/at/w/${pi}?app=${CodingApp}`);
			const choose = async (where: string, text: string) => {
				const item = `[...document.querySelectorAll(${JSON.stringify(where)})].find((each) => each.textContent.startsWith("${text}"))`;
				await browser.wait(`${item} !== undefined`);
				await browser.evaluate(`${item}.click()`);
			};
			await press('[aria-label="More to make"]');
			await choose("[role=menuitem]", "New thing");
			await choose("[role=dialog] button", "Web");
			const write = async (text: string) => {
				await press("[data-web-address]");
				await browser.evaluate("document.querySelector('[data-web-address]').select()");
				await browser.call("Input.insertText", { text });
				await press("[data-things-make-go]");
			};
			await write(`${HOST}/away`);
			await browser.wait('document.querySelector("[role=dialog]").innerText.includes("other.example.org")');
			await shot("form");
			await write(`${HOST}/play/`);
			await has("[data-web-frame]");
			await hear();
			await wait("game.found === null");
		} finally {
			await page.close(context);
		}
	},
);

it(
	"another device saved something newer: the person says which one stays",
	{ skip: BROWSER_SKIP, timeout: 150_000 },
	async () => {
		const page = await start(false, "dark");
		const { q, has, press, key, hear, wait, shot } = hands(page);
		try {
			const { pi, game: id } = await addGame(page);
			const other = (text: string) => fromElsewhere(page, id, text);
			const kept = () => inPi(page, id);
			await page.open(`/at/w/${pi}/t/${id}?app=${CodingApp}`);
			await hear();
			await wait("game.found === null");
			await other('{"game":"from the other one"}');
			await key("s");
			await has("[data-web-newer]");
			await shot("newer");
			assert.equal(await kept(), '{"game":"from the other one"}');
			await press("[data-web-use-newer]:not([disabled], [data-disabled])");
			await wait('game.found === "from the other one"');
			await page.browser.wait(`${q("[data-web-newer]")} === null`);
			await other('{"game":"and later"}');
			await key("s");
			await press("[data-web-keep-this]:not([disabled], [data-disabled])");
			await page.browser.wait(`${q("[data-web-newer]")} === null`);
			// The question is gone as soon as it is answered; Pi has it a moment later.
			for (let n = 0; n < 60 && !(await kept()).includes("saved s"); n += 1) await pause(50);
			assert.match(await kept(), /saved s/);
		} finally {
			await page.close(context);
		}
	},
);

it(
	"from an address of its own it goes by the bridge's, and says so when there is none",
	{ skip: BROWSER_SKIP, timeout: 150_000 },
	async () => {
		const page = await start();
		const own = await ownAddress("pi.localhost", page.server.port!);
		const { has, hear, wait, press } = hands(page);
		try {
			const { pi, game: id } = await addGame(page);
			carrier.ready = false;
			// Not this machine's own name: as a page of an address of its own.
			await as(page.server, page.as, async (ctx) => {
				const thing = (await ctx.get(OneThing, { kind: PublicAddressKind.name })).thing.value;
				const held = await ctx.get(PublicAddressKind.contract, { workspace: pi, thing } as never);
				await withTicks(held, "edit")!.change({ add: [own.host] }, ctx);
			});
			await page.browser.call("Security.setIgnoreCertificateErrors", { ignore: true });
			await page.open("/_pi-roam/signed-in");
			const key = SIGN_IN_STORAGE;
			const token = await page.browser.evaluate<string>(`localStorage.getItem(${JSON.stringify(key)})`);
			await page.browser.open(`${own.origin}/_pi-roam/signed-in`);
			await page.browser.evaluate(`localStorage.setItem(${JSON.stringify(key)}, ${JSON.stringify(token)})`);
			await page.browser.open(`${own.origin}/at/w/${pi}/t/${id}?app=${CodingApp}`);
			await has("[data-web-failed]");
			carrier.ready = true;
			await hear();
			await press("[data-web-failed] button");
			await wait("game.found === null");
			assert.equal(carrier.open.size, 1);
		} finally {
			carrier.ready = true;
			await page.close(context);
			own.close();
		}
	},
);

it("on a phone it says where it opens, and Pi goes on", { skip: BROWSER_SKIP, timeout: 90_000 }, async () => {
	const page = await start(true);
	const { has } = hands(page);
	try {
		const { pi, game: id } = await addGame(page);
		await page.open(`/at/w/${pi}/t/${id}?app=${CodingApp}`);
		await has("[data-web-outside]");
		assert.equal(await page.browser.evaluate("document.querySelector('iframe') === null"), true);
		assert.equal(await page.browser.evaluate("document.documentElement.scrollWidth <= innerWidth"), true);
	} finally {
		await page.close(context);
	}
});

it(
	"Pi's page frames what was added, once it loads again, and nothing else",
	{ skip: BROWSER_SKIP, timeout: 90_000 },
	async () => {
		const page = await start();
		const { browser } = page;
		const { has, press } = hands(page);
		try {
			const pi = await piOf(page.server);
			await page.open(`/at/w/${pi}?app=${CodingApp}`);
			await has("[data-coding-places]");
			const id = await add(page.server, page.as, pi, `${HOST}/open`);
			await has(`[data-coding-thing="${id}"]`);
			await browser.evaluate(`document.querySelector('[data-coding-thing="${id}"]').click()`);
			await has("[data-web-blocked]");
			await press("[data-web-reload-pi]");
			await has("[data-web-view=direct] [data-web-frame]");
			const refused = (address: string) =>
				browser.evaluate<boolean>(`new Promise((resolve) => {
				document.addEventListener("securitypolicyviolation", () => resolve(true), { once: true });
				const frame = document.createElement("iframe");
				frame.src = ${JSON.stringify(address)};
				document.body.append(frame);
				setTimeout(() => { frame.remove(); resolve(false); }, 700);
			})`);
			assert.equal(await refused("https://other.example.org/"), true);
			assert.equal(await refused(`https://${HOST}/open`), false);
		} finally {
			await page.close(context);
		}
	},
);

it(
	"the same site in two tabs of one browser: closing one leaves the other whole",
	{ skip: BROWSER_SKIP, timeout: 120_000 },
	async () => {
		const page = await start();
		const { browser } = page;
		const { has, press, key, hear, wait } = hands(page);
		try {
			const { pi, game: id } = await addGame(page);
			const address = `/at/w/${pi}/t/${id}?app=${CodingApp}`;
			await page.open(address);
			await hear();
			await wait("game.found === null");
			await browser.call("Runtime.evaluate", {
				expression: `window.other = open(${JSON.stringify(address)}, "other", "width=900,height=700"); other !== null`,
				userGesture: true,
			});
			const theirs = `other.document.querySelector("[data-web-frame]")`;
			await browser.wait(`other !== null && ${theirs} !== null`);
			await browser.evaluate(
				"other.addEventListener('message', ({ data }) => { if (data?.game) window.theirs = data.game; })",
			);
			await browser.wait("window.theirs !== undefined");
			assert.notEqual(
				await browser.evaluate(`new URL(${theirs}.src).origin`),
				await browser.evaluate(`new URL(document.querySelector("[data-web-frame]").src).origin`),
			);
			await browser.evaluate("other.close()");
			// Past the time a browser that went away has to come back.
			await new Promise((resolve) => setTimeout(resolve, 2_000));
			await press("[data-web-frame]");
			await key("s");
			await wait('game.keys === "s"');
			const own = { site: id, person: page.as.person };
			const kept = () =>
				asServer(page.server, async (ctx) => (await (await ctx.get(Store, {})).copy(own, ctx)).text);
			for (let n = 0; n < 60 && (await kept()) === ""; n += 1)
				await new Promise((resolve) => setTimeout(resolve, 100));
			assert.match(await kept(), /saved s/);
			assert.equal(await browser.evaluate("document.querySelector('[data-web-lost]') === null"), true);
			await press("[data-web-reload]");
			await wait('game.found?.startsWith("saved s")');
			await has("[data-web-frame]");
		} finally {
			await page.close(context);
		}
	},
);

it(
	"a silent way to Pi is told, and nothing older is opened: by the button, by F5, nor by coming back",
	{ skip: BROWSER_SKIP, timeout: 150_000 },
	async () => {
		const page = await start();
		const { browser } = page;
		const { q, has, press, key, hear, wait, game, shot } = hands(page);
		try {
			const { pi, game: id } = await addGame(page);
			const address = `/at/w/${pi}/t/${id}?app=${CodingApp}`;
			await page.open(address);
			await hear();
			await wait("game.found === null");
			await silence(page, true);
			await key("a");
			await key("s");
			await has("[data-web-late]");
			await shot("late");
			const { id: same } = await game();
			await press("[data-web-reload]");
			await pause(6_000);
			await wait(`game.id === ${same}`);
			await silence(page, false);
			await wait(`game.id !== ${same} && game.found?.startsWith("saved as")`);
			await browser.wait(`${q("[data-web-late]")} === null`);
			// F5, and then the panel left and opened again, with what Pi never heard of.
			for (const letter of ["b", "c"]) {
				await silence(page, true);
				await key(letter);
				await key("s");
				await wait(`game.keys === "${letter}s"`);
				await pause(800);
				if (letter === "c") await page.open("/_pi-roam/signed-in");
				await page.open(address);
				await hear();
				await wait(`game.found?.startsWith("saved ${letter}s")`);
			}
		} finally {
			await page.close(context);
		}
	},
);

it(
	"F5 and the reload button with the question asked ask it again",
	{ skip: BROWSER_SKIP, timeout: 120_000 },
	async () => {
		const page = await start();
		const { has, press, key, hear, wait, game } = hands(page);
		try {
			const { pi, game: id } = await addGame(page);
			const address = `/at/w/${pi}/t/${id}?app=${CodingApp}`;
			await page.open(address);
			await hear();
			await wait("game.found === null");
			await fromElsewhere(page, id, '{"game":"theirs"}');
			await key("s");
			await has("[data-web-newer]");
			const { id: same } = await game();
			await press("[data-web-reload]");
			await pause(1_500);
			await has("[data-web-newer]");
			await wait(`game.id === ${same}`);
			await page.open(address);
			await has("[data-web-newer]");
			assert.equal(await page.browser.evaluate("document.querySelector('[data-web-frame]') === null"), true);
			await hear();
			await press(`[data-web-keep-this]${PRESS}`);
			await wait('game.found?.startsWith("saved s")');
		} finally {
			await page.close(context);
		}
	},
);

it(
	"what doesn't fit in Pi is told, and is there after the button and after F5",
	{ skip: BROWSER_SKIP, timeout: 150_000 },
	async () => {
		const page = await start();
		const { has, press, key, hear, wait, game, shot } = hands(page);
		try {
			const { pi, game: id } = await addGame(page);
			const address = `/at/w/${pi}/t/${id}?app=${CodingApp}`;
			await page.open(address);
			await hear();
			await wait("game.found === null");
			await key("s");
			await pause(1_500);
			await key("x");
			await has("[data-web-big]");
			await shot("big");
			const { id: same } = await game();
			await press("[data-web-reload]");
			await wait(`game.id !== ${same} && game.found?.startsWith("saved sx")`);
			await page.open(address);
			await hear();
			await wait('game.found?.startsWith("saved sx")');
			await has("[data-web-big]");
		} finally {
			await page.close(context);
		}
	},
);

it(
	"a page that doesn't answer isn't opened again unless the person says so",
	{ skip: BROWSER_SKIP, timeout: 90_000 },
	async () => {
		const page = await start();
		const { q, press, key, hear, wait, game } = hands(page);
		try {
			const { pi, game: id } = await addGame(page);
			await page.open(`/at/w/${pi}/t/${id}?app=${CodingApp}`);
			await hear();
			await wait("game.found === null");
			await key("s");
			await pause(1_500);
			const { id: same } = await game();
			await key("h");
			await press("[data-web-reload]");
			await press(`[data-web-wait]${PRESS}`);
			await page.browser.wait(`${q("[data-web-silent]")} === null`);
			await wait(`game.id === ${same} && game.keys === "sh"`);
			await press("[data-web-reload]");
			await press(`[data-web-open-anyway]${PRESS}`);
			await wait(`game.id !== ${same} && game.found?.startsWith("saved s")`);
		} finally {
			await page.close(context);
		}
	},
);

it(
	"what waits in the browser is of one person and one site, and waiting for Pi has a way out",
	{ skip: BROWSER_SKIP, timeout: 150_000 },
	async () => {
		const page = await start();
		const { browser, server } = page;
		const { has, press, key, hear, wait, game } = hands(page);
		try {
			const { pi, game: id } = await addGame(page);
			const second = await add(server, page.as, pi, `${HOST}/play/`, "", "Second");
			const beto = await person(server, { name: "Beto", in: [pi], role: "viewer" }, context);
			const address = (site: SiteId) => `/at/w/${pi}/t/${site}?app=${CodingApp}`;
			await page.open(address(id));
			await hear();
			await wait("game.found === null");
			await silence(page, true);
			await key("s");
			await has("[data-web-late]");
			// Asked to open it again, it can be left as it is.
			const { id: same } = await game();
			await press("[data-web-reload]");
			await press(`[data-web-stay]${PRESS}`);
			await silence(page, false);
			await pause(2_000);
			await wait(`game.id === ${same}`);
			await silence(page, true);
			await press("[data-web-frame]");
			await key("a");
			await key("s");
			await wait('game.keys === "sas"');
			await pause(1_000);
			// Another site of the same person's.
			await page.open(address(second));
			await hear();
			await wait("game.found === null");
			// The same one, of another person in this browser.
			const storage = JSON.stringify(SIGN_IN_STORAGE);
			const hers = await browser.evaluate<string>(`localStorage.getItem(${storage})`);
			const his = await asServer(server, async (ctx) =>
				(await ctx.get(SignIns, {})).issue(
					{
						...{ person: beto.person, name: beto.name },
						provider: "test",
						subject: beto.person,
						label: "t",
						kind: "browser",
					},
					ctx,
				),
			);
			await browser.evaluate(`localStorage.setItem(${storage}, ${JSON.stringify(his.token)})`);
			await page.open(address(id));
			await hear();
			await wait("game.found === null");
			assert.equal(await browser.evaluate("document.querySelector('[data-web-newer]') === null"), true);
			// Hers is there as she comes back.
			await browser.evaluate(`localStorage.setItem(${storage}, ${JSON.stringify(hers)})`);
			await page.open(address(id));
			await hear();
			await wait('game.found?.startsWith("saved sas")');
		} finally {
			await page.close(context);
		}
	},
);

it(
	"over a slow way, a long one gets there once however many times it is opened again",
	{ skip: BROWSER_SKIP, timeout: 150_000 },
	async () => {
		const page = await start();
		const { browser } = page;
		const { has, press, key, hear, wait } = hands(page);
		try {
			// 800 kbit/s up, from the first moment of each page.
			await browser.call("Page.addScriptToEvaluateOnNewDocument", {
				source: `(() => {
				const { prototype } = WebSocket;
				const { send } = prototype;
				let line = Promise.resolve();
				window.went = 0;
				prototype.send = function (what) {
					const size = what.length ?? what.byteLength ?? what.size;
					line = line.then(() => new Promise((go) => setTimeout(go, size / 100)));
					line.then(() => { went += size; send.call(this, what); });
				};
			})()`,
			});
			const { pi, game: id } = await addGame(page);
			const address = `/at/w/${pi}/t/${id}?app=${CodingApp}`;
			await page.open(address);
			await hear();
			await wait("game.found === null");
			await key("m");
			await pause(1_500);
			await page.open(address);
			await has("[data-web-opening]");
			for (let n = 0; n < 4; n += 1) {
				await press("[data-web-reload]");
				await pause(500);
			}
			await hear();
			await wait('game.found?.startsWith("saved m")');
			assert.ok((await inPi(page, id)).length > 400_000);
			const went = await browser.evaluate<number>("went");
			assert.ok(went < 800_000, `${went} bytes for one of 400 KB`);
		} finally {
			await page.close(context);
		}
	},
);

it("a page that never got its copy is told why, and Pi's stays", { skip: BROWSER_SKIP, timeout: 90_000 }, async () => {
	const page = await start();
	const { has, key, hear, wait, shot } = hands(page);
	try {
		const { pi, game: id } = await addGame(page);
		// It makes the script come empty, as when its answer is lost.
		await fromElsewhere(page, id, "level 50, broken");
		await page.open(`/at/w/${pi}/t/${id}?app=${CodingApp}`);
		await hear();
		await wait("game.found === null");
		await has("[data-web-lost]");
		await shot("lost");
		await key("s");
		await pause(1_500);
		assert.equal(await inPi(page, id), "level 50, broken");
	} finally {
		await page.close(context);
	}
});

it(
	"a site whose rules name each script is copied too; one that can't be says so before playing",
	{ skip: BROWSER_SKIP, timeout: 120_000 },
	async () => {
		const page = await start();
		const { has, press, key, hear, wait, shot } = hands(page);
		try {
			const pi = await piOf(page.server);
			const named = await add(page.server, page.as, pi, `${HOST}/named/`, "", "Named");
			const mute = await add(page.server, page.as, pi, `${HOST}/other-kind`, "", "Mute");
			await page.open(`/at/w/${pi}/t/${named}?app=${CodingApp}`);
			await hear();
			await wait("game.found === null");
			await key("s");
			await wait('game.keys === "s"');
			await press("[data-web-reload]");
			await wait('game.found?.startsWith("saved s")');
			assert.equal(await page.browser.evaluate("document.querySelector('[data-web-unkept]') === null"), true);
			assert.equal(await page.browser.evaluate("document.querySelector('[data-web-frame]').title"), "Named");
			await page.open(`/at/w/${pi}/t/${mute}?app=${CodingApp}`);
			await has("[data-web-unkept]");
			await shot("unkept");
		} finally {
			await page.close(context);
		}
	},
);

it(
	"a site that is down says so in Pi's words, and can be tried again",
	{ skip: BROWSER_SKIP, timeout: 90_000 },
	async () => {
		const page = await start(false, "dark");
		const { has, press, hear, wait, shot } = hands(page);
		try {
			const pi = await piOf(page.server);
			const id = await add(page.server, page.as, pi, `${HOST}/falls`);
			isDown = true;
			await page.open(`/at/w/${pi}/t/${id}?app=${CodingApp}`);
			await has("[data-web-failed] button");
			assert.equal(await page.browser.evaluate("document.querySelector('[data-web-frame]') === null"), true);
			await shot("down");
			isDown = false;
			await hear();
			await press("[data-web-failed] button");
			await wait("game.found === null");
			await page.browser.wait("document.querySelector('[data-web-opening]') === null");
		} finally {
			isDown = false;
			await page.close(context);
		}
	},
);

it(
	"opened again twice in a row, a slow site is seen, and never said not to answer",
	{ skip: BROWSER_SKIP, timeout: 120_000 },
	async () => {
		const page = await start();
		const { browser } = page;
		const { has, hear, wait, game } = hands(page);
		try {
			const pi = await piOf(page.server);
			const id = await add(page.server, page.as, pi, `${HOST}/play/?wait=500`, "", "Slow");
			await page.open(`/at/w/${pi}/t/${id}?app=${CodingApp}`);
			await hear();
			await wait("game.found === null");
			// All that is ever put over the site, from here on.
			await browser.evaluate(`window.over = new Set(); new MutationObserver(() => {
			for (const what of ["failed", "opening"]) if (document.querySelector("[data-web-" + what + "]")) over.add(what);
		}).observe(document.body, { subtree: true, childList: true, attributes: true }); true`);
			for (const gap of [60, 250, 450, 700]) {
				const { id: same } = await game();
				for (let n = 0; n < 2; n += 1) {
					await browser.evaluate("document.querySelector('[data-web-reload]').click()");
					await pause(gap);
				}
				await wait(`game.id !== ${same}`);
				await browser.wait("document.querySelector('[data-web-opening]') === null");
				await pause(800);
			}
			assert.equal(await browser.evaluate("over.has('failed')"), false);
			await has("[data-web-frame]");
		} finally {
			await page.close(context);
		}
	},
);

it(
	"without a whole screen to give, it covers Pi's window, and Escape leaves",
	{ skip: BROWSER_SKIP, timeout: 90_000 },
	async () => {
		const page = await start();
		const { browser } = page;
		const { q, has, press, key, hear, wait, shot } = hands(page);
		try {
			const { pi, game: id } = await addGame(page);
			await page.open(`/at/w/${pi}/t/${id}?app=${CodingApp}`);
			await browser.evaluate('Object.defineProperty(document, "fullscreenEnabled", { value: false }); true');
			await hear();
			await wait("game.found === null");
			await browser.settled("[data-web-full]");
			await press("[data-web-full]");
			await has("[data-web-leave]");
			await browser.wait(`document.activeElement === ${q("[data-web-frame]")}`);
			assert.equal(await browser.evaluate(`${q("[data-coding-places]")}.closest("[inert]") !== null`), true);
			// What is asked is read whole, under the button that leaves.
			await fromElsewhere(page, id, '{"game":"other"}');
			await key("s");
			await has("[data-web-newer]");
			await shot("full-newer");
			const box = (selector: string) =>
				browser.evaluate<{ top: number; bottom: number }>(`${q(selector)}.getBoundingClientRect().toJSON()`);
			assert.ok((await box("[data-web-leave]")).bottom <= (await box("[data-web-use-newer]")).top);
			// From the site, that has the keys; and from the button.
			await browser.escape();
			await browser.wait(`${q("[data-web-leave]")} === null`);
			assert.equal(await browser.evaluate(`document.querySelector("[inert] [data-coding-places]") === null`), true);
			// For a moment what the screen has there is still the site, and it takes the press: a hand is never that fast.
			await pause(200);
			await browser.settled("[data-web-full]");
			await press("[data-web-full]");
			await has("[data-web-leave]");
			await browser.evaluate(`${q("[data-web-leave]")}.focus()`);
			await browser.escape();
			await browser.wait(`${q("[data-web-leave]")} === null`);
		} finally {
			await page.close(context);
		}
	},
);

it(
	"a page in a frame of Pi's can't go on to an address nobody added",
	{ skip: BROWSER_SKIP, timeout: 60_000 },
	async () => {
		const page = await start();
		try {
			await page.open("/");
			const gone = await page.browser.evaluate<string>(`new Promise((resolve) => {
			document.addEventListener("securitypolicyviolation", ({ effectiveDirective, blockedURI }) =>
				resolve(effectiveDirective + " " + blockedURI), { once: true });
			const frame = document.createElement("iframe");
			frame.src = "http://there.localhost:${there.port}/leaves";
			document.body.append(frame);
			setTimeout(resolve, 5000, "nothing stopped it");
		})`);
			assert.match(gone, /^frame-src https:\/\/elsewhere\.example\.org/);
		} finally {
			await page.close(context);
		}
	},
);
