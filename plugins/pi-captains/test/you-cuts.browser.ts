// What the owner's chat never does: say that something wasn't sent when it may have been, send it twice, lose it, or let
// what the collie said elsewhere go unnoticed. In a real browser, whose link to the server is cut as a test says.
import assert from "node:assert/strict";
import { it } from "node:test";
import { until } from "@earendil-works/pi-roam/v1";
import { BROWSER_SKIP, type Browser, callAnswer, PHONE, within } from "@earendil-works/pi-roam/v1/testing";
import { inFront, pause, type YouPage, youPage } from "./you-page.ts";

/** `link.deaf()`: the page hears no answer; `cut()`: no link, over a reload too; `back()`. */
const LINK = `(() => {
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
const link = async (browser: Browser, how: "deaf" | "cut" | "back") => {
	// Whether they may write here is known a moment after the pieces are.
	if (how !== "back") await browser.wait(`document.querySelector("[data-you-text]") !== null`);
	await browser.evaluate(`link.${how}()`);
};
const NOTE = { id: "note", kind: "text", title: "The new agenda", text: "It opens by day." };
const PAY = { id: "pay", kind: "decision", title: "Publish it?", actions: ["Publish", "Not yet"] };

/** What the server has, the oldest first, once there are `count`. */
const said = async (page: YouPage, count: number) => {
	const all = await page.lead((you, ctx) =>
		until(you.talk, (now) => now.length >= count, within("what they said", ctx)),
	);
	return all.map(({ text }) => text).toReversed();
};
const type = async (browser: Browser, text: string) => {
	await browser.type("[data-you-text]", text);
	await browser.click("[data-you-send]");
};
const outbox = (browser: Browser, waits: boolean) =>
	browser.wait(`(document.querySelector("[data-you-outbox]") !== null) === ${waits}`);
const start = async (script: string[] = ["ok"], mission = "") => {
	const page = await youPage({ viewport: PHONE, script, made: { mission } });
	await page.browser.call("Page.addScriptToEvaluateOnNewDocument", { source: LINK });
	return page;
};

it("a cut as it is sent: it says it is on its way, and it goes once", { skip: BROWSER_SKIP }, async () => {
	const page = await start();
	const { browser } = page;
	try {
		await page.show(NOTE);
		await page.visit();
		await inFront(browser, "note");
		// The server takes it, and its answer is lost.
		await link(browser, "deaf");
		await type(browser, "Bigger letters");
		assert.deepEqual(await said(page, 1), ["Bigger letters"]);
		await link(browser, "cut");
		await browser.wait(`document.querySelector("[data-you-pane]").innerText.includes("Sending")`);
		await outbox(browser, true);
		// The link goes before the server has it.
		await type(browser, "And darker");
		await pause(2_500);
		assert.equal(await browser.evaluate(`document.querySelector("[data-you-notice]")?.innerText ?? ""`), "");
		assert.equal(await browser.evaluate(`document.querySelector("[data-you-text]").value`), "");
		await link(browser, "back");
		await outbox(browser, false);
		await pause(1_000);
		assert.deepEqual(await said(page, 2), ["Bigger letters", "And darker"]);
	} finally {
		await page.close();
	}
});

it("with no connection, a reload loses neither what was written nor an answer", { skip: BROWSER_SKIP }, async () => {
	const page = await start();
	const { browser } = page;
	try {
		await page.show(PAY);
		await page.visit();
		await inFront(browser, "pay");
		await link(browser, "cut");
		await type(browser, "Is it safe?");
		await browser.click('[data-you-choice="Publish"]');
		await outbox(browser, true);
		// Left before the time to take the answer back was over: it stands.
		await browser.reload();
		await pause(1_000);
		assert.deepEqual(await said(page, 0), []);
		await link(browser, "back");
		assert.deepEqual(await said(page, 2), ["Is it safe?", "Publish"]);
		await browser.wait(`document.querySelector("[data-you=ready]") !== null`);
		await outbox(browser, false);
		assert.deepEqual(await said(page, 2), ["Is it safe?", "Publish"]);
	} finally {
		await page.close();
	}
});

it("what the collie said only in Flock stays unread, and is told of here", { skip: BROWSER_SKIP }, async () => {
	const show = callAnswer("show", { id: "re", kind: "text", text: "All is well now.", about: "chat" });
	// The last one is cut off: that run fails.
	const page = await start(
		["The backup failed.", show, "Told them so.", show, "Told them.", "\u0001call bash {"],
		"Look after the shop.",
	);
	const { browser } = page;
	const dot = (there: boolean) =>
		browser.wait(`(document.querySelector("[data-you-flock-unread]") !== null) === ${there}`);
	const calm = (words: string) =>
		browser.wait(`document.querySelector("[data-you-pane]").innerText.includes(${JSON.stringify(words)})`);
	try {
		await page.visit();
		await dot(true);
		await calm("There is something unread in Flock");
		// Being here doesn't mark it as read, nor does coming again.
		await pause(2_000);
		await page.visit();
		await dot(true);
		// Nor does a later run that shows something here: what it said before is still there alone.
		await type(browser, "All well?");
		await page.lead((you, ctx) => until(you.talk, ([last]) => last?.how === "also", within("its words", ctx)));
		await pause(3_000);
		await page.visit();
		await dot(true);
		await calm("There is something unread in Flock");
		await browser.click('[data-you-choice="flock"]');
		await browser.wait(`document.body.innerText.includes("The backup failed.")`);
		await pause(1_000);
		await browser.click("[data-captain-you]");
		await browser.wait(`document.querySelector("[data-you=ready]") !== null`);
		await dot(false);
		await calm("Nothing waits for you");
		// A run that shows its answer here leaves nothing unread there.
		await type(browser, "How is it?");
		await page.lead((you, ctx) =>
			until(you.talk, (now) => now.filter(({ reply }) => reply !== null).length === 2, within("the answer", ctx)),
		);
		await pause(4_000);
		await dot(false);
		// One that fails says so, and not that they are about to be read.
		await page.show(NOTE);
		await browser.click("[data-you-mark=note]");
		await inFront(browser, "note");
		await type(browser, "Sure?");
		await calm("It could not answer you");
	} finally {
		await page.close();
	}
});

it("keeps what went wrong until it is seen, however much comes after, and fits", { skip: BROWSER_SKIP }, async () => {
	const page = await start();
	const { browser } = page;
	try {
		await page.show({ id: "first", kind: "trouble", title: "The backup failed" });
		for (let n = 0; n < 60; n++) await page.show({ id: `t${n}`, kind: "trouble", title: `Notice ${n} was not sent` });
		for (let n = 0; n < 60; n++) await page.show({ id: `n${n}`, kind: "text", text: `News ${n}` });
		await page.visit();
		await browser.wait(`/of 61/.test(document.querySelector("[data-you-pane]").innerText)`);
		const wide = await browser.evaluate<number>(
			`Math.max(...[...document.querySelectorAll("[data-you-pane], [data-you-pane] *")].map((part) => part.getBoundingClientRect().right)) - innerWidth`,
		);
		assert.ok(wide <= 0, `${wide} px out of the window`);
		assert.ok((await browser.box("[data-you-mark]")).width >= 8);
	} finally {
		await page.close();
	}
});

it(
	"shows what it said besides on its piece, whole in the detail, and in what was said",
	{ skip: BROWSER_SKIP },
	async () => {
		const job = { id: "agenda", kind: "job", title: "New agenda", stage: "doing" };
		const words = "The price list is **old**. Ask the shop for the new one before it goes out to everybody.";
		const page = await start([callAnswer("show", job), words], "Look after the shop.");
		const { browser } = page;
		try {
			await page.visit();
			await inFront(browser, "agenda");
			await browser.wait(
				`document.querySelector("[data-you-also]")?.innerText.startsWith("It also said: The price list is old.")`,
			);
			// It goes on: nothing here says that it went wrong, and the field is what is seen.
			assert.equal(await browser.evaluate(`document.querySelector("[data-you-slide=agenda] [data-sheep]")`), null);
			await page.shot("also");
			await browser.click("[data-you-also]");
			await browser.wait(
				`document.querySelector("[data-you-besides]")?.innerText.includes("goes out to everybody")`,
			);
			await browser.escape();
			await browser.wait(`document.querySelector("[data-you-besides]") === null`);
			await browser.click("[data-you-talk]");
			await browser.wait(
				`document.querySelector("[data-you-also-said]")?.innerText.includes("The price list is old")`,
			);
		} finally {
			await page.close();
		}
	},
);

it("tells of what was refused while the chat was closed, with its words", { skip: BROWSER_SKIP }, async () => {
	const page = await start();
	const { browser } = page;
	const words = "Bigger letters, and the shop's name on top";
	try {
		await page.show(NOTE);
		await page.visit();
		await inFront(browser, "note");
		await link(browser, "cut");
		await type(browser, words);
		await outbox(browser, true);
		await browser.click("[data-you-flock]");
		await browser.wait(`document.querySelector("[data-you]") === null`);
		// What it was about is gone by the time it gets there.
		await page.lead((you, ctx) => you.drop({ id: "note" }, ctx));
		await link(browser, "back");
		await pause(5_000);
		await browser.click("[data-captain-you]");
		const refused = `document.querySelector("[data-you-refused]")?.innerText.includes(${JSON.stringify(words)})`;
		await browser.wait(refused);
		await page.shot("refused");
		await browser.reload();
		await browser.wait(refused);
		await browser.click("[data-you-rewrite]");
		await browser.wait(`document.querySelector("[data-you-refused]") === null`);
		assert.equal(await browser.evaluate(`document.querySelector("[data-you-text]").value`), words);
		await browser.click("[data-you-send]");
		assert.deepEqual(await said(page, 1), [words]);
	} finally {
		await page.close();
	}
});
