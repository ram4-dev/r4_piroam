// Records a shot, one frame at a time: the page's clock moves a sixtieth of a second, the frame is drawn, and only then
// comes the next, however long it took. Each frame is the whole page at three times its size, so that the camera, that is
// put later (`montar.py`), comes near without stretching anything.
//   capturar.ts <plano> <carpeta> [segundos]

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import os from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { draw } from "./dibujos/dibujos.ts";
import { SHOTS, type Take } from "./planos.ts";
import { DENSITY, openSet, type Words } from "./set.ts";

// The Pi of the set is of somebody made up too: its owner is named after who runs it.
const { userInfo } = os;
os.userInfo = ((...given: []) => ({ ...userInfo(...given), username: "sofi" })) as typeof os.userInfo;
os.hostname = () => "estudio";
syncBuiltinESMExports();

const [, , name = "", to = "", only] = process.argv;
const { FONT = "", LOOK = "", TEXTOS = "", FPS = "60" } = process.env;
const shot = SHOTS[name];
if (shot === undefined) throw new Error(`Los planos son: ${Object.keys(SHOTS).join(", ")}`);
const words = JSON.parse(await readFile(TEXTOS, "utf8")) as Words;
const folder = join(to, name);
const pictures = join(to, "dibujos");
await mkdir(folder, { recursive: true });
await mkdir(pictures, { recursive: true });
await draw(words.dibujos, FONT, pictures);

const set = await openSet(words, { look: LOOK, ...shot.set?.(words) });
const { browser } = set;
try {
	await browser.call("Emulation.setLocaleOverride", { locale: words.idioma });
	await browser.call("Emulation.setUserAgentOverride", {
		userAgent: await browser.evaluate<string>("navigator.userAgent"),
		acceptLanguage: words.idioma,
	});
	await browser.call("Emulation.setDeviceMetricsOverride", {
		width: 1152,
		height: 648,
		deviceScaleFactor: DENSITY,
		mobile: false,
	});
	await browser.call("Page.addScriptToEvaluateOnNewDocument", {
		source: await readFile(fileURLToPath(new URL("reloj.js", import.meta.url)), "utf8"),
	});
	// Its caret blinks by the browser's clock, and would flicker: here it stays lit. As a sheet: the page takes no styles.
	await browser.call("Page.addScriptToEvaluateOnNewDocument", {
		source: `(() => { const sheet = new CSSStyleSheet(); sheet.replaceSync("* { caret-animation: manual !important }"); document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]; })()`,
	});

	const ms = 1000 / Number(FPS);
	const mouse = { x: 1000, y: 470, down: false, seen: false };
	const frames: object[] = [];
	const moves: { from: { x: number; y: number }; to: { x: number; y: number }; start: number; lasts: number }[] = [];
	let at = 0;
	const mouseTo = async (type: string) =>
		browser.call("Input.dispatchMouseEvent", {
			type,
			x: mouse.x,
			y: mouse.y,
			button: type === "mouseMoved" && !mouse.down ? "none" : "left",
			buttons: mouse.down ? 1 : 0,
			clickCount: type === "mouseMoved" ? 0 : 1,
		});
	const take: Take = {
		set,
		words,
		browser,
		picture: (file) => join(pictures, `${file}.png`),
		show: () => {
			mouse.seen = true;
		},
		hide: () => {
			mouse.seen = false;
		},
		move: async (to, lasts) => {
			const box = typeof to === "string" ? await browser.box(to) : undefined;
			const end =
				box === undefined
					? (to as { x: number; y: number })
					: { x: box.x + box.width / 2, y: box.y + box.height / 2 };
			moves.push({ from: { x: mouse.x, y: mouse.y }, to: end, start: at, lasts });
		},
		press: async () => {
			mouse.down = true;
			await mouseTo("mousePressed");
		},
		release: async () => {
			mouse.down = false;
			await mouseTo("mouseReleased");
		},
		type: async (text) => {
			await browser.call("Input.insertText", { text });
		},
	};
	// What it waits for in vain is seen in a picture.
	const late = setTimeout(async () => {
		await browser.screenshot(join(to, `${name}-trabado.png`));
		console.log(`${name}: no llega a empezar; mirá ${name}-trabado.png`);
		process.exit(1);
	}, 120_000);
	await shot.ready(take);
	clearTimeout(late);
	await browser.evaluate("document.fonts.ready.then(() => 1)");
	await new Promise((done) => setTimeout(done, 1_500));
	await browser.evaluate("__clock.take()");
	for (let n = 0; n < Math.round((shot.before ?? 0) * Number(FPS)); n++) await browser.evaluate(`__clock.step(${ms})`);

	const cues = [...shot.cues].sort((a, b) => a[0] - b[0]);
	const lasts = Math.min(shot.lasts, Number(only ?? shot.lasts));
	const all = Math.round((lasts * 1000) / ms);
	const began = Date.now();
	for (let n = 0; n < all; n++) {
		at = (n * ms) / 1000;
		while (cues[0] !== undefined && cues[0][0] <= at + 1e-6) await cues.shift()![1](take);
		const move = moves[0];
		if (move !== undefined) {
			const part = Math.min(1, (at - move.start) / move.lasts);
			// As a hand goes: it starts and ends slowly, on a slight curve.
			const eased = part ** 3 * (part * (part * 6 - 15) + 10);
			const [dx, dy] = [move.to.x - move.from.x, move.to.y - move.from.y];
			const bow = Math.sin(Math.PI * eased) * 0.05;
			mouse.x = move.from.x + dx * eased - dy * bow;
			mouse.y = move.from.y + dy * eased + dx * bow;
			if (part >= 1) moves.shift();
			await mouseTo("mouseMoved");
		}
		const now = await browser.evaluate<number>(`__clock.step(${ms})`);
		const [dusk, dark] = shot.night ?? [Infinity, Infinity];
		const schemes = at < dusk ? [undefined] : at < dark ? (["light", "dark"] as const) : (["dark"] as const);
		for (const scheme of schemes) {
			if (scheme !== undefined) {
				await browser.colorScheme(scheme);
				await browser.evaluate("__clock.settle()");
			}
			const { data } = (await browser.call("Page.captureScreenshot", {
				format: "jpeg",
				quality: 94,
				optimizeForSpeed: true,
			})) as { data: string };
			await writeFile(
				join(folder, `${String(n).padStart(5, "0")}${scheme === "dark" ? "-noche" : ""}.jpg`),
				Buffer.from(data, "base64"),
			);
		}
		frames.push({ n, now, x: mouse.x, y: mouse.y, down: mouse.down, seen: mouse.seen });
		if (n % 60 === 0) console.log(`${name} ${n}/${all} · ${((Date.now() - began) / 1000).toFixed(0)} s`);
	}
	await writeFile(
		join(folder, "cuadros.json"),
		JSON.stringify({ name, fps: Number(FPS), width: 1152, height: 648, density: DENSITY, frames }),
	);
	const wrong = browser.errors.filter((each) => !each.includes('reads "tracker"'));
	if (wrong.length > 0) console.log(`La página avisó:\n${wrong.join("\n").slice(0, 2_000)}`);
} finally {
	await set.close();
}
process.exit(0);
