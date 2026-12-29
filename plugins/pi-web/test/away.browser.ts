// The first time of somebody who opens Pi from another computer: Pi at an address of its own with HTTPS, and the bridge at
// one of what carries it, that no page of Pi knew of. No name here is this machine's for the browser, as `localhost` is.
// `WEB_SHOTS`: a folder for captures, step by step.
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context, SIGN_IN_STORAGE, withTicks } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { PublicAddressKind } from "@earendil-works/pi-roam/v1/public-address";
import { OneThing } from "@earendil-works/pi-roam/v1/server";

// The browser takes every name for this machine and every certificate for good: it is told as it starts, before the
// module that starts it is loaded.
const folder = mkdtempSync(join(tmpdir(), "web-browser-"));
if (process.env.CHROMIUM_BIN !== undefined) {
	const bin = join(folder, "chromium");
	const flags = `--ignore-certificate-errors --host-resolver-rules="MAP *.example.org 127.0.0.1, MAP *.example.net 127.0.0.1"`;
	writeFileSync(bin, `#!/bin/sh\nexec "${process.env.CHROMIUM_BIN}" ${flags} "$@"\n`);
	chmodSync(bin, 0o755);
	process.env.CHROMIUM_BIN = bin;
}
process.on("exit", () => rmSync(folder, { recursive: true, force: true }));
const { BROWSER_SKIP, DESKTOP, openPage, owner } = await import("@earendil-works/pi-roam/v1/testing");
const { setWorld } = await import("../world.ts");
const { HOST, site } = await import("./site.ts");
const { ownAddress } = await import("./tls.ts");
const { as, CARRIER, carrier, installed, piOf } = await import("./world.ts");

const SHOTS = process.env.WEB_SHOTS;
const BESIDE = (process.env.WEB_BESIDE ?? "").split(":").filter((each) => each !== "");

it(
	"the first time from another computer: added, opened, played, closed and there again",
	{ skip: BROWSER_SKIP, timeout: 150_000 },
	async () => {
		const there = await site();
		setWorld({ ask: there.ask, away: { all: 1_000, each: 100 } });
		const page = await openPage(
			{ plugins: [CARRIER, ...BESIDE], leaveOut: ["radius"], as: owner, viewport: DESKTOP },
			context,
		);
		const { browser, server } = page;
		const home = await ownAddress("pi.example.org", server.port!);
		const ports = new Map<string, number>();
		const relay = await ownAddress("relay.example.net", (host) => ports.get(host));
		carrier.address = (port) => {
			const host = `pub--${ports.size + 1}.${relay.host}`;
			ports.set(host, port);
			return `https://${host}`;
		};
		const has = (selector: string) => browser.wait(`document.querySelector(${JSON.stringify(selector)}) !== null`);
		const press = async (selector: string) => {
			await has(selector);
			await browser.settled(selector);
			await browser.click(selector);
		};
		const choose = async (where: string, text: string) => {
			const item = `[...document.querySelectorAll(${JSON.stringify(where)})].find((each) => each.textContent.startsWith("${text}"))`;
			await browser.wait(`${item} !== undefined`);
			await browser.evaluate(`${item}.click()`);
		};
		/** Hears the game, from now on or since it began. */
		const plays = async (is: string) => {
			await browser.evaluate(
				"window.game = undefined; addEventListener('message', ({ data }) => { if (data?.game) window.game = data.game; })",
			);
			await browser.wait(`window.game !== undefined && ((game) => ${is})(window.game)`);
		};
		let step = 0;
		const shot = async (name: string) => {
			step += 1;
			if (SHOTS === undefined) return;
			await new Promise((resolve) => setTimeout(resolve, 400));
			mkdirSync(SHOTS, { recursive: true });
			const { data } = (await browser.call("Page.captureScreenshot", { format: "png" })) as { data: string };
			writeFileSync(join(SHOTS, `first-${step}-${name}.png`), Buffer.from(data, "base64"));
		};
		try {
			const { turn, update } = await installed(server);
			await turn(true);
			const pi = await piOf(server);
			await as(server, page.as, async (ctx) => {
				const thing = (await ctx.get(OneThing, { kind: PublicAddressKind.name })).thing.value;
				const held = await ctx.get(PublicAddressKind.contract, { workspace: pi, thing } as never);
				await withTicks(held, "edit")!.change({ add: [home.host] }, ctx);
			});
			const key = JSON.stringify(SIGN_IN_STORAGE);
			const token = await browser.evaluate<string>(`localStorage.getItem(${key})`);
			await browser.open(`${home.origin}/_pi-roam/signed-in`);
			await browser.evaluate(`localStorage.setItem(${key}, ${JSON.stringify(token)})`);
			await browser.open(`${home.origin}/at/w/${pi}?app=${CodingApp}`);

			await has('[aria-label="More to make"]');
			await browser.click('[aria-label="More to make"]');
			await choose("[role=menuitem]", "New thing");
			await choose("[role=dialog] button", "Web");
			await press("[data-web-address]");
			await browser.call("Input.insertText", { text: `${HOST}/play/` });
			await shot("add");
			await press("[data-things-make-go]");

			// What Pi asks for is seen at once, and nothing is over it.
			const start = Date.now();
			await has("[data-web-reload-pi]");
			await browser.settled("[data-web-reload-pi]");
			assert.ok(Date.now() - start < 6_000, `${Date.now() - start} ms`);
			await shot("load-again");
			assert.equal(await browser.evaluate("document.querySelector('[data-web-opening]') === null"), true);
			await browser.click("[data-web-reload-pi]");
			await browser.wait(
				"document.querySelector('[data-web-reload-pi]') === null && document.querySelector('[data-web-frame]') !== null",
			);
			await plays("game.found === null");
			assert.match(
				await browser.evaluate<string>("document.querySelector('[data-web-frame]').src"),
				/^https:\/\/pub--\d+\.relay\.example\.net:/,
			);
			await shot("opened");

			await press("[data-web-frame]");
			for (const type of ["keyDown", "keyUp"])
				await browser.call("Input.dispatchKeyEvent", {
					type,
					key: "s",
					code: "KeyS",
					...(type === "keyDown" ? { text: "s" } : {}),
				});
			await plays('game.keys === "s"');
			await new Promise((resolve) => setTimeout(resolve, 1_200));
			await shot("played");
			const address = await browser.evaluate<string>("location.href");

			await choose("a, button", "New");
			await browser.wait("document.querySelector('[data-web-frame]') === null");
			await shot("closed");
			for (let n = 0; n < 60 && carrier.open.size > 0; n += 1)
				await new Promise((resolve) => setTimeout(resolve, 50));
			assert.equal(carrier.open.size, 0, "closed, nothing is left open");

			await has("[data-coding-thing]");
			await browser.evaluate("document.querySelector('[data-coding-thing]').click()");
			await has("[data-web-frame]");
			await plays('game.found?.startsWith("saved s")');
			await shot("back");
			await browser.open(address);
			await has("[data-web-frame]");
			await plays('game.found?.startsWith("saved s")');
			assert.equal(
				await browser.evaluate("document.querySelector('[data-web-blocked]') === null"),
				true,
				"only that once",
			);

			// The plugin is updated with the panel open: the site comes back by itself, with what was saved.
			for (let n = 0; n < 3; n += 1) {
				const id = await browser.evaluate<number>("window.game.id");
				await update();
				await browser.wait(
					`window.game.id !== ${id} && document.querySelector("[data-web-opening], [data-web-failed]") === null || document.querySelector("[data-web-failed]") !== null`,
				);
				await browser.wait('window.game.found?.startsWith("saved s")');
				assert.equal(await browser.evaluate("document.querySelector('[data-web-failed]') === null"), true);
			}
		} finally {
			await page.close(context);
			home.close();
			relay.close();
			there.close();
			setWorld({});
		}
	},
);
