// Glass is a shape, not a palette: whichever look is under it, every word and every ground of the page is of that look's
// own colors, and the pieces keep their tone. What lets through what is behind may have a little more or less light.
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
	"the field": ["[data-composer-field]", [220, 12, 260, 24]],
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

/**
 * Every color an element of the page wears that is none of the look's: neither one of its tokens (`--semantic-color-…`,
 * read on the element itself, as a part of the page may have its own) nor one the page had without glass (`known`). The
 * glass itself is told by its pixels.
 */
const STRANGE = (known: readonly string[]) => `(() => {
	const GLASS = ${JSON.stringify(
		"[data-base-ui-portal] :is([data-side], [role=dialog], [role=alertdialog]), [data-composer], [data-coding-sidebar], [data-captain-side], [data-captain-side] [data-captain-logbook], [data-captain-logbook] > :first-child, [data-pr-dock]",
	)};
	const names = [...document.styleSheets].flatMap((sheet) => { try { return [...sheet.cssRules]; } catch { return []; } }).flatMap((rule) => rule.cssText.match(/--semantic-color-[\\w-]+(?=:)/g) ?? []);
	const known = new Set(${JSON.stringify(known)});
	const probe = document.createElement("i");
	const ofTokens = new Map();
	const tokens = (each) => {
		const at = each.closest("[data-coding-sidebar], [data-captain-side], [data-pane-group], [role=dialog]") ?? document.body;
		if (!ofTokens.has(at)) {
			at.append(probe);
			ofTokens.set(at, new Set([...new Set(names)].map((name) => { probe.style.color = "var(" + name + ")"; return getComputedStyle(probe).color; })));
			probe.remove();
		}
		return ofTokens.get(at);
	};
	const strange = new Set();
	const seen = new Set();
	for (const each of document.body.querySelectorAll("*")) {
		if (each.matches("script, style, link") || !each.checkVisibility({ visibilityProperty: true })) continue;
		const { color, fill, backgroundColor } = getComputedStyle(each);
		for (const [part, worn] of [["color", color], ["fill", fill], ["ground", each.matches(GLASS) ? "" : backgroundColor]]) {
			if (worn === "" || worn === "none" || worn.endsWith(", 0)") || worn.endsWith("/ 0)")) continue;
			seen.add(worn);
			if (known.has(worn) || tokens(each).has(worn)) continue;
			strange.add(part + " of " + each.localName + [...each.attributes].filter(({ name }) => name.startsWith("data-") || name === "role").slice(0, 3).map(({ name }) => "[" + name + "]").join("") + ": " + worn);
		}
	}
	return { seen: [...seen], strange: [...strange] };
})()`;
type Seen = { readonly seen: readonly string[]; readonly strange: readonly string[] };

for (const [name, beside, palettes] of [
	["RAM4's look", [LOOK], ["ram4", "brasa"]],
	["Pi's own look", [], [""]],
] as const)
	it(`every color is one of ${name}'s`, { skip: BROWSER_SKIP }, async () => {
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
		const seen = async (file: string): Promise<Readonly<Record<string, Rgb>>> => {
			const path = join(SHOTS, `${file}.png`);
			await browser.screenshot(path);
			const shot = await picture(path);
			const boxes = Object.entries(await browser.evaluate<Record<string, Box>>(BOXES));
			return Object.fromEntries(boxes.map(([piece, box]) => [piece, mostly(shot, box, shot.width / WIDE.width)]));
		};
		/** The screen as it is, without glass and with it, on each palette and theme. */
		const compares = async (screen: string, open?: () => Promise<void>, close = async () => {}) => {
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
				if (open !== undefined) await open();
				await rest(700);
				const { seen: known } = await browser.evaluate<Seen>(STRANGE([]));
				const before = await seen(`look-${label}-off`);
				await close();
				await worn(true);
				await wear(variant);
				if (open !== undefined) await open();
				await rest(700);
				const { seen: colors, strange } = await browser.evaluate<Seen>(STRANGE(known));
				assert.ok(colors.length > 4, `${label}: the page wasn't there`);
				faults.push(...strange.map((each) => `${label}: ${each}`));
				const after = await seen(`look-${label}-on`);
				await close();
				for (const [piece, off] of Object.entries(before)) {
					const on = after[piece];
					// A menu lies over the rail's rows.
					if (on === undefined || (screen === "menu" && piece !== "a menu")) continue;
					const { tone, light } = apart(off, on);
					if (tone > TONE || Math.abs(light) > LIGHT)
						faults.push(`${label}: ${piece} ${off} -> ${on}, tone ${tone.toFixed(1)}, light ${light.toFixed(1)}`);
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
