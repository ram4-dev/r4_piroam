// The owner's chat where the browser gives no canvas: what is behind can't be drawn, and all the rest is there.
import assert from "node:assert/strict";
import { join } from "node:path";
import { it } from "node:test";
import { until } from "@earendil-works/pi-roam/v1";
import { BROWSER_SKIP, DESKTOP, SHOTS, within } from "@earendil-works/pi-roam/v1/testing";
import { inFront, youPage } from "./you-page.ts";
import { unread } from "./you-read.ts";

/** `after`: how many it gives before it gives no more, as where their memory is used up. */
for (const after of [0, 1])
	it(
		`opens and is written to with ${after === 0 ? "no canvas" : "no more canvases"}`,
		{ skip: BROWSER_SKIP },
		async () => {
			const page = await youPage({ viewport: DESKTOP });
			const { browser } = page;
			try {
				await page.show({
					id: "pay",
					kind: "decision",
					title: "Publish the payment?",
					actions: ["Publish", "Not yet"],
				});
				await browser.call("Page.addScriptToEvaluateOnNewDocument", {
					source: `{
					const gives = (window.gives = HTMLCanvasElement.prototype.getContext);
					let left = ${after};
					HTMLCanvasElement.prototype.getContext = function (...given) { if (left-- > 0) return gives.apply(this, given); window.refused = true; return null; };
				}`,
				});
				await page.visit();
				await inFront(browser, "pay");
				// Not before it was asked for one: until then there is nothing to go wrong.
				await browser.wait("window.refused === true");
				await browser.wait(`document.querySelector("[data-you-ground] canvas")?.hidden === true`);
				assert.equal(
					await browser.evaluate(`document.querySelector("[data-you-ground]").dataset.moves`),
					undefined,
				);
				await browser.type("[data-you-text]", "Wait until Monday");
				await browser.click("[data-you-send]");
				await page.lead((you, ctx) =>
					until(
						you.talk,
						(said) => said.some(({ text }) => text === "Wait until Monday"),
						within("what they wrote", ctx),
					),
				);
				// What reads the colors draws them itself.
				await browser.evaluate("void (HTMLCanvasElement.prototype.getContext = window.gives)");
				assert.deepEqual(await unread(browser, join(SHOTS, `bare-${after}.png`)), []);
			} finally {
				await page.close();
			}
		},
	);
