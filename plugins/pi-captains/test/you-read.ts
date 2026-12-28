// Whether what the owner's chat says can be read: that nothing of it is cut or covered, and that it stands out of what is
// behind it.
import assert from "node:assert/strict";
import type { Browser } from "@earendil-works/pi-roam/v1/testing";
import { picture, type Rgb } from "./pixels.ts";

/**
 * What of the piece in front can't be read whole: a text or a bar out of what clips it or of its button, under the glass
 * or over another text; one that ends in dots; a picture too small to be told; and the glass over the top. `scrolls`: what
 * one can scroll to is no less read.
 */
const cut = (scrolls: boolean) => `(() => {
	const screen = document.querySelector("[data-you]");
	const pane = screen.querySelector("[data-you-pane]");
	const slide = screen.querySelector('[data-you-slide="' + CSS.escape(pane.dataset.youPane) + '"]');
	const glass = pane.getBoundingClientRect();
	const wrong = new Set();
	const say = (what, by, how) => by > 1 && wrong.add(what + ": " + Math.round(by) + " px " + how);
	/** What is seen of it, once it was scrolled to where that can be done. */
	const seen = (what, whole, from) => {
		let box = whole;
		for (let at = from; at !== screen.parentElement; at = at.parentElement) {
			const { overflowX, overflowY } = getComputedStyle(at);
			if (overflowX === "visible" && overflowY === "visible" && at.localName !== "button") continue;
			const clip = at.getBoundingClientRect();
			say(what, Math.max(clip.left - box.left, box.right - clip.right), "cut at a side");
			if (${scrolls} && overflowY === "auto" && at.scrollHeight > at.clientHeight) {
				say(what, clip.top - box.top - at.scrollTop, "over where one can scroll to");
				say(what, box.bottom - clip.top + at.scrollTop - at.scrollHeight, "under where one can scroll to");
				box = { ...box, top: Math.max(box.top, clip.top), bottom: Math.min(box.bottom, clip.bottom) };
				if (box.bottom - box.top < 1) return undefined;
			} else say(what, Math.max(clip.top - box.top, box.bottom - clip.bottom), "cut");
		}
		if (slide.contains(from)) say(what, box.bottom - glass.top, "under the glass");
		return box;
	};
	for (const part of [slide, pane]) {
		const texts = [];
		const walk = document.createTreeWalker(part, NodeFilter.SHOW_TEXT);
		for (let node = walk.nextNode(); node !== null; node = walk.nextNode()) {
			const of = node.parentElement;
			if (node.data.trim() === "" || !of.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
			const what = node.data.trim().slice(0, 30);
			const { fontSize, textOverflow } = getComputedStyle(of);
			if (textOverflow === "ellipsis" && of.scrollWidth > of.clientWidth) wrong.add(what + ": ends in dots");
			const range = document.createRange();
			range.selectNodeContents(node);
			for (const { left, right, top, bottom } of range.getClientRects()) {
				// As tall as its letters, and not as its font.
				const [middle, half] = [(top + bottom) / 2, parseFloat(fontSize) * 0.42];
				const box = seen(what, { left, right, top: middle - half, bottom: middle + half }, of);
				if (box === undefined) continue;
				for (const other of texts)
					if (other.node !== node && Math.min(box.right, other.right) - Math.max(box.left, other.left) > 1 && Math.min(box.bottom, other.bottom) - Math.max(box.top, other.top) > 1)
						wrong.add(what + ": over " + other.what);
				texts.push({ ...box, node, what });
			}
		}
		const bars = [...part.querySelectorAll("ol i")].map((bar) => [bar, bar.getBoundingClientRect()]);
		for (const [bar, whole] of bars) {
			const box = seen("a bar", whole, bar.parentElement);
			if (box !== undefined && texts.some((text) => Math.min(box.right, text.right) - Math.max(box.left, text.left) > 1 && Math.min(box.bottom, text.bottom) - Math.max(box.top, text.top) > 1)) wrong.add("a bar: over a text");
		}
		if (bars.length > 0 && Math.max(...bars.map(([, { width, height }]) => Math.max(width, height))) < 24) wrong.add("its bars are too small to be told apart");
	}
	for (const [box, least] of [[slide.querySelector("img, video, [data-you-gone]"), 64], ...[...pane.querySelectorAll("[data-you-thumb] > :first-child")].map((thumb) => [thumb, 40])]) {
		if (box === null) continue;
		const { width, height, top, bottom } = box.getBoundingClientRect();
		const shown = Math.min(width, slide.contains(box) ? Math.min(bottom, glass.top) - top : height);
		if (shown < least) wrong.add("a picture " + Math.round(shown) + " px large");
	}
	for (const thumb of pane.querySelectorAll("[data-you-thumb]")) {
		const [box, clip] = [thumb.getBoundingClientRect(), thumb.parentElement.getBoundingClientRect()];
		say("a small picture", box.right - clip.right, "cut at a side");
	}
	const top = screen.querySelector("[data-you-home]").getBoundingClientRect().bottom;
	say("the glass", top - glass.top, "over the top");
	const write = screen.querySelector("[data-you-write]")?.getBoundingClientRect();
	if (write !== undefined) say("the glass", glass.bottom - write.top, "over where they write");
	return [...wrong];
})()`;
export const cutIn = (browser: Browser, { scrolls = false } = {}) => browser.evaluate<readonly string[]>(cut(scrolls));

/** The texts of the chat, each with its color and where it is; and from then on, none of them drawn. */
const TEXTS = `(() => {
	const paint = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
	const rgb = (color) => { paint.clearRect(0, 0, 1, 1); paint.fillStyle = color; paint.fillRect(0, 0, 1, 1); return [...paint.getImageData(0, 0, 1, 1).data].slice(0, 3); };
	const all = [];
	const walk = document.createTreeWalker(document.querySelector("[data-you]"), NodeFilter.SHOW_TEXT);
	for (let node = walk.nextNode(); node !== null; node = walk.nextNode()) {
		const of = node.parentElement;
		if (node.data.trim() === "" || !of.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || of.closest("[inert], [aria-hidden=true], [disabled]") !== null) continue;
		const range = document.createRange();
		range.selectNodeContents(node);
		const style = getComputedStyle(of);
		const large = parseFloat(style.fontSize) >= 24 || (parseFloat(style.fontSize) >= 18.6 && Number(style.fontWeight) >= 700);
		const size = parseFloat(style.fontSize);
		for (const { x, top, bottom, width } of range.getClientRects()) {
			// As tall as its letters, and not as its font: that of a large one goes out of its card.
			const [y, height] = [(top + bottom - size) / 2, size];
			if (width > 2 && y >= 0 && y + height <= innerHeight) all.push({ text: node.data.trim().slice(0, 40), color: rgb(style.color), least: large ? 3 : 4.5, x, y, width, height });
		}
	}
	const hide = new CSSStyleSheet();
	hide.replaceSync("[data-you] * { color: transparent !important; -webkit-text-fill-color: transparent !important; transition: none !important; }");
	document.adoptedStyleSheets = [...document.adoptedStyleSheets, hide];
	return all;
})()`;
type Text = { text: string; color: Rgb; least: number; x: number; y: number; width: number; height: number };
const light = (color: Rgb): number => {
	const [r = 0, g = 0, b = 0] = color.map((each) =>
		each / 255 <= 0.04045 ? each / 255 / 12.92 : ((each / 255 + 0.055) / 1.055) ** 2.4,
	);
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** The texts that can't be read well enough over what each has behind it, pixel by pixel. */
export async function unread(browser: Browser, path: string): Promise<readonly string[]> {
	await new Promise((done) => setTimeout(done, 600));
	const texts = await browser.evaluate<readonly Text[]>(TEXTS);
	assert.ok(texts.length > 3, `${texts.length} texts`);
	await new Promise((done) => setTimeout(done, 200));
	await browser.screenshot(path);
	await browser.evaluate("void (document.adoptedStyleSheets = document.adoptedStyleSheets.slice(0, -1))");
	const { width, at } = await picture(path);
	const scale = width / (await browser.evaluate<number>("innerWidth"));
	return texts.flatMap(({ text, color, least, ...box }) => {
		let worst = 21;
		for (let y = box.y; y < box.y + box.height; y += 2)
			for (let x = box.x; x < box.x + box.width; x += 2) {
				const [a, b] = [light(color), light(at(Math.round(x * scale), Math.round(y * scale)))];
				worst = Math.min(worst, (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05));
			}
		return worst < least ? [`${text}: ${worst.toFixed(1)}`] : [];
	});
}
