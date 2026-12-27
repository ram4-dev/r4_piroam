// A collie's face in a frame with corners: nothing of its square ground shows out of them, in the pixels of the page,
// wherever such a frame is, by day and by night, on a computer and a phone; and what is pressed in the owner's chat has
// the corner of Pi's buttons. YOU_BESIDE: the folders of the looks to have beside, by `:`.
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
type Face = {
	readonly in: string;
	readonly x: number;
	readonly y: number;
	readonly side: number;
	/** Its frame, the nearest around it with corners, up to thrice as large. */
	readonly frame: { readonly x: number; readonly y: number; readonly side: number; readonly corner: number };
};
const CORNER = `(each) => {
	const said = getComputedStyle(each).borderTopLeftRadius;
	const { width, height } = each.getBoundingClientRect();
	return Math.min(Math.min(width, height) / 2, said.endsWith("%") ? (parseFloat(said) / 100) * width : parseFloat(said));
}`;
/** The faces in a square frame with corners. */
const FRAMED = `[...document.querySelectorAll("[data-collie]")].filter((face) => face.checkVisibility()).flatMap((face) => {
	const { x, y, width } = face.getBoundingClientRect();
	const top = document.elementFromPoint(x + width / 2, y + width / 2);
	if (top?.contains(face) !== true && !face.contains(top)) return [];
	for (let up = face.parentElement; up !== null; up = up.parentElement) {
		const box = up.getBoundingClientRect();
		if (box.width > width * 3 || Math.abs(box.width - box.height) > 3) return [];
		const corner = (${CORNER})(up);
		if (corner > 1)
			return [{ in: up.outerHTML.slice(0, 160), x, y, side: width, frame: { x: box.x, y: box.y, side: box.width, corner } }];
	}
	return [];
})`;
/** How far out of the corners of a square of `side` the point is; 0: it isn't. */
const outOf = ({ side, corner }: Face["frame"], x: number, y: number) => {
	const away = (at: number) => Math.max(corner - at, at - (side - corner), 0);
	return Math.max(0, Math.hypot(away(x), away(y)) - corner);
};
/** What is pressed in the owner's chat, or stands in its top row, that is a circle or a pill. */
const CIRCLES = `[...document.querySelectorAll("[data-you] :is(button, [role=tablist], [data-you-write]), [data-title-bar] :is(button, a)")]
	.filter((each) => each.checkVisibility() && Math.min(each.offsetWidth, each.offsetHeight) >= 28)
	.filter((each) => (${CORNER})(each) >= Math.min(each.offsetWidth, each.offsetHeight) / 2 - 1)
	.map((each) => each.outerHTML.slice(0, 120))`;

for (const [size, viewport] of [
	["desktop", DESKTOP],
	["phone", PHONE],
] as const)
	it(
		`a face keeps to its frame's corners, and nothing pressed is a circle (${size})`,
		{ skip: BROWSER_SKIP },
		async () => {
			const reply = callAnswer("show", { id: "re", kind: "text", text: "On its way.", about: "chat" });
			const page = await youPage({
				viewport,
				beside,
				script: [reply, "Done."],
				made: { icon: `collie:mate:${GROUND}` },
			});
			const { browser } = page;
			/** What of the faces' ground is out of the corners of their frames; how many there are. */
			const look = async (where: string): Promise<number> => {
				let found = 0;
				for (const scheme of ["light", "dark"] as const) {
					await browser.colorScheme(scheme);
					await pause(300);
					const faces = await browser.evaluate<readonly Face[]>(FRAMED);
					const path = join(SHOTS, `round-${size}-${where}-${scheme}.png`);
					await browser.screenshot(path);
					const { width, at } = await picture(path);
					const scale = width / viewport.width;
					for (const { in: name, x, y, side, frame } of faces) {
						let [out, ground] = [0, 0];
						for (let py = 0; py < side * scale; py++)
							for (let px = 0; px < side * scale; px++) {
								const [red, green, blue] = at(Math.round(x * scale) + px, Math.round(y * scale) + py);
								if (red < 200 || green > 90 || blue < 200) continue;
								ground++;
								// The edge itself is drawn by halves.
								if (outOf(frame, x + px / scale - frame.x, y + py / scale - frame.y) > 1.5) out++;
							}
						assert.ok(ground > side, `the ground of ${name} shows, in ${where} by ${scheme}`);
						assert.equal(out, 0, `${out} pixels of a square ground in ${name}, in ${where} by ${scheme}`);
					}
					found += faces.length;
				}
				return found;
			};
			try {
				await page.show({ id: "note", kind: "text", title: "The new agenda", text: "It opens by day." });
				await page.visit();
				await inFront(browser, "note");
				// The page's own theme is nearly square: with corners to keep to, there is something to see.
				await browser.evaluate(
					`document.documentElement.style.setProperty("--semantic-dimension-radius-small", "10px", "important")`,
				);
				assert.ok((await look("you")) >= 2, "the one at the top");
				assert.deepEqual(await browser.evaluate(CIRCLES), []);
				// Its answer comes about nothing in front: said in a line, with its face.
				await browser.type("[data-you-text]", "How is it?");
				await browser.click("[data-you-about=chat]");
				await browser.click("[data-you-send]");
				await browser.wait(`document.querySelector("[data-you-notice]")?.innerText.includes("On its way.")`);
				await browser.colorScheme("light");
				assert.ok((await look("notice")) >= 3, "and the one of what it says");
				assert.deepEqual(await browser.evaluate(CIRCLES), []);
				await page.lead((you, ctx) => until(you.talk, ([last]) => last?.reply != null, within("its answer", ctx)));
				await browser.click("[data-you-talk]");
				await browser.wait(`document.querySelector("[data-you-said] [data-collie]") !== null`);
				// There its ground is the frame's own, and no square in it.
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
					await browser.wait(
						`document.querySelector("[data-captains] [data-collie]")?.checkVisibility() === true`,
					);
					await pause(700);
					await look("rail");
				}
			} finally {
				await page.close();
			}
		},
	);
