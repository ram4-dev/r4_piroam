// All that a piece says is read, on a phone and on a computer of any width: every kind with short words and with the longest it may
// have, with a file that is gone too, by day and by night. YOU_BESIDE: the folders of the looks to have beside, by ":".
// YOU_FIT=all: how it stands out of what is behind, at every width.
import assert from "node:assert/strict";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BROWSER_SKIP, SHOTS } from "@earendil-works/pi-roam/v1/testing";
import { readPiece } from "../you-pieces.ts";
import { front, pause, youPage } from "./you-page.ts";
import { cutIn, unread } from "./you-read.ts";

const beside = (process.env.YOU_BESIDE ?? "").split(":").filter(Boolean);
const path = fileURLToPath(new URL("../collies/mate.webp", import.meta.url));

/** Exactly as many characters as a text may have. */
const long = (words: string, most: number) =>
	words
		.repeat(most)
		.slice(0, most - 1)
		.trimEnd()
		.padEnd(most, "o");
const TITLE = long("Internacionalización de las notificaciones ", 60);
const TEXT = long("Tres pagos de prueba pasaron y ninguno falló en la última hora ", 160);
const LABEL = (nth: number) => `${nth} ${long("Contraproducentemente azul ", 38)}`;
const three = (words: string) => [1, 2, 3].map((nth) => `${nth} ${long(words, 22)}`);
const files = (count: number, label?: (nth: number) => string) =>
	Array.from({ length: count }, (_, at) => ({ path, ...(label === undefined ? {} : { label: label(at + 1) }) }));
const bars = (count: number, label: (nth: number) => string, value: (nth: number) => number) =>
	Array.from({ length: count }, (_, at) => ({ label: label(at + 1), value: value(at + 1) }));
const days = (nth: number) => `Day ${nth}`;

const PIECES = [
	{ id: "text", kind: "text", text: "It is out." },
	{ id: "text-long", kind: "text", title: TITLE, text: TEXT },
	{ id: "job", kind: "job", title: "Agenda", stage: "stuck" },
	{ id: "job-long", kind: "job", title: TITLE, text: TEXT, stage: "stuck" },
	{ id: "decision", kind: "decision", title: "Publish?", actions: ["Yes", "No"] },
	{ id: "decision-long", kind: "decision", title: TITLE, text: TEXT, actions: three("Publicar ahora mismo ") },
	{ id: "question", kind: "question", title: "Which one?", actions: ["A", "B"] },
	{ id: "question-long", kind: "question", title: TITLE, text: TEXT, actions: three("Contraproducentemente ") },
	{ id: "choice", kind: "choice", title: "Which logo?", files: files(2, (nth) => `L${nth}`) },
	{ id: "choice-long", kind: "choice", title: TITLE, text: TEXT, files: files(4, LABEL) },
	{ id: "trouble", kind: "trouble", title: "Not sent", value: "2 of 40" },
	{ id: "trouble-long", kind: "trouble", title: TITLE, text: TEXT, value: "US$ 1.250.000,99" },
	{ id: "compare", kind: "compare", title: "Before and now", files: files(2) },
	{ id: "compare-long", kind: "compare", title: TITLE, text: TEXT, files: files(2, LABEL) },
	{ id: "images", kind: "images", title: "Screens", files: files(1) },
	{ id: "images-long", kind: "images", title: TITLE, text: TEXT, files: files(6, LABEL) },
	{ id: "audio", kind: "audio", title: "Listen", text: "It is out." },
	{ id: "audio-long", kind: "audio", title: TITLE, text: long("Tres pagos de prueba pasaron y ninguno falló ", 400) },
	{ id: "number", kind: "number", title: "Faster", value: "1.2 s", series: bars(3, days, (nth) => 60 / nth) },
	{ id: "number-money", kind: "number", title: "Sold", value: "US$ 1.250", series: bars(3, days, (nth) => 400 * nth) },
	{
		...{ id: "number-long", kind: "number", title: TITLE, text: TEXT, value: "US$ 1.250.000,99" },
		series: bars(
			8,
			(nth) => `${nth} septiembre`,
			(nth) => 1_234_567.89 * nth,
		),
	},
	{ id: "number-wide", kind: "number", title: "Wide", value: "MMMMMMMMMMMMMMMM", series: bars(2, days, (nth) => nth) },
	{ id: "try", kind: "try", title: "Try it", url: "https://example.com", actions: ["Open"] },
	{
		...{ id: "try-long", kind: "try", title: TITLE, text: TEXT, url: "https://example.com" },
		actions: [long("Contraproducentemente ", 24)],
	},
	// Their files made room for others.
	{ id: "gone-choice", kind: "choice", title: "Which logo?", files: files(2, (nth) => `L${nth}`) },
	{ id: "gone-compare", kind: "compare", title: "Before and now", files: files(2) },
	{ id: "gone-images", kind: "images", title: "Screens", files: files(2) },
	{ id: "gone-video", kind: "video", title: "How it goes", files: files(1) },
];

/** What of any piece can't be read, `width` wide; `back`: with the field behind, or the color of each piece. */
async function unsaid(width: number, back: "live" | "color"): Promise<readonly string[]> {
	const phone = width < 768;
	// As low as that of a small phone or a laptop, and as a common one.
	const heights = phone ? ([664, 844] as const) : ([720, 1080] as const);
	const page = await youPage({ viewport: { width, height: heights[1], phone }, beside });
	const { browser } = page;
	try {
		if (back === "color") {
			await page.visit();
			await browser.click("[data-you-back-is=color]");
		}
		for (const given of PIECES) {
			const read = readPiece(given);
			assert.ok("piece" in read, `${given.id}: ${"wrong" in read ? read.wrong.join("; ") : ""}`);
			const { piece } = read;
			if (given.id.startsWith("gone-")) await page.lead((you, ctx) => you.show({ piece, kept: [] }, ctx));
			else await page.show(given);
		}
		await page.visit();
		assert.equal(await browser.evaluate(`document.querySelector("[data-you-ground]") === null`), back === "color");
		const wrong: string[] = [];
		const left = new Set(PIECES.map(({ id }) => id));
		// How it stands out is the same at any width.
		const reads = width === 1280 || process.env.YOU_FIT === "all";
		for (let id = await front(browser); id !== ""; id = await front(browser)) {
			left.delete(id);
			for (const height of heights) {
				await browser.size({ width, height, phone });
				await pause(450);
				for (const each of await cutIn(browser)) wrong.push(`${id}, ${height} high: ${each}`);
			}
			for (const scheme of reads ? (["light", "dark"] as const) : []) {
				await browser.colorScheme(scheme);
				const name = `fit-${beside.length === 0 ? "pi" : "looks"}-${width}-${back}-${id}-${scheme}`;
				await browser.screenshot(join(SHOTS, `${name}.png`));
				for (const each of await unread(browser, join(SHOTS, `${name}-behind.png`)))
					wrong.push(`${id}, ${scheme}: ${each}`);
			}
			await browser.colorScheme("light");
			await browser.evaluate(
				`document.querySelector("[data-you-mark][aria-current=true]").nextElementSibling.click()`,
			);
			await browser.wait(`document.querySelector("[data-you-pane]").dataset.youPane !== ${JSON.stringify(id)}`);
		}
		return [...wrong, ...Array.from(left, (id) => `${id}: never in front`)];
	} finally {
		await page.close();
	}
}

const SCREENS = [
	[390, "live"],
	[768, "live"],
	[1280, "live"],
	[1280, "color"],
	[1920, "live"],
	[3440, "live"],
] as const;
for (const [width, back] of SCREENS)
	it(`says all of every piece, ${width} wide, ${back}`, { skip: BROWSER_SKIP, timeout: 280_000 }, async () => {
		assert.deepEqual(await unsaid(width, back), []);
	});
