// On a computer, all that the owner's chat says is in the middle of what they see of it: whatever the window's width, with
// the sidebar open, folded or looked at, and beside a panel. SHEEP_LOOK names the folders of the looks to wear, by ":".
import assert from "node:assert/strict";
import { join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { BROWSER_SKIP, DESKTOP, SHOTS } from "@earendil-works/pi-roam/v1/testing";
import { You } from "../you-contract.ts";
import { BESIDE } from "./flock.ts";
import { captainPage } from "./issue-page.ts";

const PARTS = {
	"what is said": "[data-you-pane]",
	"its buttons": "[data-you-choice]",
	"where they write": "[data-you-write]",
	"a notice": "[data-you-notice]",
};

it("stands in the middle of what is seen of it", { skip: BROWSER_SKIP }, async () => {
	const page = await captainPage(
		{ ...DESKTOP, width: 1280, height: 860 },
		["ok"],
		{ icon: "collie:mate:4da363" },
		BESIDE,
	);
	const { browser, server, home, captain, logbook: thing } = page;
	const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
	const show = (piece: Record<string, unknown>) =>
		server.host.root(
			async (ctx) => (await ctx.get(You, { workspace: captain, thing })).show({ piece }, ctx),
			context,
			{
				principal: { kind: "worker", session: captain },
			},
		);
	const seen = (selector: string) =>
		browser.evaluate<{ from: number; to: number } | null>(`(() => {
			const all = [...document.querySelectorAll(${JSON.stringify(selector)})].filter((part) => part.checkVisibility() && part.closest("[inert]") === null);
			if (all.length === 0) return null;
			const boxes = all.map((part) => part.getBoundingClientRect());
			return { from: Math.min(...boxes.map(({ left }) => left)), to: Math.max(...boxes.map(({ right }) => right)) };
		})()`);
	let news = 0;
	const check = async (where: string) => {
		await show({ id: `n${++news}`, kind: "text", text: `News ${news}.` });
		await browser.wait(`document.querySelector("[data-you-notice]")?.innerText.includes("News ${news}.") === true`);
		await pause(700);
		const area = (await seen("[data-you]"))!;
		const middle = (area.from + area.to) / 2;
		for (const [name, selector] of Object.entries(PARTS)) {
			const at = await seen(selector);
			assert.ok(at !== null, `${name}, ${where}`);
			const off = Math.round((at.from + at.to) / 2 - middle);
			assert.ok(Math.abs(off) <= 2, `${name} is ${off} px off the middle, ${where}`);
			assert.ok(at.from >= area.from && at.to <= area.to, `${name} is in view, ${where}`);
		}
		// The top: from its face to the search.
		const [first, last] = [(await seen("[data-you-home]"))!, (await seen("[data-you-find]"))!];
		const off = Math.round((first.from + last.to) / 2 - middle);
		assert.ok(Math.abs(off) <= 2, `the top is ${off} px off the middle, ${where}`);
		await browser.screenshot(
			join(SHOTS, `middle-${BESIDE.length === 0 ? "pi" : "looks"}-${where.replaceAll(/\W+/g, "-")}.png`),
		);
	};
	try {
		await show({ id: "pay", kind: "decision", title: "Publish the payment?", actions: ["Publish", "Not yet"] });
		await page.open(`/at/w/${home}?app=${CodingApp}`);
		await browser.wait(`document.querySelector("[data-you-pane]")?.dataset.youPane === "pay"`);
		for (const width of [1280, 1440, 1920, 3440]) {
			await browser.size({ width, height: 900, phone: false });
			await check(`${width} open`);
		}
		await browser.size({ width: 1440, height: 900, phone: false });
		await browser.click("[data-coding-rail-collapse]");
		await pause(700);
		await check("1440 folded");
		// Looked at from the window's edge it comes over the page, which stays as it is.
		await browser.call("Input.dispatchMouseEvent", { type: "mouseMoved", x: 400, y: 400 });
		await browser.call("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1, y: 420 });
		await pause(900);
		await check("1440 looked at");
		await browser.call("Input.dispatchMouseEvent", { type: "mouseMoved", x: 900, y: 300 });
		// Beside a panel, opened from the other chat.
		await browser.click("[data-you-flock]");
		await browser.wait(`document.querySelector("[data-coding-add]") !== null`);
		await browser.click("[data-coding-add]");
		await browser.wait(`document.querySelector("[data-coding-add-item]") !== null`);
		await browser.evaluate(`document.querySelector("[data-coding-add-item]").click()`);
		await pause(1_200);
		await browser.click("[data-captain-you]");
		await browser.wait(`document.querySelector("[data-you-pane]") !== null`);
		await check("1440 beside a panel");
	} finally {
		await page.close(context);
	}
});
