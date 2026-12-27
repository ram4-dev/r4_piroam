// The glass look on a real Pi: it reads on every screen, nothing in it is out of reach, it wins over RAM4's look and it
// leaves without a trace. PI_ROAM_SHOTS: where the pictures go. Run: npm run test:browser (needs a Chromium).
import assert from "node:assert/strict";
import { join } from "node:path";
import { it } from "node:test";
import { BROWSER_SKIP, type Browser, SHOTS } from "@earendil-works/pi-roam/v1/testing";
import { apart } from "./contrast.ts";
import { DIM_TEXTS, LOOK_OF_PAGE, PRESSABLE } from "./page-checks.ts";
import { type Box, mostly, picture } from "./pixels.ts";
import { at, dressed, GLASS, LOOK, PHONE, sharp, WIDE } from "./world.ts";

const rest = (ms: number) => new Promise((done) => setTimeout(done, ms));
const WORN = `document.documentElement.getAttribute("data-glass")`;
const APPS = [at("pi-inbox"), at("pi-whatsapp"), at("pi-mail")];

/** The system's own answers to a page that asks. */
const asks = (browser: Browser, features: Readonly<Record<string, string>>) =>
	browser.call("Emulation.setEmulatedMedia", {
		features: Object.entries(features).map(([name, value]) => ({ name, value })),
	});

/** Reads the screen in both themes, and leaves a picture of each. */
async function reads(p: Awaited<ReturnType<typeof dressed>>, name: string, faults: string[]) {
	for (const scheme of ["dark", "light"] as const) {
		await p.browser.colorScheme(scheme);
		await rest(700);
		await p.shot(`${name}-${scheme}`);
		faults.push(...(await p.browser.evaluate<string[]>(DIM_TEXTS)).map((each) => `${name} ${scheme}: ${each}`));
	}
	const pressed = await p.browser.evaluate<Record<string, boolean>>(PRESSABLE);
	faults.push(
		...Object.entries(pressed)
			.filter(([, reached]) => !reached)
			.map(([each]) => `${name}: ${each} is covered`),
	);
}

const leave = async (browser: Browser) => {
	for (const type of ["keyDown", "keyUp"])
		await browser.call("Input.dispatchKeyEvent", { type, key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
};

it("every screen reads and answers, on a desktop", { skip: BROWSER_SKIP }, async () => {
	const p = await dressed({ viewport: WIDE });
	const { browser, press, has } = p;
	const faults: string[] = [];
	try {
		await sharp(browser, WIDE);
		await p.collie();
		await browser.wait(`${WORN} === "lens"`);
		await reads(p, "collie", faults);
		await press("[data-captain-crew] [data-coding-more], [data-coding-more]");
		await has("[role=menu]");
		await reads(p, "menu", faults);
		await leave(browser);
		await p.talk(2);
		await reads(p, "chat", faults);
		await p.inbox();
		await reads(p, "inbox", faults);
		await press("[data-inbox-row^='Contrato']");
		await has("[data-mail-thread]");
		await reads(p, "mail", faults);
		await press("[data-command-menu-button]");
		await has("[role=dialog]");
		await reads(p, "buscar", faults);
		await leave(browser);
		await press("[data-account]");
		await press("[data-me-section='preferences']");
		await has("[data-glass-through]");
		await reads(p, "preferencias", faults);
		assert.deepEqual([...new Set(faults)], []);
	} finally {
		await p.end();
	}
});

it("every screen reads and answers, on a phone", { skip: BROWSER_SKIP }, async () => {
	const p = await dressed({ viewport: PHONE });
	const faults: string[] = [];
	try {
		await sharp(p.browser, PHONE);
		await p.collie();
		await reads(p, "cel-collie", faults);
		await p.press("[data-coding-rail-open]");
		await p.has("[data-coding-drawer]");
		await reads(p, "cel-barra", faults);
		await leave(p.browser);
		await p.talk(1);
		await reads(p, "cel-chat", faults);
		assert.deepEqual([...new Set(faults)], []);
	} finally {
		await p.end();
	}
});

it("what goes by behind a piece can't be read through it", { skip: BROWSER_SKIP }, async () => {
	const p = await dressed({ plugins: [LOOK, GLASS], post: false, flock: [] });
	const { browser } = p;
	try {
		await p.talk(2);
		// A plugin's line beside the field, and a curtain in the chat's place: white, and then black.
		const boxes = await browser.evaluate<Record<string, Box>>(`(() => {
			const line = Object.assign(document.createElement("div"), { textContent: "…" });
			line.style.padding = "8px 60px";
			document.querySelector("[data-main-foot]").prepend(line);
			const chat = document.querySelector("[data-transcript-scroller]");
			const { x, y, width, height } = chat.getBoundingClientRect();
			const curtain = document.createElement("div");
			curtain.setAttribute("data-test-curtain", "");
			curtain.style.cssText = "position:fixed;z-index:1;pointer-events:none;left:" + x + "px;top:" + y + "px;width:" + width + "px;height:" + height + "px";
			chat.append(curtain);
			const inside = (each, across, down) => { const box = each.getBoundingClientRect(); return [box.x + across, box.y + down, box.width - 2 * across, box.height - 2 * down]; };
			return { "the band": inside(document.querySelector("[data-pane-tabs]"), 8, 2), "the field": inside(document.querySelector("[data-composer]"), 40, 30), "a line beside it": inside(line, 20, 4) };
		})()`);
		await rest(900);
		const shown = async (color: string) => {
			await browser.evaluate(`void (document.querySelector("[data-test-curtain]").style.background = "${color}")`);
			await rest(500);
			const path = join(SHOTS, `behind-${color}.png`);
			await browser.screenshot(path);
			return picture(path);
		};
		for (const scheme of ["dark", "light"] as const) {
			await browser.colorScheme(scheme);
			await rest(600);
			const [white, black] = [await shown("white"), await shown("black")];
			const scale = white.width / WIDE.width;
			for (const [piece, box] of Object.entries(boxes)) {
				const { light } = apart(mostly(black, box, scale), mostly(white, box, scale));
				// White against black is 100: words are never that far from their ground, and these are frosted too.
				assert.ok(Math.abs(light) < 9, `${piece}, ${scheme}: ${light.toFixed(1)}`);
			}
		}
	} finally {
		await p.end();
	}
});

it(
	"what Pi says in place of a chat is below its tabs, and the rail's grip on its edge",
	{ skip: BROWSER_SKIP },
	async () => {
		const p = await dressed({ plugins: [LOOK, GLASS], post: false, flock: [] });
		const { browser, has } = p;
		/** Where the band ends, where the words begin, and whether a press on them reaches them. */
		const words = (selector: string) =>
			browser.evaluate<{ band: number; top: number; free: boolean }>(`(() => {
			const said = document.querySelector(${JSON.stringify(selector)});
			const range = document.createRange();
			range.selectNodeContents(said);
			const box = range.getBoundingClientRect();
			return { band: document.querySelector("[data-pane-tabs]").getBoundingClientRect().bottom, top: box.top, free: said.contains(document.elementFromPoint(box.x + 4, box.y + box.height / 2)) };
		})()`);
		const below = ({ band, top, free }: { band: number; top: number; free: boolean }, what: string) =>
			assert.ok(top >= band && free, `${what}: at ${top}, the band ends at ${band}, free: ${free}`);
		try {
			await p.talk(1);
			// The list itself does go under it.
			assert.ok(
				await browser.evaluate(
					`document.querySelector("[data-transcript-scroller]").getBoundingClientRect().top < document.querySelector("[data-pane-tabs]").getBoundingClientRect().bottom`,
				),
			);
			// As Pi says "Finding the message…", over the list.
			await browser.evaluate(`void (() => {
			const said = Object.assign(document.createElement("p"), { textContent: "…" });
			said.setAttribute("role", "status");
			said.setAttribute("data-test-finding", "");
			document.querySelector("[data-transcript]").prepend(said);
		})()`);
			below(await words("[data-test-finding]"), "over the list");
			for (const width of [1440, 800]) {
				await browser.size({ width, height: 800, phone: false });
				await rest(500);
				const off = await browser.evaluate<number>(
					`document.querySelector("[data-coding-splitter]").getBoundingClientRect().right - document.querySelector("[data-coding-sidebar]").getBoundingClientRect().right`,
				);
				assert.ok(Math.abs(off) <= 1, `the grip is ${off} px off the rail's edge at ${width}`);
			}
			await p.page.open(`/w/${p.pi}/${p.chat}/-/~c/1/~entry/99999?app=pi.coding.app`);
			await has("[data-transcript-message-unavailable]");
			await rest(500);
			below(await words("[data-transcript-message-unavailable]"), "a message that is gone");
		} finally {
			await p.end();
		}
	},
);

for (const [name, beside] of [
	["RAM4's look", [LOOK]],
	["Pi's own look", []],
] as const)
	it(`on it wins over ${name}, off it leaves no trace, and nothing loads again`, { skip: BROWSER_SKIP }, async () => {
		const p = await dressed({ plugins: [...APPS, ...beside], post: false, flock: [] });
		const { browser, turn } = p;
		try {
			const look = () => browser.evaluate(LOOK_OF_PAGE);
			const settle = async (worn: boolean) => {
				await browser.wait(`(${WORN} !== null) === ${worn}`);
				await rest(1500);
			};
			await p.install();
			await p.talk(1);
			await rest(3000);
			await settle(false);
			const before = await look();
			await browser.evaluate(`window.stays = true`);
			await turn(true);
			await settle(true);
			assert.equal(
				await browser.evaluate(
					`getComputedStyle(document.body).getPropertyValue("--semantic-color-background-canvas")`,
				),
				await browser.evaluate(`getComputedStyle(document.body).getPropertyValue("--glass-ground")`),
			);
			assert.notDeepEqual(await look(), before);
			await turn(false);
			await settle(false);
			assert.deepEqual(await look(), before);
			assert.equal(await browser.evaluate(`window.stays`), true, "the same page all along");
		} finally {
			await p.end();
		}
	});

it("the slider is worn as it moves, kept for the person, and read all along", { skip: BROWSER_SKIP }, async () => {
	const p = await dressed({ plugins: [LOOK, GLASS], post: false, flock: [] });
	const { browser } = p;
	const through = `getComputedStyle(document.documentElement).getPropertyValue("--glass-through").trim()`;
	const shown = `document.querySelector("[data-glass-through]").value`;
	const faults: string[] = [];
	try {
		await p.talk(1);
		assert.equal(await browser.evaluate(through), "0.15");
		await p.preferences();
		assert.equal(await browser.evaluate(shown), "15");
		// Each step at once, before anything is saved.
		for (const at of [40, 70, 100]) {
			await p.slide(at);
			assert.equal(Number(await browser.evaluate(through)), at / 100);
		}
		for (const at of [100, 60, 30]) {
			await p.slide(at);
			await rest(900);
			for (const scheme of ["dark", "light"] as const) {
				await browser.colorScheme(scheme);
				await rest(500);
				faults.push(...(await browser.evaluate<string[]>(DIM_TEXTS)).map((each) => `${at} ${scheme}: ${each}`));
			}
		}
		assert.deepEqual([...new Set(faults)], []);
		await rest(600);
		await p.talk(0);
		await browser.wait(`${through} === "0.3"`);
		await p.preferences();
		assert.equal(await browser.evaluate(shown), "30");
		await p.slide(0);
		await browser.wait(
			`${WORN} === "solid" && document.querySelector("[data-glass-eases]").disabled === true || ${WORN} === "solid" && document.querySelector("[data-glass-eases]").getAttribute("aria-disabled") === "true"`,
		);
		await p.slide(15);
		await browser.wait(`${WORN} === "lens"`);
	} finally {
		await p.end();
	}
});

it("follows the person's setting and the system's", { skip: BROWSER_SKIP }, async () => {
	const p = await dressed({ plugins: [GLASS], post: false, flock: [] });
	const { browser } = p;
	const behind = `getComputedStyle(document.querySelector("[data-composer]")).backdropFilter`;
	const window = `getComputedStyle(document.querySelector("[role=dialog]")).backdropFilter`;
	try {
		await p.talk(1);
		// It may have gone firm already: the machine that tests is a slow one.
		await p.preferences();
		await p.eases(false);
		await browser.wait(`${WORN} === "lens" && ${behind}.includes("url(")`);
		for (const [name, value] of [
			["prefers-reduced-transparency", "reduce"],
			["prefers-contrast", "more"],
		] as const) {
			await asks(browser, { [name]: value });
			await browser.wait(`${WORN} === "solid" && ${behind} === "none"`);
			await browser.wait(`document.querySelector("[data-glass-through]").disabled`);
			await asks(browser, {});
			await browser.wait(`${WORN} === "lens"`);
		}
		await browser.wait(`${window}.includes("url(")`);
		await p.slide(0);
		await browser.wait(`${window} === "none"`);
		await browser.wait(`${WORN} === "solid"`);
	} finally {
		await p.end();
	}
});

it(
	"Automatic gives way where scrolling stays slow, not for a jerk, and comes back",
	{ skip: BROWSER_SKIP },
	async () => {
		const p = await dressed({ plugins: [GLASS], post: false, flock: [] });
		const { browser } = p;
		/** Short flicks, as a hand does, with a rest after each: up and down the chat, for so many frames. */
		const flicks = async (times: number) => {
			for (let n = 0; n < times; n += 1) {
				await browser.evaluate(`new Promise((done) => {
				const chat = document.querySelector("[data-transcript-scroller]");
				const until = performance.now() + 420;
				let way = -24;
				const step = () => {
					const was = chat.scrollTop;
					chat.scrollTop += way;
					if (chat.scrollTop === was) way = -way;
					performance.now() < until ? requestAnimationFrame(step) : done(true);
				};
				step();
			})`);
				await rest(900);
			}
		};
		try {
			await p.talk(3);
			await browser.wait(`${WORN} === "lens"`);
			await browser.evaluate(`void (() => {
			const busy = (ms) => { for (const end = performance.now() + ms; performance.now() < end; ); };
			window.jerk = 0;
			window.slow = false;
			document.addEventListener("scroll", () => {
				if (window.jerk > 0) busy(window.jerk);
				window.jerk = 0;
				if (window.slow && ${WORN} !== "still") busy(80);
			}, { capture: true });
		})()`);
			await browser.evaluate(`void (window.jerk = 400)`);
			await flicks(2);
			assert.equal(await browser.evaluate(WORN), "lens");
			await browser.evaluate(`void (window.slow = true)`);
			await flicks(9);
			assert.equal(await browser.evaluate(WORN), "still");
			await browser.evaluate(`void (window.slow = false)`);
			await rest(21_000);
			assert.notEqual(await browser.evaluate(WORN), "still");
		} finally {
			await p.end();
		}
	},
);
