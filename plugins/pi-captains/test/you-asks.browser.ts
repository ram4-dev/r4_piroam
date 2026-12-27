// What waits in the owner's chat and in Pi's Inbox, on the page: answered in the Inbox it is answered here, live; and a
// question the collie asked by itself in the chat with its flock is told of here.
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context, Request, RequestInbox, withTicks } from "@earendil-works/pi-roam/v1";
import { BROWSER_SKIP, callAnswer, PHONE } from "@earendil-works/pi-roam/v1/testing";
import { inFront, pause, youPage } from "./you-page.ts";

const PAY = { id: "pay", kind: "decision", title: "Publish it?", actions: ["Publish", "Not yet"] };
const ASK = callAnswer("codemode", {
	code: `return await tools.pi__things__workspace__ask({ question: "Pesos or dollars?", choices: ["Pesos", "Dollars"] });`,
});

it("shows what was answered in the Inbox, and what was asked only there", { skip: BROWSER_SKIP }, async () => {
	const page = await youPage({ viewport: PHONE, script: ["ok", ASK, "I asked."] });
	const { browser, server } = page;
	const pane = (words: string) =>
		browser.wait(`document.querySelector("[data-you-pane]").innerText.includes(${JSON.stringify(words)})`);
	/** Answers the one that waits in Pi's Inbox. */
	const inInbox = async (text: string) => {
		for (let tries = 0; ; tries++) {
			const done = await server.host.root(
				async (ctx) => {
					const { rows } = await (await ctx.get(RequestInbox, {})).actionablePage({ limit: 10 }, ctx);
					if (rows.length !== 1) return false;
					const held = withTicks(await ctx.get(Request, { request: rows[0]!.request }), "respond")!;
					await held.answer({ answer: { text } }, ctx);
					return true;
				},
				context,
				{ principal: page.as },
			);
			if (done) return;
			if (tries > 100) throw new Error("nothing waits in the Inbox");
			await pause(100);
		}
	};
	try {
		await page.show(PAY);
		await page.visit();
		await inFront(browser, "pay");
		await inInbox("Not yet");
		// The collie hears it, and asks something by itself.
		await pane("You said: Not yet");
		await browser.click("[data-you-home]");
		await pane("It asked you something in Flock");
		await browser.wait(`document.querySelector("[data-you-flock-unread]") !== null`);
		await browser.click('[data-you-choice="flock"]');
		await browser.wait(`document.body.innerText.includes("Pesos or dollars?")`);
	} finally {
		await page.close();
	}
});
