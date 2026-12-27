// What of a piece the glass over it hides, so what matters stays in sight.

import { type ReactNode, useCallback, useLayoutEffect, useRef, useState } from "react";
import styles from "./you.module.css";

/**
 * How much of each piece the glass covers, so what matters of it stays in sight: known before it comes, from copies of
 * the words of the two beside the one in front, drawn where nobody sees them. `short`: while they write.
 */
export function useCovers(strip: readonly string[], place: number, wordsOf: (id: string) => ReactNode) {
	const [sizes, setSizes] = useState<ReadonlyMap<string, number>>(new Map());
	const near = strip.length === 1 ? strip : strip.slice(Math.max(0, place - 1), place + 2);
	const measure = useCallback((id: string, height: number) => {
		setSizes((now) => (now.get(id) === height ? now : new Map(now).set(id, height)));
	}, []);
	const covers = new Map(
		strip.flatMap((id) => {
			const height = sizes.get(id);
			return height === undefined ? [] : [[id, { "--covered": `${height}px` } as Record<string, string>] as const];
		}),
	);
	const copies = (
		<div aria-hidden="true" className={styles.copies} inert>
			{near.map((id) => (
				<Copy id={id} key={id} onSize={measure}>
					{wordsOf(id)}
				</Copy>
			))}
		</div>
	);
	return [covers, copies] as const;
}

function Copy({
	id,
	onSize,
	children,
}: {
	readonly id: string;
	readonly onSize: (id: string, height: number) => void;
	readonly children: ReactNode;
}) {
	const box = useRef<HTMLDivElement>(null);
	useLayoutEffect(() => {
		const element = box.current;
		if (element === null) return;
		const measure = () => element.offsetHeight > 0 && onSize(id, element.offsetHeight);
		measure();
		const sized = new ResizeObserver(measure);
		sized.observe(element);
		return () => sized.disconnect();
	}, [id, onSize]);
	return (
		<div className={styles.words} ref={box}>
			{children}
		</div>
	);
}
