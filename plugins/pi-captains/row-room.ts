import { useTitleRow, widestFree } from "@earendil-works/pi-roam/v1/web/chrome";
import { useLayoutEffect, useState } from "react";

type Room = { readonly start: number; readonly end: number; readonly under: boolean };
const NO_ROOM: Room = { start: 0, end: 0, under: false };

/**
 * The room to leave at the header's ends, in pixels: it stands in the window's title row, where the page has items of
 * its own (the account, a collapsed sidebar's button). None where the page draws no such row. `under`: those leave it
 * less than `least`, so it has a row of its own under that one, and all of its width. `inMiddle`: as much at both ends, for
 * a header that stands in the middle of the page.
 */
export function useRowRoom(least: number, inMiddle = false): readonly [(element: HTMLElement | null) => void, Room] {
	const row = useTitleRow();
	const [bar, setBar] = useState<HTMLElement | null>(null);
	const [room, setRoom] = useState(NO_ROOM);
	useLayoutEffect(() => {
		if (row === null || bar === null) return setRoom(NO_ROOM);
		const measure = () => {
			const box = bar.getBoundingClientRect();
			if (box.width === 0) return;
			const free = widestFree(row.free(), box.left, box.right);
			const ends = free === undefined ? undefined : { start: free.left - box.left, end: box.right - free.right };
			const side = ends === undefined || !inMiddle ? 0 : Math.max(ends.start, ends.end);
			const { start, end } = ends === undefined || inMiddle ? { start: side, end: side } : ends;
			const next =
				ends === undefined || box.width - start - end < Math.min(least, box.width)
					? { start: 0, end: 0, under: true }
					: { start, end, under: false };
			setRoom((before) =>
				before.start === next.start && before.end === next.end && before.under === next.under ? before : next,
			);
		};
		measure();
		const sized = new ResizeObserver(measure);
		sized.observe(bar);
		const stop = row.watch(measure);
		return () => {
			sized.disconnect();
			stop();
		};
	}, [row, bar, least, inMiddle]);
	return [setBar, room];
}
