// The pictures of the made-up app: drawn here, of nobody else's. Plain shapes, no red: that is for what waits.
import { readFile, writeFile } from "node:fs/promises";
import { Browser } from "@earendil-works/pi-roam/v1/testing";
import type { Words } from "../set.ts";

const [INK, CREAM, LEAF, LIGHT, POT, SKY, SUN] = [
	"#16211b",
	"#fbf6e9",
	"#1f7a4d",
	"#7cc48f",
	"#c98a3c",
	"#2f6fd0",
	"#f4c84f",
];
const leaf = (x: number, y: number, size: number, turn: number, color: string) =>
	`<path transform="translate(${x} ${y}) rotate(${turn}) scale(${size})" d="M0 0C-34 -22 -34 -72 0 -100C34 -72 34 -22 0 0Z" fill="${color}"/>`;
const pot = (x: number, y: number, size: number, color = POT) =>
	`<g transform="translate(${x} ${y}) scale(${size})"><path d="M-46 0H46L36 74H-36Z" fill="${color}"/><path d="M-54 -14H54V10H-54Z" fill="${INK}"/></g>`;
const ICONS = [
	`<rect width="600" height="600" fill="${LEAF}"/>${leaf(300, 520, 4.4, 0, CREAM)}<path d="M300 540V170M300 400L390 320M300 330L215 255" stroke="${LEAF}" stroke-width="20" fill="none"/>`,
	`<rect width="600" height="600" fill="${SUN}"/>${leaf(300, 312, 2.1, -48, LEAF)}${leaf(300, 312, 2.1, 48, LEAF)}${leaf(300, 312, 2.3, 0, INK)}${pot(300, 340, 2.5, CREAM)}`,
	`<rect width="600" height="600" fill="${SKY}"/><path d="M300 70C300 70 130 270 130 380A170 170 0 0 0 470 380C470 270 300 70 300 70Z" fill="${CREAM}"/>${leaf(300, 500, 1.9, 0, SKY)}`,
];
const plant = (kind: number, color: string) =>
	`<svg viewBox="0 0 200 200" width="100%" height="100%"><rect width="200" height="200" fill="${color}"/>${
		kind === 0
			? leaf(100, 122, 0.72, -52, LEAF) + leaf(100, 122, 0.72, 52, LEAF) + leaf(100, 122, 0.85, 0, LEAF)
			: [-70, -40, -14, 14, 40, 70]
					.map((turn) => leaf(100, 124, 0.86, turn, turn % 4 === 0 ? LEAF : "#2f9960"))
					.join("")
	}${pot(100, 128, 0.72)}</svg>`;

/** Each picture by its name, as a PNG in `to`. */
export async function draw(words: Words["dibujos"], font: string, to: string): Promise<void> {
	const face = (await readFile(font)).toString("base64");
	const browser = await Browser.start();
	const page = async (name: string, width: number, height: number, body: string) => {
		await browser.call("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 2, mobile: false });
		await browser.evaluate(
			`document.open(), document.write(${JSON.stringify(`<!doctype html><style>
			@font-face { font-family: Face; src: url(data:font/woff2;base64,${face}); font-weight: 100 900 }
			* { box-sizing: border-box; margin: 0 } body { font: 500 26px/1.3 Face; color: ${INK}; background: ${CREAM}; width: ${width}px; height: ${height}px; overflow: hidden }
		</style>${body}`)}), document.close(), document.fonts.load("500 26px Face").then(() => 1)`,
		);
		const { data } = (await browser.call("Page.captureScreenshot", { format: "png" })) as { data: string };
		await writeFile(`${to}/${name}.png`, Buffer.from(data, "base64"));
	};
	try {
		for (const [at, icon] of ICONS.entries())
			await page(
				`icono-${at}`,
				600,
				600,
				`<svg viewBox="0 0 600 600" width="600" height="600" style="display:block">${icon}</svg>`,
			);
		const { antes, ahora } = words;
		await page(
			"antes",
			960,
			600,
			`<div style="padding:76px 48px 0;background:#fff;height:100%">
			<div style="font-size:30px;margin-bottom:18px;color:#6b726e">${antes.titulo}</div>
			${antes.filas.map((row) => `<div style="border-top:2px solid #dfe2df;padding:19px 0;color:#6b726e">${row}</div>`).join("")}</div>`,
		);
		const card = (name: string, at: number) => `<div style="flex:1;background:#fff;border:3px solid ${INK}">
			<div style="height:190px">${plant(at, at === 0 ? LIGHT : SUN)}</div>
			<div style="display:flex;justify-content:space-between;align-items:center;padding:14px 18px;font-weight:700;font-size:30px">${name}
			<span style="background:${LEAF};color:#fff;padding:9px 18px;font-size:22px">${ahora.boton}</span></div></div>`;
		await page(
			"ahora",
			960,
			600,
			`<div style="padding:66px 48px 0;height:100%">
			<div style="font-size:52px;font-weight:800;letter-spacing:-.03em;margin-bottom:20px">${ahora.titulo}</div>
			<div style="display:flex;gap:24px">${ahora.hoy.map(card).join("")}</div>
			<div style="display:flex;gap:24px;margin-top:22px">${ahora.despues.map((row) => `<div style="flex:1;padding:16px 18px;border:3px solid #d8d0b8;color:#4c574f">${row}</div>`).join("")}</div></div>`,
		);
	} finally {
		await browser.close();
	}
}
