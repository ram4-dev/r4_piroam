// How the height of the owner's chat is shared out, the same in any window. What is fixed of a card keeps its size, its
// buttons above all; the rest of it is in a `Scroll`, that takes what is left and is scrolled through. Nothing is
// squeezed, so nothing runs over anything else. What is seen of the piece has what the card leaves, as measured.

import { type ReactNode, type RefObject, useLayoutEffect, useRef, useState } from "react";
import styles from "./you.module.css";

/**
 * What of a card may be longer than its room: by a finger, a wheel or the keyboard (`scrollOn`) one gets to the end of it.
 * `data-scrolls`, while there is more than is seen: only then is a finger that goes up or down its own.
 */
export function Scroll({ className, children }: { readonly className?: string; readonly children: ReactNode }) {
	const box = useRef<HTMLDivElement>(null);
	const inside = useRef<HTMLDivElement>(null);
	useLayoutEffect(() => {
		const [room, content] = [box.current, inside.current];
		if (room === null || content === null) return;
		const measure = () => {
			const scrolls = hasMore(room);
			room.toggleAttribute("data-scrolls", scrolls);
			// For who goes about with the Tab key.
			if (scrolls) room.tabIndex = 0;
			else room.removeAttribute("tabindex");
		};
		measure();
		const sized = new ResizeObserver(measure);
		for (const each of [room, content]) sized.observe(each);
		return () => sized.disconnect();
	}, []);
	return (
		<div className={`${styles.scroll} ${className ?? ""}`} data-you-scroll="" ref={box}>
			<div className={styles.inside} ref={inside}>
				{children}
			</div>
		</div>
	);
}

/** Lower than this, nothing can be told of what is seen (px); its styles hide it so too, as it goes by. */
const SEEN = 60;

/** A pixel is what rounding makes of nothing. */
const hasMore = ({ scrollHeight, clientHeight }: HTMLElement) => scrollHeight > clientHeight + 1;

/** Scrolls what there is to of `cards`, down the first and then the next, and up the other way; whether it did. */
export function scrollOn(
	cards: readonly (ParentNode | null | undefined)[],
	by: 1 | -1,
	{ page, still }: { readonly page: boolean; readonly still: boolean },
): boolean {
	const all = cards.flatMap((card) => [...(card?.querySelectorAll<HTMLElement>("[data-you-scroll]") ?? [])]);
	const next = (by === 1 ? all : all.toReversed()).find((each) =>
		by === 1 ? each.scrollTop + each.clientHeight < each.scrollHeight - 1 : each.scrollTop > 0,
	);
	next?.scrollBy({ top: by * (page ? next.clientHeight * 0.85 : 64), behavior: still ? "instant" : "smooth" });
	return next !== undefined;
}

/**
 * Tells the styles, on what holds them all, what they share out: `--head`, how far down the top goes; `--around`, all
 * there is from the lid of the glass to the foot of the window but the words; `--said`, how tall those are now. Whether
 * what is seen of the piece is left with no room: then it goes among its words, and is scrolled to as they are.
 */
export function useShares(foot: RefObject<HTMLElement | null>, front: string): boolean {
	const [isTight, setTight] = useState(false);
	// biome-ignore lint/correctness/useExhaustiveDependencies: `front`: each piece has its words.
	useLayoutEffect(() => {
		const glass = foot.current;
		const all = glass?.parentElement;
		const top = all?.querySelector<HTMLElement>("[data-you-top]");
		const pane = glass?.querySelector<HTMLElement>("[data-you-pane]");
		const words = pane?.querySelector<HTMLElement>("[data-you-words]");
		if (glass == null || all == null || top == null || pane == null || words == null) return;
		const measure = () => {
			// What was refused stays until something is done about it: it is part of the lid.
			const lid = glass.querySelector<HTMLElement>("[data-you-refused]") ?? pane;
			const over = glass.offsetTop + lid.offsetTop;
			all.style.setProperty("--head", `${top.offsetTop + top.offsetHeight}px`);
			all.style.setProperty("--around", `${all.clientHeight - over - words.offsetHeight}px`);
			all.style.setProperty("--said", `${words.offsetHeight}px`);
			// Among the words they are taller, and it has less room yet: it doesn't go back and forth.
			const medium = all.querySelector<HTMLElement>("[data-you-slide]:not([inert]) [data-you-medium]");
			setTight(medium !== null && medium.clientHeight < SEEN);
		};
		measure();
		const sized = new ResizeObserver(measure);
		for (const each of [all, top, glass, pane, words]) sized.observe(each);
		return () => sized.disconnect();
	}, [foot, front]);
	return isTight;
}
