// All that a piece says is read, on a phone and on a computer of any width: every kind with short words and with the
// longest it may have, with a file that is gone too, by day and by night. From 768 by 640 on a computer and 360 by 568 on
// a phone nothing is cut; lower, one scrolls to it. YOU_BESIDE: the folders of the looks to have beside, by ":".
// YOU_FIT=all: how it stands out of what is behind, at every width.
import assert from "node:assert/strict";
import { join } from "node:path";
import { it } from "node:test";
import { BROWSER_SKIP, SHOTS } from "@earendil-works/pi-roam/v1/testing";
import { PIECES, showAll } from "./you-longest.ts";
import { front, inFront, pause, youPage } from "./you-page.ts";
import { cutIn, unread } from "./you-read.ts";

const beside = (process.env.YOU_BESIDE ?? "").split(":").filter(Boolean);
/** What of any piece can't be read, `width` wide; `back`: with the field behind, or the color of each piece. */
async function unsaid(width: number, back: "live" | "color"): Promise<readonly string[]> {
	const phone = width < 768;
	/** The lowest at which nothing is cut, one lower, and common ones; the tallest last. */
	const [lowest, lower, ...common] = phone ? ([568, 480, 664, 844] as const) : ([640, 540, 720, 1080] as const);
	const page = await youPage({ viewport: { width, height: common[1], phone }, beside });
	const { browser } = page;
	try {
		if (back === "color") {
			await page.visit();
			await browser.click("[data-you-back-is=color]");
		}
		await showAll(page);
		await page.visit();
		await browser.wait(`(document.querySelector("[data-you-ground]") === null) === ${back === "color"}`);
		const wrong: string[] = [];
		const left = new Set(PIECES.map(({ id }) => id));
		// How it stands out is the same at any width.
		const reads = width === 1280 || process.env.YOU_FIT === "all";
		for (let id = await front(browser); id !== ""; id = await front(browser)) {
			left.delete(id);
			for (const height of [lower, lowest, ...common]) {
				await browser.size({ width, height, phone });
				let cut: readonly string[] = [];
				// What it says comes in for a moment, and is laid out anew at each size.
				for (let tries = 0; tries < 6; tries += 1) {
					await pause(200);
					cut = await cutIn(browser, { scrolls: height === lower });
					if (cut.length === 0) break;
				}
				for (const each of cut) wrong.push(`${id}, ${height} high: ${each}`);
			}
			for (const scheme of reads ? (["light", "dark"] as const) : []) {
				await browser.colorScheme(scheme);
				const name = `fit-${beside.length === 0 ? "pi" : "looks"}-${width}-${back}-${id}-${scheme}`;
				await browser.screenshot(join(SHOTS, `${name}.png`));
				for (const each of await unread(browser, join(SHOTS, `${name}-behind.png`)))
					wrong.push(`${id}, ${scheme}: ${each}`);
			}
			await browser.colorScheme("light");
			await browser.evaluate(
				`document.querySelector("[data-you-mark][aria-current=true]").nextElementSibling.click()`,
			);
			await browser.wait(`document.querySelector("[data-you-pane]").dataset.youPane !== ${JSON.stringify(id)}`);
		}
		return [...wrong, ...Array.from(left, (id) => `${id}: never in front`)];
	} finally {
		await page.close();
	}
}

const SCREENS = [
	[360, "live"],
	[768, "live"],
	[1280, "live"],
	[1280, "color"],
	[1920, "live"],
	[3440, "live"],
] as const;
for (const [width, back] of SCREENS)
	it(`says all of every piece, ${width} wide, ${back}`, { skip: BROWSER_SKIP, timeout: 900_000 }, async () => {
		assert.deepEqual(await unsaid(width, back), []);
	});

it("is scrolled through by a finger where a phone is lower than all of it needs", { skip: BROWSER_SKIP }, async () => {
	const page = await youPage({ viewport: { width: 360, height: 400, phone: true }, beside });
	const { browser } = page;
	try {
		await showAll(page, ["decision-seen", "number-long"]);
		await page.visit();
		for (const [id, part] of [
			["decision-seen", "[data-you-pane] [data-you-words]"],
			["number-long", "[data-you-slide=number-long] [data-you-chart]"],
		] as const) {
			await browser.click(`[data-you-mark=${id}]`);
			await inFront(browser, id);
			await pause(700);
			const { x, y, width, height } = await browser.box(part);
			await browser.swipe(x + width / 2, y + height - 12, x + width / 2, y + 12);
			await browser.wait(`document.querySelector(${JSON.stringify(part)}).scrollTop > 8`);
		}
	} finally {
		await page.close();
	}
});
