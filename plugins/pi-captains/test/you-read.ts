// Whether what the owner's chat says can be read: that nothing of it is out of reach or covered, and that it stands out of
// what is behind it.
import assert from "node:assert/strict";
import type { Browser } from "@earendil-works/pi-roam/v1/testing";
import { picture, type Rgb } from "./pixels.ts";

/**
 * What of the piece in front breaks the rule of every card, in any window: nothing runs over anything else, nothing is
 * cut but what one can scroll to, a number is in one line, its buttons are whole and in view, and what is to be seen or
 * heard of it is there: over its words, or among them.
 */
const WRONG = `(() => {
	const screen = document.querySelector("[data-you]");
	const pane = screen.querySelector("[data-you-pane]");
	const slide = screen.querySelector('[data-you-slide="' + CSS.escape(pane.dataset.youPane) + '"]');
	const glass = pane.getBoundingClientRect();
	const wrong = new Set();
	const say = (what, by, how) => by > 1 && wrong.add(what + ": " + Math.round(by) + " px " + how);
	const isScroller = (at) => at.matches("[data-you-scroll], [data-you-words]") && at.scrollHeight > at.clientHeight + 1;
	/** What is seen of it now; undefined: nothing, it is to be scrolled to. */
	const seen = (what, whole, from) => {
		let box = whole;
		for (let at = from; at !== screen.parentElement; at = at.parentElement) {
			const { overflowX, overflowY } = getComputedStyle(at);
			if (overflowX === "visible" && overflowY === "visible" && at.localName !== "button") continue;
			const clip = at.getBoundingClientRect();
			say(what, Math.max(clip.left - box.left, box.right - clip.right), "cut at a side");
			if (isScroller(at) && overflowY === "auto") {
				say(what, clip.top - box.top - at.scrollTop, "over where one can scroll to");
				say(what, box.bottom - clip.top + at.scrollTop - at.scrollHeight, "under where one can scroll to");
				box = { ...box, top: Math.max(box.top, clip.top), bottom: Math.min(box.bottom, clip.bottom) };
				if (box.bottom - box.top < 1) return undefined;
			} else say(what, Math.max(clip.top - box.top, box.bottom - clip.bottom), "cut");
		}
		if (slide.contains(from)) say(what, box.bottom - glass.top, "under the glass");
		return box;
	};
	const over = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
	const boxOf = (element) => { const { left, right, top, bottom } = element.getBoundingClientRect(); return { left, right, top, bottom }; };
	for (const part of [slide, pane]) {
		const things = [...part.querySelectorAll("[data-you-thumb] > :first-child, [data-you-choice], [data-you-later], ol i")].filter((of) => of.checkVisibility({ visibilityProperty: true })).flatMap((of) => {
			const what = "«" + (of.dataset.youChoice ?? of.localName) + "»";
			const box = seen(what, boxOf(of), of.parentElement);
			return box === undefined ? [] : [{ ...box, of, what }];
		});
		const walk = document.createTreeWalker(part, NodeFilter.SHOW_TEXT);
		for (let node = walk.nextNode(); node !== null; node = walk.nextNode()) {
			const of = node.parentElement;
			if (node.data.trim() === "" || !of.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
			const what = node.data.trim().slice(0, 30);
			const { fontSize, textOverflow, webkitLineClamp } = getComputedStyle(of);
			if (textOverflow === "ellipsis" && of.scrollWidth > of.clientWidth) wrong.add(what + ": ends in dots");
			if (webkitLineClamp !== "none" && of.scrollHeight > of.clientHeight + 1) wrong.add(what + ": has only its first lines");
			const range = document.createRange();
			range.selectNodeContents(node);
			for (const { left, right, top, bottom } of range.getClientRects()) {
				// As tall as its letters, and not as its font.
				const [middle, half] = [(top + bottom) / 2, parseFloat(fontSize) * 0.42];
				const box = seen(what, { left, right, top: middle - half, bottom: middle + half }, of);
				if (box !== undefined) things.push({ ...box, of: node, what });
			}
		}
		for (const [at, a] of things.entries())
			for (const b of things.slice(at + 1)) if (a.of !== b.of && !a.of.contains(b.of) && !b.of.contains(a.of) && over(a, b)) wrong.add(b.what + ": over " + a.what);
	}
	for (const number of screen.querySelectorAll('[data-you-slide]:not([inert]) [data-you-figure], [data-you-pane] [data-you-value]')) {
		const range = document.createRange();
		range.selectNodeContents(number);
		if (new Set([...range.getClientRects()].map(({ top }) => Math.round(top))).size > 1) wrong.add(number.innerText + ": in more than a line");
	}
	for (const button of pane.querySelectorAll("[data-you-choice]"))
		if (button.closest("[data-many]") === null) {
			const { top, bottom, height } = button.getBoundingClientRect();
			if (top < glass.top || bottom > glass.bottom || height < (innerWidth < 768 ? 40 : 28) || button.closest("[data-you-scroll]") !== null) wrong.add("«" + button.dataset.youChoice + "»: not whole in view");
		}
	const refused = screen.querySelector("[data-you-refused]");
	const within = pane.querySelector("[data-you-within]");
	const stage = within ?? slide;
	const stands = stage.querySelector("img, video, [data-you-gone], [data-you-figure], [data-you-play]");
	const isHidden = stands === null || !stands.checkVisibility({ visibilityProperty: true });
	if (isHidden && pane.parentElement.dataset.seen !== undefined) wrong.add("nothing of it is seen");
	if (refused !== null) {
		const box = refused.getBoundingClientRect();
		say("what was refused", box.bottom - glass.top, "over the glass");
		say("what was refused", screen.querySelector("[data-you-top]").getBoundingClientRect().bottom - box.top, "over the top");
		for (const button of refused.querySelectorAll("button")) say("a button of what was refused", button.getBoundingClientRect().bottom - box.bottom, "cut");
	}
	const says = pane.querySelector("[data-you-scroll]");
	if (says !== null && isScroller(says) && says.clientHeight < 38) wrong.add("its words have " + says.clientHeight + " px");
	const bars = isHidden ? [] : [...stage.querySelectorAll("ol i")].map((bar) => bar.getBoundingClientRect());
	if (bars.length > 0 && Math.max(...bars.map(({ width, height }) => Math.max(width, height))) < 24) wrong.add("its bars are too small to be told apart");
	const picture = stage.querySelector("img, video, [data-you-gone]");
	if (picture !== null && !isHidden) {
		const { width, top, bottom } = picture.getBoundingClientRect();
		const large = Math.min(width, (within === null ? Math.min(bottom, glass.top) : bottom) - top);
		if (large < 60) wrong.add("its picture is " + Math.round(large) + " px large");
	}
	for (const thumb of pane.querySelectorAll("[data-you-thumb]")) {
		const { width, height } = thumb.firstElementChild.getBoundingClientRect();
		if (Math.min(width, height) < 40) wrong.add("a small picture is " + Math.round(Math.min(width, height)) + " px large");
	}
	say("the glass", screen.querySelector("[data-you-top]").getBoundingClientRect().bottom - glass.top, "over the top");
	const write = screen.querySelector("[data-you-write]")?.getBoundingClientRect();
	if (write !== undefined) {
		say("the glass", glass.bottom - write.top, "over where they write");
		say("where they write", write.bottom - screen.getBoundingClientRect().bottom, "out of the window");
	}
	// What is scrolled is so by a finger and by the keyboard too.
	for (const scroller of screen.querySelectorAll("[data-you-slide]:not([inert]) [data-you-scroll], [data-you-pane] [data-you-scroll]"))
		if (isScroller(scroller) && (scroller.tabIndex !== 0 || !getComputedStyle(scroller).touchAction.includes("pan-y"))) wrong.add("it doesn't say that it scrolls");
	return [...wrong];
})()`;
/** Tried for a moment: what comes in moves, and is laid out anew. */
export async function wrongIn(browser: Browser): Promise<readonly string[]> {
	for (let tries = 0; ; tries += 1) {
		await new Promise((done) => setTimeout(done, 200));
		const wrong = await browser.evaluate<readonly string[]>(WRONG);
		if (wrong.length === 0 || tries === 6) return wrong;
	}
}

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
		for (const { left, right, top, bottom } of range.getClientRects()) {
			// As tall as its letters, and not as its font: that of a large one goes out of its card.
			const box = { left, right, top: (top + bottom - size) / 2, bottom: (top + bottom + size) / 2 };
			// What is seen of it, where it is scrolled or has only its first lines.
			for (let at = of; at !== null && !at.matches("[data-you]"); at = at.parentElement) {
				if (getComputedStyle(at).overflowY === "visible") continue;
				const clip = at.getBoundingClientRect();
				box.top = Math.max(box.top, clip.top);
				box.bottom = Math.min(box.bottom, clip.bottom);
			}
			const [width, height] = [box.right - box.left, box.bottom - box.top];
			if (width > 2 && height > size / 2 && box.top >= 0 && box.bottom <= innerHeight) all.push({ text: node.data.trim().slice(0, 40), color: rgb(style.color), least: large ? 3 : 4.5, x: box.left, y: box.top, width, height });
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
