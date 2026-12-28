// The rule of every card, in any window: what has no room is scrolled through, and nothing else gives. Not of a list of
// cases: windows and pieces are taken by chance, just opened and after something was written, with the field behind or a
// color. YOU_SEED: those of another run, as it said. YOU_ROUNDS: how many windows. YOU_BESIDE: the folders of the looks to
// have beside, by ":".
import assert from "node:assert/strict";
import { join } from "node:path";
import { it } from "node:test";
import { until } from "@earendil-works/pi-roam/v1";
import { BROWSER_SKIP, SHOTS, within } from "@earendil-works/pi-roam/v1/testing";
import { type AnyPiece, anyPiece, anyReply, anySaid, between, type Chance, chanceOf, oneOf } from "./you-any.ts";
import { front, inFront, pause, type YouPage, youPage } from "./you-page.ts";
import { unread, wrongIn } from "./you-read.ts";

const beside = (process.env.YOU_BESIDE ?? "").split(":").filter(Boolean);
const SEED = Number(process.env.YOU_SEED ?? Math.floor(Math.random() * 1e6));
const ROUNDS = Number(process.env.YOU_ROUNDS ?? 6);
const PIECES = 12;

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
		it(`keeps its rule in any window of ${kind}, ${back}`, { skip: BROWSER_SKIP, timeout: 900_000 }, async (test) => {
			const seed = SEED + (kind === "a phone" ? 1 : 0) + (back === "color" ? 2 : 0);
			test.diagnostic(`YOU_SEED=${SEED}`);
			const chance = chanceOf(seed);
			const page = await youPage({ viewport: anyWindow(chance, kind), beside });
			const { browser } = page;
			const wrong: string[] = [];
			try {
				await page.visit();
				if (back === "color") await browser.click("[data-you-back-is=color]");
				const pieces = Array.from({ length: PIECES }, (_, at) => anyPiece(chance, `p${at}`));
				for (const piece of pieces) await show(page, piece);
				const check = async (when: string, { width, height }: { width: number; height: number }) => {
					const id = await browser.evaluate<string>(`document.querySelector("[data-you-pane]").dataset.youPane`);
					const where = `${width}x${height}, ${when}, ${JSON.stringify(pieces.find((piece) => piece.id === id)).replaceAll(/"path":"[^"]*",?/g, "")}`;
					const all = [...(await wrongIn(browser))];
					if (chance() < 0.3) {
						const scheme = oneOf(chance, ["light", "dark"] as const);
						await browser.colorScheme(scheme);
						all.push(
							...(await unread(browser, join(SHOTS, "fit-behind.png"))).map((each) => `${scheme}, ${each}`),
						);
					}
					if (all.length > 0) {
						wrong.push(`${where}: ${all.join(" | ")}`);
						await browser.screenshot(join(SHOTS, `fit-${seed}-${wrong.length}.png`));
					}
				};
				for (let round = 0; round < ROUNDS; round += 1) {
					let size = anyWindow(chance, kind);
					await browser.size(size);
					await page.visit();
					await browser.wait(`(document.querySelector("[data-you-ground]") === null) === ${back === "color"}`);
					await check("just opened", size);
					const ids = await browser.evaluate<string[]>(
						`[...document.querySelectorAll("[data-you-mark]")].map((mark) => mark.dataset.youMark).filter(Boolean)`,
					);
					for (let each = 0; each < 3; each += 1) {
						await turnTo(page, oneOf(chance, ids));
						await check("turned to", size);
					}
					// Something is written about it, and answered.
					const about = oneOf(chance, ids);
					await turnTo(page, about);
					await write(page, `${anySaid(chance)} ${round}`);
					await check("written about", size);
					const reply = { id: `re${round}`, kind: "text", about, ...anyReply(chance) };
					await page.lead((you, ctx) => you.show({ piece: reply, kept: [] }, ctx));
					await browser.wait(`document.querySelector("[data-you-pane] [data-you-reply]") !== null`);
					await check("answered", size);
					// And the window is made another, as it is.
					size = { ...size, height: anyWindow(chance, kind).height };
					await browser.size(size);
					await check("answered, in another window", size);
				}
				assert.deepEqual(wrong, [], `YOU_SEED=${SEED}`);
			} finally {
				await page.close();
			}
		});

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

async function turnTo({ browser }: YouPage, id: string): Promise<void> {
	await browser.evaluate(`document.querySelector("[data-you-mark=${id}]").click()`);
	await inFront(browser, id);
	await pause(500);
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
