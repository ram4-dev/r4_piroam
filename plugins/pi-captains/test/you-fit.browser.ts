// The rule of every card, in any window: what has no room is scrolled through, and nothing else gives. Not of a list of
// cases: windows and pieces are taken by chance, just opened and after something was written, with the field behind or a
// color. YOU_SEED: those of another run, as it said. YOU_ROUNDS: how many windows. YOU_BESIDE: the folders of the looks to
// have beside, by ":".
import assert from "node:assert/strict";
import { join } from "node:path";
import { it } from "node:test";
import { until } from "@earendil-works/pi-roam/v1";
import { BROWSER_SKIP, SHOTS, within } from "@earendil-works/pi-roam/v1/testing";
import { KINDS } from "../you-pieces.ts";
import { type AnyPiece, anyPiece, anyReply, anySaid, between, type Chance, chanceOf, oneOf } from "./you-any.ts";
import { front, inFront, LINK, link, pause, type YouPage, youPage } from "./you-page.ts";
import { unread, wrongIn } from "./you-read.ts";

const beside = (process.env.YOU_BESIDE ?? "").split(":").filter(Boolean);
const SEED = Number(process.env.YOU_SEED ?? Math.floor(Math.random() * 1e6));
const ROUNDS = Number(process.env.YOU_ROUNDS ?? 6);
/** How many are there at first, and how many come with each window: what was seen doesn't come again. */
const PIECES = 6;
const MORE = 4;

/** From the lowest and narrowest that is looked after to the largest. */
const WINDOWS = {
	"a computer": { width: [768, 3440], height: [640, 1440], phone: false },
	"a phone": { width: [360, 430], height: [568, 932], phone: true },
} as const;
type Kind = keyof typeof WINDOWS;
function anyWindow(chance: Chance, kind: Kind) {
	const { width, height, phone } = WINDOWS[kind];
	// The small ones are the hard ones: half of them.
	const upTo = ([least, most]: readonly [number, number]) =>
		between(chance, least, chance() < 0.5 ? least + Math.round((most - least) / 5) : most);
	return { width: upTo(width), height: upTo(height), phone };
}

async function show(page: YouPage, { isGone, ...piece }: AnyPiece): Promise<void> {
	if (isGone) await page.lead((you, ctx) => you.show({ piece, kept: [] }, ctx));
	else await page.show(piece);
}

for (const kind of ["a computer", "a phone"] as const)
	for (const back of ["live", "color"] as const)
		it(`keeps its rule in any window of ${kind}, ${back}`, { skip: BROWSER_SKIP, timeout: 400_000 }, async (test) => {
			const seed = SEED + (kind === "a phone" ? 1 : 0) + (back === "color" ? 2 : 0);
			test.diagnostic(`YOU_SEED=${SEED}`);
			const chance = chanceOf(seed);
			const page = await youPage({ viewport: anyWindow(chance, kind), beside });
			const { browser } = page;
			const wrong: string[] = [];
			try {
				await browser.call("Page.addScriptToEvaluateOnNewDocument", { source: LINK });
				await page.visit();
				if (back === "color") await browser.click("[data-you-back-is=color]");
				const pieces: AnyPiece[] = [];
				const gone = new Set<string>();
				const kinds = KINDS.map((each) => ({ each, at: chance() }))
					.toSorted((a, b) => a.at - b.at)
					.map(({ each }) => each);
				const more = async (count: number) => {
					for (let each = 0; each < count; each += 1) {
						// One of each kind before the second of any.
						const piece = anyPiece(chance, `p${pieces.length}`, kinds[pieces.length % kinds.length]);
						pieces.push(piece);
						await show(page, piece);
					}
				};
				await more(PIECES);
				const check = async (when: string, { width, height }: { width: number; height: number }) => {
					const id = await inView(page);
					// The end is no piece, nor is one that is gone.
					if (id === "" || gone.has(id)) return;
					const where = `${width}x${height}, ${when}, ${JSON.stringify(pieces.find((piece) => piece.id === id) ?? { id }).replaceAll(/"path":"[^"]*",?/g, "")}`;
					const all = [...(await wrongIn(browser))];
					if (chance() < 0.3) {
						const scheme = oneOf(chance, ["light", "dark"] as const);
						await browser.colorScheme(scheme);
						all.push(
							...(await unread(browser, join(SHOTS, "fit-behind.png"))).map((each) => `${scheme}, ${each}`),
						);
					}
					// It was going, or another came in its place, as it was looked at.
					if ((await inView(page)) !== id) return;
					// Sideways, from anywhere on it, it is the next or the one before.
					if (kind === "a phone" && chance() < 0.75) all.push(...(await sideways(page, chance)));
					if (all.length > 0) {
						wrong.push(`${where}: ${all.join(" | ")}`);
						await browser.screenshot(join(SHOTS, `fit-${seed}-${wrong.length}.png`));
					}
				};
				for (let round = 0; round < ROUNDS; round += 1) {
					let size = anyWindow(chance, kind);
					await browser.size(size);
					await more(MORE);
					await page.visit();
					// Every other time, something they wrote was refused, and says so until they do something about it.
					const isRefused = round % 2 === 1;
					if (isRefused) gone.add(await refuse(page, anySaid(chance)));
					await browser.wait(`(document.querySelector("[data-you-ground]") === null) === ${back === "color"}`);
					await check("just opened", size);
					for (let each = 0; each < 3; each += 1) {
						await turnTo(
							page,
							oneOf(
								chance,
								(await marked(page)).filter((id) => id !== "" && !gone.has(id)),
							),
						);
						await check("turned to", size);
					}
					// Something is written about it, and answered.
					const about = await inView(page);
					if (about !== "" && !gone.has(about)) {
						await write(page, `${anySaid(chance)} ${round}`);
						await check("written about", size);
						const reply = { id: `re${round}`, kind: "text", about, ...anyReply(chance) };
						await page.lead((you, ctx) => you.show({ piece: reply, kept: [] }, ctx));
						await turnTo(page, about);
						await check("answered", size);
					}
					// And the window is made another, as it is.
					size = { ...size, height: anyWindow(chance, kind).height };
					await browser.size(size);
					await check("answered, in another window", size);
					if (isRefused) {
						await browser.evaluate(`document.querySelector("[data-you-discard]")?.click()`);
						await browser.wait(`document.querySelector("[data-you-refused]") === null`);
					}
				}
				assert.deepEqual(wrong, [], `YOU_SEED=${SEED}`);
			} finally {
				await page.close();
			}
		});

/** The piece in front; "" the end. While the page has its link again there is none for a moment. */
async function inView({ browser }: YouPage): Promise<string> {
	await browser.wait(`document.querySelector("[data-you=ready] [data-you-pane]") !== null`);
	return front(browser);
}

/** Those one can turn to from the one in front, in their order; "" the end. */
const marked = ({ browser }: YouPage) =>
	browser.evaluate<string[]>(`[...document.querySelectorAll("[data-you-mark]")].map((mark) => mark.dataset.youMark)`);

/** What they write about the piece in front is refused: it is gone by the time that gets there. Which it was. */
async function refuse(page: YouPage, text: string): Promise<string> {
	const { browser } = page;
	const id = await inView(page);
	if (id === "") return id;
	await link(browser, "cut");
	await browser.type("[data-you-text]", text);
	await browser.click("[data-you-send]");
	await browser.wait(`document.querySelector("[data-you-outbox]") !== null`);
	await page.lead((you, ctx) => you.drop({ id }, ctx));
	await link(browser, "back");
	await browser.wait(`document.querySelector("[data-you-refused]") !== null`);
	await browser.wait(`document.querySelector("[data-you-notice]") === null`);
	// It stays in front until they go to another.
	const other = (await marked(page)).find((each) => each !== id);
	if (other !== undefined) await turnTo(page, other);
	return id;
}

/** A finger goes sideways over what is seen of the piece in front, or over its card; what was wrong with that. */
async function sideways(page: YouPage, chance: Chance): Promise<readonly string[]> {
	const { browser } = page;
	const id = await inView(page);
	const ids = await marked(page);
	const at = ids.indexOf(id);
	const by = at === 0 || (at < ids.length - 1 && chance() < 0.5) ? 1 : -1;
	const on = oneOf(chance, ["what is seen", "what is seen", "its card", "what was refused"] as const);
	const box = await browser.evaluate<{ x: number; y: number; width: number; height: number } | null>(`(() => {
		const slide = document.querySelector('[data-you-slide="' + CSS.escape(${JSON.stringify(id)}) + '"]');
		const pane = document.querySelector("[data-you-pane]");
		const all = {
			"what is seen": [...slide.querySelectorAll("[data-you-solid], [data-you-picture], [data-you-compare], [data-you-gone]")].find((each) => each.checkVisibility({ visibilityProperty: true })),
			"its card": pane,
			"what was refused": document.querySelector("[data-you-refused]"),
		};
		const { x, y, width, height } = (all[${JSON.stringify(on)}] ?? pane).getBoundingClientRect();
		return { x, y, width, height };
	})()`);
	if (box === null) return [];
	const y = box.y + box.height * (0.15 + 0.7 * chance());
	// What is seen of it goes on under the glass.
	const isOn = await browser.evaluate<boolean>(
		`document.elementFromPoint(${box.x + box.width / 2}, ${y})?.closest("[data-you-slide], [data-you-pane], [data-you-refused]") != null`,
	);
	if (!isOn) return [];
	const wide = await browser.evaluate<number>("innerWidth");
	const [left, right] = [box.x + box.width * 0.12, box.x + box.width * 0.88];
	const [from, to] = by === 1 ? [right, Math.max(4, right - 260)] : [left, Math.min(wide - 4, left + 260)];
	// Askew too, up to where it would be as much down as sideways.
	const askew = oneOf(chance, [0, 0.4, 0.84, -0.4, -0.84]);
	await browser.swipe(from, y, to, y + Math.abs(to - from) * askew);
	for (let tries = 0; tries < 12; tries += 1) {
		await pause(250);
		if ((await inView(page)) === ids[at + by]) {
			// It is in front from the half of the way on: until it is there.
			await pause(700);
			return [];
		}
	}
	// Others came or went as the finger did: which is next is another.
	if ((await marked(page)).join() !== ids.join()) return [];
	return [
		`sideways (${askew}) from ${on} at ${Math.round(y)}: ${await inView(page)} is in front, not ${ids[at + by]}, from ${id}`,
	];
}

/** Writes `text` about the piece in front, as they do; until the collie has it. */
async function write({ browser, lead }: YouPage, text: string): Promise<void> {
	await browser.click("[data-you-text]");
	await browser.type("[data-you-text]", text);
	await browser.click("[data-you-send]");
	await lead((you, ctx) =>
		until(you.talk, (said) => said.some((each) => each.text === text && each.sent), within("what they wrote", ctx)),
	);
	await browser.wait(`document.querySelector("[data-you-pane] [data-you-pair]") !== null`);
}

/** To the piece `id`; false where it isn't there any more: what was seen goes, and that is known a moment later. */
async function turnTo(page: YouPage, id: string): Promise<boolean> {
	const { browser } = page;
	for (let tries = 0; tries < 20; tries += 1) {
		if (tries % 8 === 0) await browser.evaluate(`document.querySelector('[data-you-mark="${id}"]')?.click()`);
		await pause(250);
		if ((await inView(page)) === id) {
			await pause(300);
			return true;
		}
	}
	return false;
}

const LONG = {
	...{ id: "long", kind: "decision", title: "¿Le preguntamos a la tienda antes de publicar el cobro?" },
	actions: ["Publicar", "Todavía no", "Preguntarle a la tienda"],
	text: "Pasaron tres pagos de prueba y ninguno falló. Desde ahora cobra de verdad, con recibo, y se puede volver atrás hasta el lunes a las 18:30. Falta el color.",
};
const SOLD = {
	...{ id: "sold", kind: "number", title: "Vendido por mes", value: "$ 12.480.300,50" },
	series: ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto"].map((label, at) => ({
		...{ label, value: 1_250_300.5 * (at + 1) },
	})),
};
const PANE = "[data-you-pane] [data-you-scroll]";
const STAGE = "[data-you-slide=sold] [data-you-scroll]";
const scrolled = (selector: string, how: string) =>
	`(() => { const box = document.querySelector(${JSON.stringify(selector)}); return ${how}; })()`;
const AT_END = "box.scrollTop + box.clientHeight >= box.scrollHeight - 2";

it(
	"on a low phone, all there is to see or hear of a piece is there with what was refused; and one that goes askew turns",
	{
		skip: BROWSER_SKIP,
		timeout: 180_000,
	},
	async () => {
		const page = await youPage({ viewport: { width: 375, height: 600, phone: true }, beside });
		const { browser } = page;
		const all = [
			{ ...SOLD, text: LONG.text },
			{ id: "lost", kind: "trouble", title: LONG.title, text: LONG.text, value: "2 of 40" },
			{ id: "told", kind: "audio", title: LONG.title, text: LONG.text },
		];
		try {
			await browser.call("Page.addScriptToEvaluateOnNewDocument", { source: LINK });
			await page.show(LONG, ...all, { id: "note", kind: "text", text: "La agenda nueva" });
			await page.visit();
			// As much as may be and still be sideways, over one that has more to scroll and one that hasn't.
			for (const id of ["sold", "told"])
				for (const by of [1, -1]) {
					await turnTo(page, id);
					await pause(700);
					const ids = await marked(page);
					const { y, height } = await browser.box(`[data-you-slide=${id}] [data-you-solid]`);
					const from = by === 1 ? 320 : 60;
					await browser.swipe(from, y + height * 0.2, from - by * 250, y + height * 0.2 + 225);
					await inFront(browser, ids[ids.indexOf(id) + by] as string);
					await pause(700);
				}
			for (const { id } of all) {
				await turnTo(page, id);
				await write(page, `${id}: ${LONG.text}`);
				const reply = { id: "re", kind: "text", about: id, text: LONG.text };
				await page.lead((you, ctx) => you.show({ piece: reply }, ctx));
			}
			await turnTo(page, "note");
			await refuse(page, LONG.text);
			for (const [width, height] of [
				[360, 568],
				[375, 667],
			] as const) {
				await browser.size({ width, height, phone: true });
				for (const { id } of all) {
					await turnTo(page, id);
					assert.deepEqual(await wrongIn(browser), [], `${id}, ${width}x${height}`);
				}
			}
			// What is hidden isn't pressed: it is the one among the words.
			await browser.click("[data-you-within] [data-you-play]");
		} finally {
			await page.close();
		}
	},
);

it(
	"is scrolled through by a finger; and one that goes sideways, or up where all is seen, does as ever",
	{
		skip: BROWSER_SKIP,
		timeout: 90_000,
	},
	async () => {
		const page = await youPage({ viewport: { width: 360, height: 568, phone: true }, beside });
		const { browser } = page;
		try {
			await page.show(LONG, SOLD);
			await page.visit();
			await turnTo(page, "long");
			await write(page, "¿Y si la tienda está cerrada? Prefiero que lo sepan antes de que empiece a cobrar.");
			await page.lead((you, ctx) =>
				you.show(
					{
						piece: {
							id: "re",
							kind: "text",
							about: "long",
							text: "Les escribo hoy y te aviso apenas contesten.",
						},
					},
					ctx,
				),
			);
			// What was answered is what is seen, with nothing done.
			await browser.wait(scrolled(PANE, 'box.scrollTop > 0 && box.innerText.includes("Les escribo hoy")'));
			assert.deepEqual(await wrongIn(browser), []);
			const drag = async (selector: string, up: boolean) => {
				const { x, y, width, height } = await browser.box(selector);
				// Not from its very edge: there a browser takes what is around it.
				const [from, to] = up ? [y + height * 0.7, y + 4] : [y + height * 0.3, y + height - 4];
				await browser.swipe(x + width / 2, from, x + width / 2, to);
				await pause(400);
			};
			for (let each = 0; each < 6; each += 1) await drag(PANE, false);
			await browser.wait(scrolled(PANE, "box.scrollTop === 0"));
			for (let each = 0; each < 6; each += 1) await drag(PANE, true);
			await browser.wait(scrolled(PANE, AT_END));
			assert.equal(await browser.evaluate(`document.querySelector("[data-you-detail-of]")`), null);
			// Sideways, from the same place.
			const { x, y, width, height } = await browser.box(PANE);
			await browser.swipe(x + width - 20, y + height / 2, x + 20, y + height / 2 + 4);
			await inFront(browser, "sold");
			await pause(500);
			await browser.size({ width: 360, height: 420, phone: true });
			await browser.wait(scrolled(STAGE, "box.hasAttribute('data-scrolls')"));
			for (let each = 0; each < 6; each += 1) await drag(STAGE, true);
			assert.equal(await front(browser), "sold");
			await browser.wait(scrolled(STAGE, AT_END));
			// All of its words are seen: up is their detail.
			await browser.size({ width: 360, height: 844, phone: true });
			await pause(500);
			const pane = await browser.box("[data-you-pane]");
			await browser.swipe(180, pane.y + pane.height - 12, 180, pane.y - 160);
			await browser.wait('document.querySelector("[data-you-detail-of=sold]") !== null');
		} finally {
			await page.close();
		}
	},
);

it("is scrolled through by the wheel and by the keyboard", { skip: BROWSER_SKIP, timeout: 90_000 }, async () => {
	const page = await youPage({ viewport: { width: 768, height: 640, phone: false }, beside });
	const { browser } = page;
	const press = async (key: string) => {
		for (const type of ["keyDown", "keyUp"]) await browser.call("Input.dispatchKeyEvent", { type, key });
		await pause(350);
	};
	try {
		await page.show(LONG, SOLD);
		await page.visit();
		await turnTo(page, "long");
		await write(page, [1, 2, 3, 4, 5].map((nth) => `${nth}. ${LONG.text}`).join(" "));
		await browser.wait(scrolled(PANE, "box.hasAttribute('data-scrolls') && box.scrollTop > 0"));
		await browser.evaluate("document.activeElement.blur()");
		for (let each = 0; each < 8; each += 1) await press("PageUp");
		await browser.wait(scrolled(PANE, "box.scrollTop === 0"));
		await press("ArrowDown");
		await browser.wait(scrolled(PANE, "box.scrollTop > 20"));
		for (let each = 0; each < 8; each += 1) await press("PageDown");
		await browser.wait(scrolled(PANE, AT_END));
		// Up, and once there is no more, its detail.
		for (let each = 0; each < 40; each += 1) {
			if (await browser.evaluate(scrolled(PANE, "box.scrollTop === 0"))) break;
			await press("ArrowUp");
		}
		assert.equal(await browser.evaluate(`document.querySelector("[data-you-detail-of]")`), null);
		const { x, y, width, height } = await browser.box(PANE);
		const wheel = { type: "mouseWheel", x: x + width / 2, y: y + height / 2, deltaX: 0, deltaY: 2_000 };
		await browser.call("Input.dispatchMouseEvent", wheel);
		await browser.wait(scrolled(PANE, AT_END));
		await browser.call("Input.dispatchMouseEvent", { ...wheel, deltaY: -2_000 });
		await browser.wait(scrolled(PANE, "box.scrollTop === 0"));
		await press("ArrowUp");
		await browser.wait('document.querySelector("[data-you-detail-of=long]") !== null');
	} finally {
		await page.close();
	}
});
