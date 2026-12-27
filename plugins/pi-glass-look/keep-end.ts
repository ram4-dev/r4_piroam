/*
 * A chat opens at its end. Safari from 27 on now and then leaves it some px short, with this look or without it; under
 * glass the field is over the chat's end, so the last answer's buttons would be out of reach. Until the reader moves, a
 * chat left that short is put at its end.
 */

/** When to look (ms from the start), and how short is an accident: more is where the reader, or a link, left it. */
const LOOKS = [300, 1000, 2000, 4000, 8000];
const NEAR = 4;
const SHORT = 80;
const HANDS = ["wheel", "touchstart", "pointerdown", "keydown"] as const;

/** How far `chat` is from its end. One that stands on its end (`data-reversed`, Pi's) counts from it. */
export function shortOf(
	chat: Pick<HTMLElement, "scrollTop" | "scrollHeight" | "clientHeight">,
	reversed: boolean,
): number {
	return (reversed ? 0 : chat.scrollHeight - chat.clientHeight) - chat.scrollTop;
}

export const isAccident = (short: number): boolean => short > NEAR && short <= SHORT;

/** Watches a chat that just came. Returns what stops it. */
export function keepEnd(chat: HTMLElement): () => void {
	const waits = LOOKS.map((wait) =>
		setTimeout(() => {
			const reversed = chat.dataset.reversed !== undefined;
			if (isAccident(shortOf(chat, reversed))) chat.scrollTop = reversed ? 0 : chat.scrollHeight;
		}, wait),
	);
	const stop = () => {
		for (const wait of waits) clearTimeout(wait);
		for (const hand of HANDS) document.removeEventListener(hand, stop, { capture: true });
	};
	for (const hand of HANDS) document.addEventListener(hand, stop, { capture: true, passive: true });
	return stop;
}
