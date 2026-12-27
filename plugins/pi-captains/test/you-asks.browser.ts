// What waits in the owner's chat and in Pi's Inbox, on the page: answered in the Inbox it is answered here, live; and a
// question the collie asked by itself, with Pi's own tool, is a piece as any other.
import assert from "node:assert/strict";
import { join } from "node:path";
import { it } from "node:test";
import {
	BACKGROUND_CONTEXT as context,
	Request,
	RequestInbox,
	SessionRequestWrites,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { BROWSER_SKIP, callAnswer, PHONE, SHOTS } from "@earendil-works/pi-roam/v1/testing";
import { inFront, pause, youPage } from "./you-page.ts";

const PAY = { id: "pay", kind: "decision", title: "Publish it?", actions: ["Publish", "Not yet"] };

const ask = (input: object) =>
	callAnswer("codemode", { code: `return await tools.pi__things__workspace__ask(${JSON.stringify(input)});` });

it(
	"shows what was answered in the Inbox; and what it asked by itself, to be answered here",
	{ skip: BROWSER_SKIP },
	async () => {
		const CURRENCY = { question: "Pesos or dollars?", choices: ["Pesos", "Dollars"], why: "For the shop." };
		const script = [ask(CURRENCY), "I asked.", ask({ question: "What is the shop called?" }), "And that."];
		script.push(
			ask({ question: "Shall I go on?", choices: ["Yes", "No"] }),
			"And more.",
			ask(CURRENCY),
			"Again.",
			"Fine.",
		);
		const page = await youPage({ viewport: PHONE, script });
		const { browser, server } = page;
		const pane = (words: string) =>
			browser.wait(`document.querySelector("[data-you-pane]").innerText.includes(${JSON.stringify(words)})`);
		const asOwner = <T>(work: Parameters<typeof server.host.root<T>>[0]) =>
			server.host.root(work, context, { principal: page.as });
		/** The one that waits in Pi's Inbox, once it is `question`. */
		const waits = async (question: string) => {
			for (let tries = 0; ; tries++) {
				const rows = await asOwner(
					async (ctx) => (await (await ctx.get(RequestInbox, {})).actionablePage({ limit: 10 }, ctx)).rows,
				);
				if (rows.length === 1 && rows[0]!.description === question) return rows[0]!.request;
				if (tries > 150) throw new Error(`${JSON.stringify(rows.map(({ description }) => description))} wait`);
				await pause(100);
			}
		};
		const outcomeOf = async (request: Awaited<ReturnType<typeof waits>>) => {
			for (let tries = 0; ; tries++) {
				const { outcome, answers } = await asOwner(async (ctx) =>
					(await ctx.get(Request, { request })).read!({}, ctx),
				);
				if (outcome !== null) return [outcome.kind, (answers?.[0]?.answer as { text?: string } | null)?.text];
				if (tries > 150)
					throw new Error(`it waits still: ${await browser.text("[data-you]")} ${browser.errors.join()}`);
				await pause(100);
			}
		};
		const never = async (words: string) => {
			const text = await browser.text("[data-you]");
			if (text.includes(words)) throw new Error(`it says "${words}": ${text}`);
		};
		try {
			await page.show(PAY);
			await page.visit();
			await inFront(browser, "pay");
			// What it showed is in the Inbox too, and is no question of its own: nothing here says so.
			const pay = await waits("Publish it?");
			await browser.click("[data-you-home]");
			await pane("One is left to answer");
			assert.equal(await browser.evaluate(`document.querySelectorAll("[data-you-mark^='ask:']").length`), 0);
			await asOwner(async (ctx) =>
				withTicks(await ctx.get(Request, { request: pay }), "respond")!.answer(
					{ answer: { text: "Not yet" } },
					ctx,
				),
			);

			// The collie hears it, and asks something by itself: a piece, with its words and its answers.
			const currency = await waits("Pesos or dollars?");
			await pane("One is left to answer");
			await browser.click('[data-you-choice="see"]');
			await inFront(browser, `ask:${currency}`);
			await pane("For the shop.");
			await browser.screenshot(join(SHOTS, "you-asked.png"));
			// A press as it comes in front was meant for the one before.
			await pause(500);
			await browser.click('[data-you-choice="Dollars"]');
			assert.deepEqual(await outcomeOf(currency), ["resolved", "Dollars"]);

			// Opened anew, it is the first; in their own words, where it offers none.
			const called = await waits("What is the shop called?");
			await page.visit();
			await inFront(browser, `ask:${called}`);
			assert.equal(await browser.evaluate(`document.querySelector("[data-you-text]").placeholder`), "Your answer");
			await browser.type("[data-you-text]", "La Esquina");
			await browser.click("[data-you-send]");
			assert.deepEqual(await outcomeOf(called), ["resolved", "La Esquina"]);

			// It doesn't matter any more.
			const go = await waits("Shall I go on?");
			await page.visit();
			await inFront(browser, `ask:${go}`);
			await pause(500);
			await browser.click("[data-you-dismiss]");
			assert.equal((await outcomeOf(go))[0], "declined");

			// Taken away by the collie while they look at it: it says so, and asks nothing.
			const last = await waits("Pesos or dollars?");
			await page.visit();
			await inFront(browser, `ask:${last}`);
			await server.host.root(
				async (ctx) =>
					(await ctx.get(SessionRequestWrites, { session: page.captain })).withdraw({ request: last }, ctx),
				context,
				{ principal: { kind: "worker", session: page.captain } },
			);
			await pane("No answer is needed any more");
			await browser.click("[data-you-home]");
			await browser.wait(`document.querySelector("[data-you-pane]").dataset.youPane === ""`);
			await pause(2_500);
			for (const words of ["asked you", "left to answer", "waits for you"]) {
				if (words === "waits for you" && (await browser.text("[data-you-pane]")).includes("Nothing waits for you"))
					continue;
				await never(words);
			}
		} finally {
			await page.close();
		}
	},
);
