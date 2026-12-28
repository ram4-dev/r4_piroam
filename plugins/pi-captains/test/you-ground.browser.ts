// Behind the owner's chat, the Lobby's field: this collie with its own flock and nobody else's, however many there are;
// and on a computer, what is read in the middle. SHEEP_LOOK names the folders of the looks to wear, by ":".
import assert from "node:assert/strict";
import { join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { BROWSER_SKIP, type Browser, DESKTOP, PHONE, SHOTS } from "@earendil-works/pi-roam/v1/testing";
import { Captain } from "../contract.ts";
import { You } from "../you-contract.ts";
import { MOST_SHEEP } from "../you-herd.ts";
import { BESIDE } from "./flock.ts";
import { captainPage } from "./issue-page.ts";
import { picture, type Rgb } from "./pixels.ts";

/** The texts of the chat, each with its color and where it is; and from then on, none of them drawn. */
const TEXTS = `(() => {
	const paint = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
	const rgb = (color) => { paint.clearRect(0, 0, 1, 1); paint.fillStyle = color; paint.fillRect(0, 0, 1, 1); return [...paint.getImageData(0, 0, 1, 1).data].slice(0, 3); };
	const all = [];
	const walk = document.createTreeWalker(document.querySelector("[data-you]"), NodeFilter.SHOW_TEXT);
	for (let node = walk.nextNode(); node !== null; node = walk.nextNode()) {
		const of = node.parentElement;
		if (node.data.trim() === "" || !of.checkVisibility({ opacityProperty: true }) || of.closest("[inert], [aria-hidden=true], [disabled]") !== null) continue;
		const range = document.createRange();
		range.selectNodeContents(node);
		const style = getComputedStyle(of);
		const large = parseFloat(style.fontSize) >= 24 || (parseFloat(style.fontSize) >= 18.6 && Number(style.fontWeight) >= 700);
		for (const { x, y, width, height } of range.getClientRects())
			if (width > 2 && y >= 0 && y + height <= innerHeight) all.push({ text: node.data.trim().slice(0, 40), color: rgb(style.color), least: large ? 3 : 4.5, x, y, width, height });
	}
	const hide = new CSSStyleSheet();
	hide.replaceSync("[data-you] * { color: transparent !important; -webkit-text-fill-color: transparent !important; transition: none !important; }");
	document.adoptedStyleSheets = [...document.adoptedStyleSheets, hide];
	return all;
})()`;
type Text = { text: string; color: Rgb; least: number; x: number; y: number; width: number; height: number };
const light = (color: Rgb): number => {
	const [r = 0, g = 0, b = 0] = color.map((each) =>
		each / 255 <= 0.04045 ? each / 255 / 12.92 : ((each / 255 + 0.055) / 1.055) ** 2.4,
	);
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** The texts that can't be read well enough over what each has behind it, pixel by pixel. */
async function unread(browser: Browser, path: string): Promise<readonly string[]> {
	await new Promise((done) => setTimeout(done, 600));
	const texts = await browser.evaluate<readonly Text[]>(TEXTS);
	assert.ok(texts.length > 5, `${texts.length} texts`);
	await new Promise((done) => setTimeout(done, 200));
	await browser.screenshot(path);
	await browser.evaluate("void (document.adoptedStyleSheets = document.adoptedStyleSheets.slice(0, -1))");
	const { width, at } = await picture(path);
	const scale = width / (await browser.evaluate<number>("innerWidth"));
	return texts.flatMap(({ text, color, least, ...box }) => {
		let worst = 21;
		for (let y = box.y; y < box.y + box.height; y += 2)
			for (let x = box.x; x < box.x + box.width; x += 2) {
				const [a, b] = [light(color), light(at(Math.round(x * scale), Math.round(y * scale)))];
				worst = Math.min(worst, (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05));
			}
		return worst < least ? [`${text}: ${worst.toFixed(1)}`] : [];
	});
}

it(
	"shows this collie with its flock alone behind it all, and the cards in the middle",
	{ skip: BROWSER_SKIP },
	async () => {
		const page = await captainPage(DESKTOP, ["ok"], { icon: "collie:mate:4da363" }, BESIDE);
		const { browser, server, home, captain, logbook: thing } = page;
		const by = { kind: "person", person: page.as.person } as const;
		/** Sessions with nothing to do, in the collie at `workspace`. */
		const sessions = (workspace: WorkspaceId, count: number, from = 0) =>
			server.host.root(async (ctx) => {
				const things = await ctx.get(Things, {});
				for (let n = from; n < from + count; n++)
					await makeWorkspace(things, SessionWorkspace, { workspace, name: `Sheep ${n}`, input: {}, by }, ctx);
			}, context);
		const drawn = (count: number) =>
			browser.wait(`document.querySelector("[data-you-ground]")?.dataset.youGround === "${count}"`);
		const shot = async (name: string) => {
			await new Promise((done) => setTimeout(done, 900));
			const path = join(SHOTS, `ground-${BESIDE.length === 0 ? "pi" : "looks"}-${name}.png`);
			await browser.screenshot(path);
			return path;
		};
		const middle = async (selector: string) => {
			const { x, width } = await browser.box(selector);
			return x + width / 2;
		};
		try {
			// Another collie, with a flock of its own.
			const other = await server.host.root(async (ctx) => {
				const things = await ctx.get(Things, {});
				const pi = await things.pi({}, ctx);
				return (
					await makeWorkspace(things, Captain, { workspace: pi, name: "Other", input: { mission: "" }, by }, ctx)
				).workspace;
			}, context);
			await sessions(other, 3);
			await page.open(`/at/w/${home}?app=${CodingApp}`);
			await browser.wait(`document.querySelector("[data-you=ready]") !== null`);
			await drawn(0);
			await browser.wait(`document.querySelector("[data-you-ground] canvas").width > 300`);
			// It is a field, and not one color: its collie and its ground are in it.
			const { width, height, at } = await picture(await shot("empty"));
			const colors = new Set<string>();
			for (let x = Math.round(width * 0.4); x < width - 20; x += 7)
				for (let y = Math.round(height * 0.2); y < height * 0.5; y += 7) colors.add(at(x, y).join());
			assert.ok(colors.size > 12, `${colors.size} colors`);

			const show = (piece: Record<string, unknown>) =>
				server.host.root(
					async (ctx) => (await ctx.get(You, { workspace: captain, thing })).show({ piece }, ctx),
					context,
					{
						principal: { kind: "worker", session: captain },
					},
				);
			await sessions(home, 4);
			await drawn(4);
			await show({ id: "pay", kind: "decision", title: "Publish the payment?", actions: ["Publish", "Not yet"] });
			await browser.wait(`document.querySelector("[data-you-notice]") !== null`);
			await browser.settled("[data-you-notice]");
			await browser.click("[data-you-notice]");
			await browser.wait(`document.querySelector("[data-you-pane]").dataset.youPane === "pay"`);
			const center = await middle("[data-you]");
			for (const part of ["[data-you-pane]", "[data-you-write]"])
				assert.ok(Math.abs((await middle(part)) - center) <= 1, `${part} is in the middle`);
			await shot("desktop");
			await browser.colorScheme("dark");
			await shot("dark");
			await browser.colorScheme("light");

			// What is read over it, by day and by night.
			const reads = async (name: string) => {
				for (const scheme of ["light", "dark"] as const) {
					await browser.colorScheme(scheme);
					const low = await unread(browser, join(SHOTS, `ground-read-${name}-${scheme}.png`));
					assert.deepEqual(low, [], `${name}, ${scheme}`);
				}
				await browser.colorScheme("light");
			};
			await reads("desktop");

			await sessions(home, MOST_SHEEP, 4);
			await drawn(MOST_SHEEP);
			await shot("many");
			await browser.size(PHONE);
			await shot("phone");
			await reads("phone");
			assert.ok(await browser.evaluate(`document.documentElement.scrollWidth <= innerWidth`));

			// It stops as they write; as they say so, and that is kept; and it may be no field at all, as it was.
			const moves = (is: boolean) =>
				browser.wait(`(document.querySelector("[data-you-ground]").dataset.moves === "") === ${is}`);
			await moves(true);
			await browser.click("[data-you-text]");
			await moves(false);
			await browser.escape();
			await moves(true);
			await browser.click("[data-you-home]");
			await browser.wait(`document.querySelector("[data-you-back-is=still]") !== null`);
			await new Promise((done) => setTimeout(done, 900));
			await shot("calm");
			// Small to the eye, and with room for a finger.
			const zone = `(() => { const b = document.querySelector("[data-you-back-is=still]"); const { x, y, width, height } = b.getBoundingClientRect(); return [y - 7, y + height + 7].every((at) => b.contains(document.elementFromPoint(x + width / 2, at))); })()`;
			assert.ok(await browser.evaluate(zone));
			await reads("calm-phone");
			await browser.size(DESKTOP);
			await reads("calm-desktop");
			await browser.size(PHONE);
			await browser.settled("[data-you-back-is=still]");

			// A press on a sheep that is seen tells of it; one on the grass, of nothing.
			const pressed = await browser.evaluate<string | undefined>(`(async () => {
			const slide = document.querySelector("[data-you-slide='']");
			for (let y = 90; y < innerHeight * 0.55; y += 9)
				for (let x = 12; x < innerWidth - 12; x += 9) {
					slide.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: x, clientY: y }));
					await new Promise((done) => setTimeout(done, 0));
					const sheet = document.querySelector("[data-you-sheep]");
					if (sheet !== null) return sheet.closest("[role=dialog]").innerText;
				}
		})()`);
			assert.match(pressed ?? "", /Sheep \d+/);
			await browser.escape();
			await browser.wait(`document.querySelector("[data-you-sheep]") === null`);

			await browser.click("[data-you-back-is=still]");
			await moves(false);
			await browser.reload();
			await browser.wait(`document.querySelector("[data-you-ground]") !== null`);
			await drawn(MOST_SHEEP);
			await moves(false);
			await browser.click("[data-you-home]");
			await browser.click("[data-you-back-is=live]");
			await moves(true);
			// With little battery left it stands still by itself.
			await browser.call("Page.addScriptToEvaluateOnNewDocument", {
				source: `navigator.getBattery = async () => Object.assign(new EventTarget(), { level: 0.1, charging: false });`,
			});
			await browser.reload();
			await browser.wait(`document.querySelector("[data-you-ground]") !== null`);
			await moves(false);
			await browser.click("[data-you-home]");
			await browser.click("[data-you-back-is=color]");
			await browser.wait(`document.querySelector("[data-you-ground]") === null`);
			await browser.wait(`document.querySelector("[data-you-field]") !== null`);
		} finally {
			await page.close(context);
		}
	},
);
