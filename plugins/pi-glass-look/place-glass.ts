import type { Step } from "./budget.ts";
import { keepEnd } from "./keep-end.ts";

/** How much glass the page wears. The sheets read it (`glass.module.css`). */
export const WORN = "data-glass";
/** The height of what stands over the end of a chat. */
const DOCK = "--glass-dock";
const DOCKS = "[data-transcript] ~ * [data-main-foot]";
const CHATS = "[data-transcript-scroller]";
/** The chats seen already, on any drawing of the glass: one is put at its end only as it opens. */
const opened = new WeakSet<HTMLElement>();

/** Where the chat a dock stands over keeps its height: both the list and the dock read it. */
const conversation = (dock: HTMLElement) => dock.closest<HTMLElement>("[data-transcript] ~ *")?.parentElement;

/** Puts the glass on the page, and measures what floats over a chat as it comes. Returns what takes everything away. */
export function placeGlass(worn: Step | "solid"): () => void {
	const root = document.documentElement;
	root.setAttribute(WORN, worn);
	const docks = new Set<HTMLElement>();
	const ends = new Map<HTMLElement, () => void>();

	const measure = (dock: HTMLElement) =>
		conversation(dock)?.style.setProperty(DOCK, `${Math.round(dock.offsetHeight)}px`);
	/** In the next frame: written in this one it would size the chat again, and the browser says that it loops. */
	let measured = 0;
	const sizes = new ResizeObserver(() => {
		cancelAnimationFrame(measured);
		measured = requestAnimationFrame(() => {
			for (const dock of docks) if (dock.isConnected) measure(dock);
		});
	});
	const look = () => {
		for (const dock of docks) {
			if (dock.isConnected) continue;
			sizes.unobserve(dock);
			docks.delete(dock);
		}
		for (const dock of document.querySelectorAll<HTMLElement>(DOCKS)) {
			if (docks.has(dock)) continue;
			docks.add(dock);
			sizes.observe(dock);
			measure(dock);
		}
		for (const [chat, stop] of ends) {
			if (chat.isConnected) continue;
			stop();
			ends.delete(chat);
		}
		for (const chat of document.querySelectorAll<HTMLElement>(CHATS)) {
			if (opened.has(chat)) continue;
			opened.add(chat);
			ends.set(chat, keepEnd(chat));
		}
	};
	let asked = 0;
	const changes = new MutationObserver((all) => {
		// An answer being written changes the page at every word: only what brings or takes an element away counts.
		if (asked !== 0 || !all.some(({ addedNodes, removedNodes }) => addedNodes.length + removedNodes.length > 0))
			return;
		asked = requestAnimationFrame(() => {
			asked = 0;
			look();
		});
	});
	look();
	changes.observe(document.body, { childList: true, subtree: true });

	return () => {
		cancelAnimationFrame(asked);
		cancelAnimationFrame(measured);
		changes.disconnect();
		sizes.disconnect();
		for (const stop of ends.values()) stop();
		for (const dock of docks) conversation(dock)?.style.removeProperty(DOCK);
		root.removeAttribute(WORN);
	};
}
