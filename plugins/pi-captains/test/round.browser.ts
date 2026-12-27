// A collie's face in a round frame: nothing of its square ground shows, in the pixels of the page, wherever such a frame
// is, by day and by night, on a computer and a phone. YOU_BESIDE: the folders of the looks to have beside, by `:`.
import assert from "node:assert/strict";
import { join } from "node:path";
import { it } from "node:test";
import { until } from "@earendil-works/pi-roam/v1";
import { BROWSER_SKIP, callAnswer, DESKTOP, PHONE, SHOTS, within } from "@earendil-works/pi-roam/v1/testing";
import { picture } from "./pixels.ts";
import { inFront, pause, youPage } from "./you-page.ts";

const beside = (process.env.YOU_BESIDE ?? "").split(":").filter(Boolean);
/** A ground that nothing else on the page is near to. */
const GROUND = "ff00ff";
type Face = { readonly in: string; readonly x: number; readonly y: number; readonly side: number };
/** The faces in a round frame: one nearly as wide as high, whose corners are half its side, up to thrice as large. */
const ROUND = `[...document.querySelectorAll("[data-collie]")].filter((face) => face.checkVisibility()).flatMap((face) => {
	const { x, y, width } = face.getBoundingClientRect();
	if (document.elementFromPoint(x + width / 2, y + width / 2)?.contains(face) !== true && !face.contains(document.elementFromPoint(x + width / 2, y + width / 2))) return [];
	for (let up = face.parentElement; up !== null; up = up.parentElement) {
		const { width: wide, height: high } = up.getBoundingClientRect();
		if (wide > width * 3 || Math.abs(wide - high) > 3) return [];
		const said = getComputedStyle(up).borderTopLeftRadius;
		const radius = said.endsWith("%") ? (parseFloat(said) / 100) * wide : parseFloat(said);
		if (radius >= Math.min(wide, high) / 2 - 1)
			return [{ in: up.outerHTML.slice(0, 160), x, y, side: width }];
	}
	return [];
})`;

for (const [size, viewport] of [
	["desktop", DESKTOP],
	["phone", PHONE],
] as const)
	it(`shows no square ground in a round frame (${size})`, { skip: BROWSER_SKIP }, async () => {
		const reply = callAnswer("show", { id: "re", kind: "text", text: "On its way.", about: "chat" });
		const page = await youPage({
			viewport,
			beside,
			script: [reply, "Done."],
			made: { icon: `collie:mate:${GROUND}` },
		});
		const { browser } = page;
		/** Of the faces in round frames, what of their ground is out of the circle they are in; how many there are. */
		const look = async (where: string): Promise<number> => {
			let found = 0;
			for (const scheme of ["light", "dark"] as const) {
				await browser.colorScheme(scheme);
				await pause(300);
				const faces = await browser.evaluate<readonly Face[]>(ROUND);
				const path = join(SHOTS, `round-${size}-${where}-${scheme}.png`);
				await browser.screenshot(path);
				const { width, at } = await picture(path);
				const scale = width / viewport.width;
				for (const { in: frame, x, y, side } of faces) {
					const middle = side / 2;
					let [out, ground] = [0, 0];
					for (let py = 0; py < side * scale; py++)
						for (let px = 0; px < side * scale; px++) {
							const [red, green, blue] = at(Math.round(x * scale) + px, Math.round(y * scale) + py);
							if (red < 200 || green > 90 || blue < 200) continue;
							ground++;
							// The circle's own edge is drawn by halves.
							if (Math.hypot(px / scale - middle, py / scale - middle) > middle + 1.5) out++;
						}
					assert.ok(ground > side, `the ground of ${frame} shows, in ${where} by ${scheme}`);
					assert.equal(out, 0, `${out} pixels of a square ground in ${frame}, in ${where} by ${scheme}`);
				}
				found += faces.length;
			}
			return found;
		};
		try {
			await page.show({ id: "note", kind: "text", title: "The new agenda", text: "It opens by day." });
			await page.visit();
			await inFront(browser, "note");
			assert.ok((await look("you")) >= 2, "the one at the top");
			// Its answer comes about nothing in front: said in a line, with its face.
			await browser.type("[data-you-text]", "How is it?");
			await browser.click("[data-you-about=chat]");
			await browser.click("[data-you-send]");
			await browser.wait(`document.querySelector("[data-you-notice]")?.innerText.includes("On its way.")`);
			await browser.colorScheme("light");
			assert.ok((await look("notice")) >= 3, "and the one of what it says");
			await page.lead((you, ctx) => until(you.talk, ([last]) => last?.reply != null, within("its answer", ctx)));
			await browser.click("[data-you-talk]");
			await browser.wait(`document.querySelector("[data-you-said] [data-collie]") !== null`);
			// There its frame isn't round: its ground is that frame's own, and no square in it.
			const room = `(() => { const face = document.querySelector("[data-you-said] [data-collie]"); return [face, face.parentElement].map((each) => each.getBoundingClientRect().width); })()`;
			const [face, frame] = await browser.evaluate<[number, number]>(room);
			assert.equal(face, frame);
			await browser.screenshot(join(SHOTS, `round-${size}-talk.png`));
			await browser.escape();
			await browser.wait(`document.querySelector("[data-you-said]") === null`);
			await browser.click("[data-you-flock]");
			await browser.wait(`document.querySelector("[data-captain-screen] > header [data-collie]") !== null`);
			assert.ok((await look("flock")) >= 2, "the one that changes it");
			if (size === "phone") {
				await browser.click("[data-coding-rail-open]");
				await browser.wait(`document.querySelector("[data-captains] [data-collie]")?.checkVisibility() === true`);
				await pause(700);
				await look("rail");
			}
		} finally {
			await page.close();
		}
	});
