// A collie's face in the sidebar: large, and never given up for the fold's arrow, not even on a phone.
import assert from "node:assert/strict";
import { join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { BROWSER_SKIP, DESKTOP, PHONE, SHOTS } from "@earendil-works/pi-roam/v1/testing";
import { captainPage } from "./issue-page.ts";

const FACE = '[data-captains] [data-collie="mate"]';

it("shows a collie's face large in the sidebar, on a phone too", { skip: BROWSER_SKIP }, async () => {
	const page = await captainPage(DESKTOP, ["Done."], { icon: "collie:mate:da9029" });
	const { browser } = page;
	try {
		await page.show();
		await browser.wait(`document.querySelector('${FACE}')?.checkVisibility() === true`);
		assert.equal((await browser.box(FACE)).width, 64);
		await browser.screenshot(join(SHOTS, "faces-desktop.png"));
		await browser.size(PHONE);
		// By its mark, not by where it is: for a moment the computer's sidebar is still there, with "New" in that place.
		await browser.wait(`document.querySelector("[data-coding-rail-open]")?.checkVisibility() === true`);
		await browser.evaluate(`document.querySelector("[data-coding-rail-open]").click()`);
		await browser.wait(`document.querySelector('${FACE}')?.checkVisibility() === true`);
		await browser.settled("[data-captains] [data-captain] button");
		assert.equal((await browser.box(FACE)).width, 64);
		await browser.screenshot(join(SHOTS, "faces-phone.png"));
		assert.deepEqual(browser.errors, []);
	} finally {
		await page.close(context);
	}
});
