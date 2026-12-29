// The owner's chat where the browser gives no canvas: what is behind can't be drawn, and all the rest is there.
import assert from "node:assert/strict";
import { join } from "node:path";
import { it } from "node:test";
import { until } from "@earendil-works/pi-roam/v1";
import { BROWSER_SKIP, DESKTOP, SHOTS, within } from "@earendil-works/pi-roam/v1/testing";
import { inFront, youPage } from "./you-page.ts";
import { unread } from "./you-read.ts";

/**
 * What the browser does as it is asked for one, and how often it was asked in vain once the field was to be drawn: the
 * chat asks for one first, to know what it may offer.
 */
const CASES = {
	"no canvas": ["return null;", 2],
	// As where their memory is used up: one for that, and one to draw on.
	"no more canvases": ["return given <= 2 ? gives.apply(this, asked) : null;", 1],
	"an error for a canvas": ["throw new Error('No canvas here');", 2],
} as const;
for (const [what, [does, vain]] of Object.entries(CASES))
	it(`opens and is written to with ${what}`, { skip: BROWSER_SKIP }, async () => {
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
					let given = 0;
					window.vain = 0;
					const get = function (...asked) { given++; ${does} };
					HTMLCanvasElement.prototype.getContext = function (...asked) {
						let got = null;
						try { return (got = get.apply(this, asked)); } finally { if (got === null) window.vain++; }
					};
				}`,
			});
			await page.visit();
			await inFront(browser, "pay");
			// Not before it was asked for one: until then there is nothing to go wrong.
			await browser.wait(`window.vain >= ${vain}`);
			await browser.wait(`document.querySelector("[data-you-ground] canvas")?.hidden === true`);
			assert.equal(await browser.evaluate(`document.querySelector("[data-you-ground]").dataset.moves`), undefined);
			await browser.type("[data-you-text]", "Wait until Monday");
			await browser.click("[data-you-send]");
			await page.lead((you, ctx) =>
				until(
					you.talk,
					(said) => said.some(({ text }) => text === "Wait until Monday"),
					within("what they wrote", ctx),
				),
			);
			// What can't be had isn't offered.
			await browser.click("[data-you-home]");
			await browser.wait(`document.querySelector("[data-you-back-is=still]")?.ariaPressed === "true"`);
			assert.equal(await browser.evaluate(`document.querySelector("[data-you-back-is=live]")`), null);
			// What reads the colors draws them itself.
			await browser.evaluate("void (HTMLCanvasElement.prototype.getContext = window.gives)");
			assert.deepEqual(await unread(browser, join(SHOTS, `bare-${what.replaceAll(" ", "-")}.png`)), []);
		} finally {
			await page.close();
		}
	});
