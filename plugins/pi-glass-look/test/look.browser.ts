// Glass is a shape, not a palette: on the same page, off and on, every word and every ground has the same color, whichever
// look is under it. What lets through what is behind may have a little more or less light, never another tone.
import assert from "node:assert/strict";
import { join } from "node:path";
import { it } from "node:test";
import { BROWSER_SKIP, SHOTS } from "@earendil-works/pi-roam/v1/testing";
import { apart, type Rgb } from "./contrast.ts";
import { type Box, mostly, picture } from "./pixels.ts";
import { at, dressed, LOOK, WIDE } from "./world.ts";

const rest = (ms: number) => new Promise((done) => setTimeout(done, ms));
/** In hundredths of OKLab: what an eye doesn't tell in a tone, and what is still "a little" light. */
const TONE = 1.2;
const LIGHT = 4;

/** The pieces, by what they are to a person, and the part of each with no words: from its edges, in px. */
const PIECES: Readonly<Record<string, readonly [selector: string, inset: Box]>> = {
	"the page": ["[data-transcript-scroller], [data-inbox-board]", [8, 300, -1, 60]],
	"the rail, above": ["[data-coding-sidebar]", [200, 16, 80, 14]],
	"the rail, below": ["[data-coding-sidebar]", [24, -200, 240, 80]],
	"the band": ["[data-pane-tabs]", [200, 4, 160, 8]],
	"the tab in use": ["[data-pane-tab][data-active]", [6, 5, -6, 18]],
	"the field": ["[data-composer-field]", [220, 12, 260, 24]],
	"what the reader said": ["[data-transcript-user] > div", [12, 6, -12, 24]],
	"a block of code": ["[data-code-snippet]", [30, 40, -30, 60]],
	"the row in use": ["[data-coding-rail] :is(:has(> a[data-active]), [data-current])", [80, 6, 120, 12]],
	"a collie's panel": ["[data-captain-side]", [30, -260, 200, 120]],
	"what waits": ["[data-inbox-row][data-waits]", [30, 6, 600, 24]],
	"not read yet": ["[data-inbox-row][data-unread]:not([data-waits])", [30, 6, 600, 24]],
	"a menu": ["[data-base-ui-portal] [role=menu]", [70, 50, 60, 90]],
	"a window": ["[data-base-ui-portal] [role=dialog]", [60, 200, 300, 200]],
};

/** Where each piece is now. From its end where a number is less than 0. */
const BOXES = `(() => Object.fromEntries(Object.entries(${JSON.stringify(PIECES)}).flatMap(([name, [selector, [x, y, w, h]]]) => {
	// What scrolls counts where nothing is over it: a piece half under the band is the band's.
	const free = (each) => (each.closest("[data-transcript-scroller] > *") === null ? 0 : 110);
	const box = [...document.querySelectorAll(selector)].filter((each) => each.getBoundingClientRect().top >= free(each)).map((each) => each.getBoundingClientRect()).find((each) => each.width > 40 && each.bottom <= innerHeight + 1);
	if (box === undefined) return [];
	const [left, top] = [box.x + x, y < 0 ? box.bottom + y : box.y + y];
	return [[name, [left, top, w < 0 ? box.width - x + w : w, h]]];
})))()`;

/** Every element of the page keeps its colors; the glass itself is told by its pixels. */
const REMEMBER = `void (window.was = new Map([...document.querySelectorAll("body *")].map((each) => { const { color, fill, backgroundColor, borderTopColor } = getComputedStyle(each); return [each, { color, fill, backgroundColor, borderTopColor }]; })))`;
const GLASS_PIECES = `[data-base-ui-portal] :is([data-side], [role=dialog], [role=alertdialog]), [data-composer], [data-composer-field], [data-pane-tabs], [data-coding-strip], [data-coding-sidebar], [data-captain-side], [data-captain-side] [data-captain-logbook], [data-captain-logbook] > :first-child, [data-pr-dock], [data-area=main], [data-coding-splitter]`;
const CHANGED = `(() => {
	const said = (each) => each.localName + [...each.attributes].filter(({ name }) => name.startsWith("data-") || name === "role").slice(0, 3).map(({ name }) => "[" + name + "]").join("") + " '" + each.textContent.trim().slice(0, 24) + "'";
	const out = new Set();
	for (const [each, was] of window.was) {
		if (!each.isConnected || !each.checkVisibility({ visibilityProperty: true })) continue;
		const is = getComputedStyle(each);
		for (const part of ["color", "fill"]) if (is[part] !== was[part]) out.add(part + " of " + said(each) + ": " + was[part] + " -> " + is[part]);
		if (is.backgroundColor !== was.backgroundColor && !each.matches(${JSON.stringify(GLASS_PIECES)})) out.add("ground of " + said(each) + ": " + was.backgroundColor + " -> " + is.backgroundColor);
	}
	return [...out].slice(0, 12);
})()`;

for (const [name, beside, palettes] of [
	["RAM4's look", [LOOK], ["ram4", "brasa"]],
	["Pi's own look", [], [""]],
] as const)
	it(`every color stays ${name}'s`, { skip: BROWSER_SKIP }, async () => {
		const p = await dressed({
			viewport: WIDE,
			plugins: [at("pi-inbox"), at("pi-whatsapp"), at("pi-mail"), ...beside],
			flock: ["Buscador"],
		});
		const { browser, press, has, gone } = p;
		const faults: string[] = [];
		const worn = async (on: boolean) => {
			await p.turn(on);
			await browser.wait(`document.documentElement.hasAttribute("data-glass") === ${on}`);
			await rest(1500);
		};
		type Seen = Readonly<Record<string, Rgb>>;
		const seen = async (file: string): Promise<Seen> => {
			const path = join(SHOTS, `${file}.png`);
			await browser.screenshot(path);
			const shot = await picture(path);
			const boxes = Object.entries(await browser.evaluate<Record<string, Box>>(BOXES));
			return Object.fromEntries(boxes.map(([piece, box]) => [piece, mostly(shot, box, shot.width / WIDE.width)]));
		};
		/** The screen as it is, without glass and with it, on each palette and theme. */
		const compares = async (screen: string, open = async () => {}, close = async () => {}) => {
			const variants = palettes.flatMap((palette) =>
				(["dark", "light"] as const).map((scheme) => ({ palette, scheme })),
			);
			const wear = async ({ palette, scheme }: (typeof variants)[number]) => {
				if (palette !== "")
					await browser.evaluate(`document.documentElement.setAttribute("data-ram4-palette", "${palette}")`);
				await browser.colorScheme(scheme);
				await rest(600);
			};
			for (const variant of variants) {
				const label = `${screen}, ${variant.palette} ${variant.scheme}`;
				await worn(false);
				await wear(variant);
				await open();
				await rest(700);
				await browser.evaluate(REMEMBER);
				const before = await seen(`look-${label}-off`);
				await worn(true);
				await wear(variant);
				faults.push(...(await browser.evaluate<string[]>(CHANGED)).map((each) => `${label}: ${each}`));
				const after = await seen(`look-${label}-on`);
				await close();
				for (const [piece, was] of Object.entries(before)) {
					const is = after[piece];
					// A menu lies over the rail's rows.
					if (is === undefined || (screen === "menu" && piece !== "a menu")) continue;
					const { tone, light } = apart(was, is);
					if (tone > TONE || Math.abs(light) > LIGHT)
						faults.push(`${label}: ${piece} ${was} -> ${is}, tone ${tone.toFixed(1)}, light ${light.toFixed(1)}`);
				}
				assert.ok(Object.keys(before).length > 3, `${label}: ${Object.keys(before)}`);
			}
		};
		try {
			await p.install();
			await p.talk(1);
			await compares("chat");
			await compares(
				"menu",
				async () => {
					await press("[data-coding-more]");
					await has("[role=menu]");
				},
				async () => {
					for (const type of ["keyDown", "keyUp"])
						await browser.call("Input.dispatchKeyEvent", {
							type,
							key: "Escape",
							code: "Escape",
							windowsVirtualKeyCode: 27,
						});
					await gone("[role=menu]");
				},
			);
			await p.inbox();
			await compares("inbox");
			await p.collie();
			await compares("collie");
			assert.deepEqual([...new Set(faults)], []);
		} finally {
			await p.end();
		}
	});
