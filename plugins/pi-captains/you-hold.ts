// What its owner just did, told to the collie only once the time to take it back is over. Leaving the page, or doing
// something else, ends that time at once: nothing they said is lost.

import { useCallback, useEffect, useRef, useState } from "react";

export type Held = {
	readonly says: string;
	readonly ms: number;
	/** It is over, and stands. */
	readonly done: () => void;
	readonly undo: () => void;
};

export function useHold() {
	const [held, setHeld] = useState<Held>();
	const now = useRef<{ readonly held: Held; readonly timer: ReturnType<typeof setTimeout> }>(undefined);
	const end = useCallback((how: "done" | "undo") => {
		const last = now.current;
		if (last === undefined) return;
		clearTimeout(last.timer);
		now.current = undefined;
		setHeld(undefined);
		last.held[how]();
	}, []);
	const hold = useCallback(
		(next: Held) => {
			end("done");
			now.current = { held: next, timer: setTimeout(() => end("done"), next.ms) };
			setHeld(next);
		},
		[end],
	);
	useEffect(() => {
		// A phone may never come back to a page that was hidden.
		const leave = () => document.visibilityState === "hidden" && end("done");
		const go = () => end("done");
		document.addEventListener("visibilitychange", leave);
		addEventListener("pagehide", go);
		return () => {
			document.removeEventListener("visibilitychange", leave);
			removeEventListener("pagehide", go);
			go();
		};
	}, [end]);
	return { held, hold, undo: useCallback(() => end("undo"), [end]) };
}
