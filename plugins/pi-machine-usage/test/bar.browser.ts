// The title bar's machines, their list and a machine's detail in a real browser. PI_ROAM_SHOTS: where the pictures go.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, type Static } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { MyPreferences, type PreferenceKey } from "@earendil-works/pi-roam/v1/preferences";
import {
	BROWSER_SKIP,
	DESKTOP,
	openPage,
	owner,
	PHONE,
	SHOTS,
	type Viewport,
} from "@earendil-works/pi-roam/v1/testing";
import { type Figures, shared } from "./machines/contract.ts";
import { asPerson, eventually, MACHINES, machine, piOf, ROOT } from "./world.ts";

const LOOK = fileURLToPath(new URL("../../pi-ram4-look/", import.meta.url));
const HOUR = 3_600_000;
const BAR = "[data-title-bar] [data-machines-bar]";
const LIST = "[data-machines-list]";
const DETAIL = "[data-machine-detail]";
const row = (id: string) => `[data-machine="${id}"]`;
const count = (selector: string) => `document.querySelectorAll(${JSON.stringify(selector)}).length`;
const text = (selector: string) => `(document.querySelector(${JSON.stringify(selector)})?.textContent ?? "")`;
const label = (selector: string) => `document.querySelector(${JSON.stringify(selector)}).ariaLabel`;
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** A machine at work: its CPU goes up and down by the time of day. */
const busy =
	(base: number, wide: number, figures: Omit<Figures, "cpu">) =>
	(at: number): Figures => {
		const x = at / 60_000;
		const wave = Math.sin(x / 3 + base) + Math.sin(x * 1.7) * 0.5 + Math.sin(x * 7.3 + base) * 0.4;
		const left = figures.left * (1 + 0.12 * Math.sin(x / 9 + base));
		return { ...figures, left, cpu: Math.round(Math.max(1, Math.min(100, base + wide * wave))) };
	};
const SMALL = { memory: 7_800, disk: 74_000 };

/** A Pi with six machines and an hour behind them. */
async function start(viewport: Viewport, colorScheme: "light" | "dark", language = "es") {
	await mkdir(SHOTS, { recursive: true });
	const page = await openPage({ plugins: [ROOT, MACHINES, LOOK], as: owner, viewport, colorScheme }, context);
	const { server: t, browser, as: who } = page;
	const key = "pi.chrome.language" as Static<typeof PreferenceKey>;
	await t.host.root(
		async (ctx) => (await ctx.get(MyPreferences, { key })).set({ version: 1, value: language }, ctx),
		context,
		{ principal: who },
	);
	const pi = await piOf(t);
	const add = (name: string, says: Parameters<typeof machine>[4]) => machine(t, who, pi, name, says);
	const ids = {
		taller: await add("taller", busy(42, 24, { ...SMALL, left: 3_100, diskLeft: 21_000 })),
		full: await add("oficina", busy(68, 20, { ...SMALL, left: 330, diskLeft: 3_100 })),
		nube: await add(
			"servidor-de-pruebas-largo",
			busy(12, 7, { memory: 11_900, left: 8_400, disk: 190_000, diskLeft: 120_000 }),
		),
		off: await add("notebook", "off"),
	};
	// An hour goes by in a few seconds, with nobody at the page yet.
	const real = Date.now;
	let shift = -HOUR;
	Date.now = () => real() + shift;
	shared().hurry = true;
	const warp = setInterval(() => {
		shift = Math.min(0, shift + 10_000);
	}, 10);
	try {
		await asPerson(t, who, pi, async (usage, ctx) => {
			const watch = await usage.machines.watch(ctx);
			watch.start(async () => undefined);
			await eventually("the hour", () => shift === 0, 60);
			// Off for as long as the hour, as far as this Pi knows.
			await eventually("the machine that is off", () => watch.value.length > 0);
			await watch.stop();
		});
	} finally {
		clearInterval(warp);
		shared().hurry = false;
		Date.now = real;
	}
	return {
		...{ page, browser, t, ids, who, pi },
		shot: (name: string) => browser.screenshot(join(SHOTS, `${name}.png`)),
		close: () => page.close(context),
	};
}
type World = Awaited<ReturnType<typeof start>>;
/** The list open, with all the figures it will have. */
const opened = async ({ browser, ids }: World, off = "sin conexión desde") => {
	await browser.wait(`${count(BAR)} === 1`);
	if ((await browser.evaluate(count(LIST))) === 0) await browser.click(BAR);
	await browser.wait(
		`${text(row(ids.taller))}.includes("%") && ${text(row(ids.off))}.includes(${JSON.stringify(off)}) && ${count(`${row(ids.full)} svg`)} >= 3`,
	);
};
/** Whether nothing in `selector` is wider than its room. */
const fits = (selector: string) =>
	`[...document.querySelectorAll(${JSON.stringify(selector)})].every((each) => each.scrollWidth <= each.clientWidth + 1)`;
const running = (id: MachineId) => shared().running.get(id) ?? 0;

it("a desktop, dark: the bar, the list, and what is measured", { skip: BROWSER_SKIP }, async () => {
	const world = await start(DESKTOP, "dark");
	const { page, browser, ids, shot, close } = world;
	try {
		await page.open(`/?app=${CodingApp}`);
		await browser.wait(`document.querySelector("${BAR}")?.dataset.machinesBar === "short"`);
		assert.match(
			await browser.evaluate<string>(label(BAR)),
			/^Máquinas\..*oficina: CPU \d+%, memoria \d+% en uso\. Poca memoria: quedan \d+ MB.*taller: CPU/,
			"the button says it all without being opened",
		);
		assert.equal(await browser.evaluate(count(`${BAR} [data-of]`)), 2 * 5, "a pair of columns for each machine");
		assert.equal(
			await browser.evaluate(count("[data-coding-rail] [data-machine-usage]")),
			0,
			"nothing in the sidebar",
		);
		await shot("escritorio-oscuro-barra");
		await opened(world);
		assert.match(
			await browser.evaluate<string>(label(row(ids.taller))),
			/^taller: CPU \d+%, memoria \d+% en uso\. CPU en los últimos 10 minutos: entre \d+% y \d+%$/,
		);
		assert.match(
			await browser.evaluate<string>(text(row(ids.full))),
			/Poca memoria: quedan \d+ MB.*Poco disco: quedan 3 GB/,
		);
		assert.equal(await browser.evaluate(count(`${row(ids.off)} svg`)), 0);
		assert.doesNotMatch(await browser.evaluate<string>(text(row(ids.off))), /%/, "no figure of one that is off");
		assert.ok(await browser.evaluate(fits(`${LIST}, ${LIST} *:not(svg, svg *, [class*=name])`)));
		await pause(400);
		await shot("escritorio-oscuro-lista");
		// A figure that changes draws the bar's own piece and the list, and nothing else of the page.
		await browser.evaluate(`(() => {
			window.changed = new Set();
			new MutationObserver((all) => all.forEach(({ target }) => {
				const at = target.nodeType === 1 ? target : target.parentElement;
				window.changed.add(at.closest("${LIST}, ${BAR}") ? "machines" : at.outerHTML.slice(0, 120));
			})).observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
		})()`);
		await pause(8_000);
		assert.deepEqual(await browser.evaluate("[...window.changed]"), ["machines"]);

		// By the keyboard: the detail, and back.
		await browser.evaluate(`document.querySelector('${row(ids.taller)}').focus()`);
		await browser.enter();
		await browser.wait(`${count(`${DETAIL} [role=img]`)} === 2 && ${text(DETAIL)}.includes("promedio")`);
		await browser.wait(`${text(DETAIL)}.includes("Sesiones trabajando acáninguna")`);
		assert.match(
			await browser.evaluate<string>(label(`${DETAIL} [role=img]`)),
			/^CPU en la última hora: \d+% de promedio, \d+% como máximo/,
		);
		await pause(600);
		await shot("escritorio-oscuro-detalle");
		// Its corners are the theme's: with every one of the theme's square, none here is round but what is so by what it is.
		assert.equal(
			await browser.evaluate(`(() => {
				const root = document.documentElement.style;
				const sizes = [100, 200, 300].map((size) => "--primitive-dimension-radius-" + size);
				for (const size of sizes) root.setProperty(size, "0px", "important");
				const round = [...document.querySelectorAll("${DETAIL} *, ${BAR}")].filter((each) => {
					const radius = Number.parseFloat(getComputedStyle(each).borderTopLeftRadius);
					return radius > 0 && radius < Math.min(each.offsetWidth, each.offsetHeight) / 2;
				});
				for (const size of sizes) root.removeProperty(size);
				return round.map((each) => each.outerHTML.slice(0, 80)).join();
			})()`),
			"",
			"every corner is the theme's",
		);
		await browser.escape();
		await browser.wait(`${count(DETAIL)} === 0`);
		assert.ok(await browser.evaluate(`document.activeElement === document.querySelector("${BAR}")`));

		await opened(world);
		await browser.evaluate(`document.querySelector('${row(ids.full)}').click()`);
		await browser.wait(`${text(DETAIL)}.includes("promedio")`);
		await pause(600);
		await shot("escritorio-oscuro-detalle-problema");
		await browser.back();
		await browser.wait(`${count(DETAIL)} === 0`);

		// By the pointer alone it opens and goes.
		assert.equal(running(ids.taller), 1);
		const { x, y, width, height } = await browser.box(BAR);
		const point = (at: number, to: number) =>
			browser.call("Input.dispatchMouseEvent", { type: "mouseMoved", x: at, y: to });
		await point(400, 500);
		await pause(300);
		await point(x + width / 2, y + height / 2);
		await browser.wait(`${count(LIST)} === 1`);
		await point(400, 500);
		await browser.wait(`${count(LIST)} === 0`);
		await opened(world);
		// Behind another tab nothing runs on the machines.
		await browser.evaluate(`(() => {
			Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
			document.dispatchEvent(new Event("visibilitychange"));
		})()`);
		await eventually("hidden, it stops", () => running(ids.taller) === 0);
		assert.doesNotMatch(await browser.evaluate<string>(text(row(ids.taller))), /%/, "no old figure as of now");
		await browser.evaluate(`(() => {
			delete document.visibilityState;
			document.dispatchEvent(new Event("visibilitychange"));
		})()`);
		await opened(world);
		assert.deepEqual(browser.errors, []);
	} finally {
		await close();
	}
});

it("a desktop, light, in English", { skip: BROWSER_SKIP }, async () => {
	const world = await start(DESKTOP, "light", "en");
	const { page, browser, ids, shot, close } = world;
	try {
		await page.open(`/?app=${CodingApp}`);
		await opened(world, "offline since");
		await pause(400);
		await shot("escritorio-claro-lista-en");
		await browser.evaluate(`document.querySelector('${row(ids.nube)}').click()`);
		await browser.wait(`${text(DETAIL)}.includes("average")`);
		await pause(600);
		await shot("escritorio-claro-detalle-en");
		await browser.escape();
		await browser.wait(`${count(DETAIL)} === 0`);
		await opened(world, "offline since");
		await browser.evaluate(`document.querySelector('${row(ids.off)}').click()`);
		await browser.wait(`${text(DETAIL)}.includes("It doesn't answer")`);
		await browser.wait(`${text(DETAIL)}.includes("No data of the last hour yet")`);
		await pause(600);
		await shot("escritorio-claro-detalle-sin-conexion-en");
	} finally {
		await close();
	}
});

for (const [scheme, name] of [
	["dark", "oscuro"],
	["light", "claro"],
] as const)
	it(`a phone, ${scheme}: only with its list open`, { skip: BROWSER_SKIP }, async () => {
		const world = await start(PHONE, scheme);
		const { page, browser, ids, shot, close } = world;
		try {
			await page.open(`/?app=${CodingApp}`);
			await browser.wait(`${count(BAR)} === 1`);
			await eventually("the hour's look is over", () => running(ids.taller) === 0);
			await pause(2_000);
			assert.equal(running(ids.taller), 0, "the list is closed: nothing is measured");
			const bar = await browser.box(BAR);
			assert.ok(bar.width >= 44 && bar.height >= 44, "as large as a finger");
			await opened(world);
			assert.equal(running(ids.taller), 1);
			await pause(600);
			assert.ok(
				await browser.evaluate(`document.documentElement.scrollWidth <= 390 && ${fits(`${LIST}, ${LIST} button`)}`),
			);
			assert.ok((await browser.box(row(ids.taller))).height >= 44);
			await pause(600);
			await shot(`celular-${name}-lista`);
			await browser.click(row(ids.full));
			await browser.wait(`${text(DETAIL)}.includes("promedio")`);
			assert.ok(await browser.evaluate(`document.documentElement.scrollWidth <= 390 && ${fits(DETAIL)}`));
			await pause(800);
			await shot(`celular-${name}-detalle`);
		} finally {
			await close();
		}
	});
