// What a finger does on the owner's chat: sideways, one piece and the next; up, its detail; down, later. The glass moves
// under it a little, so what is about to happen is seen. Sideways over the pictures it is the page's own scroll.

import { type RefObject, useEffect, useRef } from "react";

/** How far it goes before it is a gesture, and to do something (px); quick, less is enough. */
const STARTS = 9;
const TURNS = 70;
const FLICKS = 24;
const FLICK_MS = 260;
const LIFTS = 60;
/** The glass follows the finger by so much. */
const GIVES = 0.35;

export type Moves = {
	/** By how many pieces from the one in front now: 1, the next. */
	readonly turn: (by: number) => void;
	readonly up: () => void;
	readonly down: () => void;
};

/**
 * Listens on `glass`, and what is on the same foot over it (they take every direction), and on `reel` (which scrolls
 * sideways by itself, but over what is in a `Scroll`: there it goes along with the finger as from the glass).
 */
export function useMoves(
	{ glass, reel }: { readonly glass: RefObject<HTMLElement | null>; readonly reel: RefObject<HTMLElement | null> },
	moves: Moves,
	still: boolean,
): void {
	const latest = useRef(moves);
	latest.current = moves;
	useEffect(() => {
		const [pane, strip] = [glass.current, reel.current];
		const foot = pane?.parentElement;
		if (pane === null || foot == null || strip === null) return;
		let end: (() => void) | undefined;
		const press = (event: PointerEvent) => {
			const { target, pointerType } = event;
			const onGlass = event.currentTarget === foot;
			if (event.button !== 0 || (!onGlass && pointerType === "mouse")) return;
			if (!(target instanceof Element) || target.closest("[data-you-drag]") !== null) return;
			const isRefused = target.closest("[data-you-refused]") !== null;
			if (onGlass && !isRefused && !pane.contains(target)) return;
			/** Sideways, the reel goes along by what is told here, and not by itself. */
			const drives = onGlass || target.closest("[data-you-scroll]") !== null;
			// There a finger that goes up or down scrolls (`Scroll`). At its edge a browser says it is on what is around it.
			const under = document.elementFromPoint(event.clientX, event.clientY);
			const scrolls =
				isRefused || (pointerType !== "mouse" && under !== null && under.closest("[data-scrolls]") !== null);
			end?.();
			const [x, y, from, start] = [event.clientX, event.clientY, strip.scrollLeft, event.timeStamp];
			let axis: "x" | "y" | undefined;
			const move = (next: PointerEvent) => {
				if (next.pointerId !== event.pointerId) return;
				const [dx, dy] = [next.clientX - x, next.clientY - y];
				if (axis === undefined && Math.hypot(dx, dy) > STARTS) {
					axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
					if (axis === "x" && drives) strip.style.scrollSnapType = "none";
				}
				if (axis === "x" && drives) strip.scrollLeft = from - dx;
				if (axis === "y" && !scrolls) pane.style.transform = `translateY(${dy * GIVES}px)`;
			};
			const leave = (last: PointerEvent) => {
				if (last.pointerId !== event.pointerId) return;
				end?.();
				const [dx, dy] = [last.clientX - x, last.clientY - y];
				const lifted = last.type === "pointerup";
				if (axis === "x" && drives) {
					const enough = Math.abs(dx) > (last.timeStamp - start < FLICK_MS ? FLICKS : TURNS);
					// One from where it began, however far the finger went: past the half of it, the next is in front already.
					const [began, now] = [from, strip.scrollLeft].map((at) => Math.round(at / strip.clientWidth)) as [
						number,
						number,
					];
					latest.current.turn(began - now + (lifted && enough ? (dx < 0 ? 1 : -1) : 0));
				}
				if (axis === "y" && !scrolls) {
					const { transform } = pane.style;
					pane.style.transform = "";
					if (!still)
						pane.animate([{ transform }, { transform: "none" }], {
							duration: 260,
							easing: "cubic-bezier(0.23, 1, 0.32, 1)",
						});
					if (lifted && dy < -LIFTS) latest.current.up();
					if (lifted && dy > LIFTS) latest.current.down();
				}
				// A drag that ends over a button is no press of it.
				if (axis !== undefined && lifted) swallowClick();
			};
			end = () => {
				removeEventListener("pointermove", move);
				removeEventListener("pointerup", leave);
				removeEventListener("pointercancel", leave);
				end = undefined;
			};
			addEventListener("pointermove", move);
			addEventListener("pointerup", leave);
			addEventListener("pointercancel", leave);
		};
		foot.addEventListener("pointerdown", press);
		strip.addEventListener("pointerdown", press);
		return () => {
			end?.();
			foot.removeEventListener("pointerdown", press);
			strip.removeEventListener("pointerdown", press);
		};
	}, [glass, reel, still]);
}

/** The click a browser makes of the end of a drag, if it does, goes nowhere. */
function swallowClick(): void {
	const stop = (event: MouseEvent) => {
		event.preventDefault();
		event.stopPropagation();
	};
	addEventListener("click", stop, { capture: true, once: true });
	setTimeout(() => removeEventListener("click", stop, { capture: true }), 40);
}

export type Keys = {
	readonly turn: (by: 1 | -1) => void;
	readonly detail: () => void;
	/** Through what of the piece has no room, by a little or by what is seen of it; whether there was more. */
	readonly scroll: (by: 1 | -1, page: boolean) => boolean;
	readonly later: () => void;
	readonly play: () => void;
	readonly write: () => void;
	readonly find: () => void;
	readonly help: () => void;
	readonly leave: () => void;
	/** The `nth` button of the piece, from 1; whether it has one. */
	readonly choose: (nth: number) => boolean;
};

/** The same with a keyboard, while nothing is being written and no window is open over the page. */
export function useKeys(keys: Keys, on: boolean): void {
	const latest = useRef(keys);
	latest.current = keys;
	useEffect(() => {
		if (!on) return;
		const press = (event: KeyboardEvent) => {
			const { key, target } = event;
			if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || event.isComposing) return;
			if (!(target instanceof Element) || target.closest("input, textarea, select, [contenteditable]")) return;
			if (document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]') !== null) return;
			const now = latest.current;
			if (key === "ArrowRight") now.turn(1);
			else if (key === "ArrowLeft") now.turn(-1);
			else if (key === "ArrowDown") now.scroll(1, false);
			else if (key === "ArrowUp") now.scroll(-1, false) || now.detail();
			else if (key === "PageDown") now.scroll(1, true);
			else if (key === "PageUp") now.scroll(-1, true);
			else if (key === "Escape") now.leave();
			else if (key === "?") now.help();
			else if (/^[1-9]$/.test(key)) {
				if (!now.choose(Number(key))) return;
			} else if (key === " ") {
				// A button in focus is pressed by it.
				if (target.closest("button, a, [role=button]")) return;
				now.play();
			} else {
				const act = { d: now.later, e: now.write, "/": now.write, b: now.find }[key.toLowerCase()];
				if (act === undefined) return;
				act();
			}
			event.preventDefault();
		};
		document.addEventListener("keydown", press);
		return () => document.removeEventListener("keydown", press);
	}, [on]);
}
