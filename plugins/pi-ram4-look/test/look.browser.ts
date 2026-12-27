// RAM4's look in a real browser: its colors in both themes, its logo, the mini at work. PI_ROAM_SHOTS: where the
// pictures go. Run: npm run test:browser (needs a Chromium).
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { type Ctx, BACKGROUND_CONTEXT as context, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	BROWSER_SKIP,
	callAnswer,
	DESKTOP,
	ids,
	openPage,
	owner,
	PHONE,
	SHOTS,
	TEST_MODEL_PROVIDER,
	testModelProvider,
	type Viewport,
} from "@earendil-works/pi-roam/v1/testing";

import { COLORS, PALETTES, PI_COLORS } from "../palettes.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const FIELD = "[data-composer-field] [contenteditable]";
/** Without its sheet the page is Pi's own, and a wait for the look's colors has no end. */
const FAILED = `document.querySelectorAll("[data-plugins-chip=failed]").length`;
const ANSWER = `## Se cayó la búsqueda

Ya la estoy levantando. El problema está en \`search.ts\`, y [acá está el detalle](https://ram4.dev).

1. Bajó de **900 a 120 ms**.
2. Falta un test.

\`\`\`ts
// juntando todo
export async function deploy(name: string) {
	const services = await collect({ name, retries: 4 });
	return services.length > 0 ? "listo" : "se rompió";
}
\`\`\`
`;

async function start(viewport: Viewport, ...beside: string[]) {
	await mkdir(SHOTS, { recursive: true });
	const page = await openPage({ plugins: [ROOT, TEST_MODEL_PROVIDER, ...beside], as: owner, viewport }, context);
	const { browser } = page;
	const pi = await page.server.host.root(
		async (ctx: Ctx<PiRoamPrincipal>) => (await ctx.get(Things, {})).pi({}, ctx),
		context,
	);
	const provider = await testModelProvider(
		page.server,
		{ workspace: pi, by: page.as, script: [callAnswer("bash", { command: "sleep 6" }), ANSWER] },
		context,
	);
	const session = await page.server.host.root(async (ctx: Ctx<PiRoamPrincipal>) => {
		const things = await ctx.get(Things, {});
		const input = { model: { provider, model: ids.model("faux-1"), thinking: "off" } };
		const by = { kind: "person", person: page.as.person } as const;
		return (
			await makeWorkspace(things, SessionWorkspace, { workspace: pi, name: "Buscador", input, by } as never, ctx)
		).workspace;
	}, context);
	return { ...page, session, shot: (name: string) => browser.screenshot(join(SHOTS, `${name}.png`)) };
}
/** What `property` computes to on `selector`. */
const css = (selector: string, property: string) =>
	`getComputedStyle(document.querySelector(${JSON.stringify(selector)})).getPropertyValue(${JSON.stringify(property)})`;

it("both themes, the logo and the bar", { skip: BROWSER_SKIP }, async () => {
	const page = await start(DESKTOP);
	const { browser, shot } = page;
	try {
		await page.open(`/?app=${CodingApp}`);
		await browser.wait(`document.querySelector("[data-coding-start-composer]") !== null`);
		assert.equal(await browser.evaluate(FAILED), 0, "the plugin loads");
		for (const [scheme, canvas, hex] of [
			["light", "rgb(243, 238, 255)", "#f3eeff"],
			["dark", "rgb(16, 16, 24)", "#101018"],
		] as const) {
			await browser.colorScheme(scheme);
			await browser.wait(`${css("body", "background-color")} === "${canvas}"`);
			await browser.wait(`document.head.querySelector("meta[name=theme-color]").content === "${hex}"`);
			await new Promise((done) => setTimeout(done, 1200));
			await shot(`inicio-${scheme}`);
		}
		const logo = `[data-coding-start-composer] svg[viewBox="0 0 4 4"][width="52"]`;
		assert.match(await browser.evaluate<string>(css(logo, "background-image")), /wordmark-dark/);
		assert.match(await browser.evaluate<string>(css("[data-coding-pi-mark] svg", "mask-image")), /four/);
		// Shapes and type are Pi's own, or Glass look's: this one has none.
		assert.doesNotMatch(await browser.evaluate<string>(css("body", "font-family")), /Rubik/);
	} finally {
		await page.close(context);
	}
});

it("a session: the answer, and the mini while it works", { skip: BROWSER_SKIP }, async () => {
	const page = await start(DESKTOP);
	const { browser, shot, session } = page;
	try {
		await page.open(`/at/w/${session}?app=${CodingApp}`);
		await browser.wait(`document.querySelector("${FIELD}") !== null`);
		await browser.type(FIELD, "¿Qué pasó con la búsqueda?");
		await browser.enter();
		const mini = "[data-transcript-working] [data-working]";
		await browser.wait(`document.querySelector("${mini}") !== null`);
		assert.match(await browser.evaluate<string>(css(mini, "background-image")), /^url\(/);
		assert.equal(await browser.evaluate<string>(css(mini, "inline-size")), "28px");
		await browser.wait(`document.querySelector("[data-session-mark=working] [data-ram4-mini]") !== null`);
		await new Promise((done) => setTimeout(done, 800));
		await shot("trabajando-light");
		const image = await browser.evaluate<string>(css(mini, "background-image"));
		const at = await browser.evaluate<string>(css(mini, "background-position-x"));
		await browser.wait(`${css(mini, "background-position-x")} !== "${at}"`);
		await browser.colorScheme("dark");
		await new Promise((done) => setTimeout(done, 400));
		assert.equal(await browser.evaluate(css(mini, "background-image")), image, "the mini in both themes");
		assert.equal(await browser.evaluate(css(mini, "background-color")), "rgba(0, 0, 0, 0)", "nothing behind it");
		assert.match(await browser.evaluate<string>(css(mini, "filter")), /^drop-shadow/, "a light edge on its shape");
		await shot("trabajando-dark");
		await browser.colorScheme("light");
		await browser.wait(
			`document.querySelector("pre") !== null && document.querySelector("[data-composer-stop]") === null`,
		);
		await new Promise((done) => setTimeout(done, 1500));
		await shot("sesion-light");
		await browser.colorScheme("dark");
		await new Promise((done) => setTimeout(done, 400));
		await shot("sesion-dark");
		// The mini asleep, which only subagents at rest show.
		await browser.evaluate(`(() => {
			const asleep = document.createElement("span");
			asleep.ariaHidden = "true";
			asleep.dataset.ram4Mini = "";
			document.querySelector("[data-transcript-answer-foot]").append(asleep);
		})()`);
		const asleep = "[data-transcript-answer-foot] [data-ram4-mini]";
		for (const x of ["-28px", "-56px"]) await browser.wait(`${css(asleep, "background-position-x")} === "${x}"`);
		await shot("dormido");
	} finally {
		await page.close(context);
	}
});

it("the palettes: picked in the settings, worn at once and kept", { skip: BROWSER_SKIP }, async () => {
	const page = await start(DESKTOP);
	const { browser, shot, session } = page;
	const body = css("body", "background-color");
	const rgb = (hex: string) => `rgb(${[1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16)).join(", ")})`;
	const option = (name: string) => `[data-ram4-palettes] input[value=${name}]`;
	try {
		await browser.colorScheme("dark");
		await page.open("/?modal=pi.chrome.me/preferences");
		await browser.wait(`document.querySelector("[data-ram4-palettes]") !== null`);
		assert.equal(await browser.evaluate(FAILED), 0, "the plugin loads");
		assert.equal(await browser.evaluate(`document.querySelector("${option("ram4")}").checked`), true);
		for (const name of [...PALETTES].reverse()) {
			// Asked again while Pi hasn't connected the preferences yet: it answers "try again".
			await browser.wait(`(() => {
				const { checked } = document.querySelector("${option(name)}");
				if (!checked) document.querySelector("${option(name)}").click();
				return checked;
			})()`);
			// Pi's own tokens are written in oklch: with its palette the page is on them, not on a copy.
			await browser.wait(
				name === PI_COLORS ? `${body}.startsWith("oklch")` : `${body} === "${rgb(COLORS[name].canvas[1])}"`,
			);
		}
		await shot("paletas-dark");
		await browser.colorScheme("light");
		await new Promise((done) => setTimeout(done, 400));
		await shot("paletas-light");

		await browser.evaluate(`document.querySelector("${option("brasa")}").click()`);
		await browser.wait(`${body} === "${rgb(COLORS.brasa.canvas[0])}"`);
		// Saved: a new page wears it, before its plugins' code runs and after the preference answered.
		await browser.wait(`localStorage.getItem("ram4.look.remembered-palette") === "brasa"`);
		await page.open(`/at/w/${session}?app=${CodingApp}`);
		await browser.wait(`document.querySelector("${FIELD}") !== null`);
		await new Promise((done) => setTimeout(done, 800));
		assert.equal(await browser.evaluate(body), rgb(COLORS.brasa.canvas[0]));
		assert.match(await browser.evaluate<string>(`document.querySelector("link[rel=icon]").href`), /bf330f/);
	} finally {
		await page.close(context);
	}
});

it("a phone", { skip: BROWSER_SKIP }, async () => {
	const page = await start(PHONE);
	const { browser, shot } = page;
	try {
		await page.open(`/?app=${CodingApp}`);
		await browser.wait(`document.querySelector("[data-coding-start-composer]") !== null`);
		assert.equal(await browser.evaluate(FAILED), 0, "the plugin loads");
		await new Promise((done) => setTimeout(done, 1200));
		assert.ok(await browser.evaluate("document.documentElement.scrollWidth <= innerWidth"), "nothing overflows");
		await shot("celular");
	} finally {
		await page.close(context);
	}
});

it("an app's page is the main view: the canvas, not a panel's ground", { skip: BROWSER_SKIP }, async () => {
	const page = await start(DESKTOP, join(ROOT, "../pi-mail"));
	const { browser } = page;
	try {
		await page.open(`/at/w/${page.session}?app=${CodingApp}`);
		await browser.click("[data-mail-open]");
		await browser.wait(`document.querySelector("[data-mail-add-gmail]") !== null`);
		const canvas = "--semantic-color-background-canvas";
		const [board, rail] = [css("[data-mail-board]", canvas), css("[data-coding-sidebar]", canvas)];
		assert.notEqual(await browser.evaluate(board), await browser.evaluate(rail));
		assert.equal(await browser.evaluate(board), await browser.evaluate(css(":root", canvas)));
		// Nothing of the look keeps on moving there: what waits for a page to be still would wait forever.
		await browser.settled("[data-mail-board]");
		await page.shot("app");
	} finally {
		await page.close(context);
	}
});
