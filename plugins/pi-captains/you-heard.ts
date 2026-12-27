// Which of the collie's answers its owner has seen, on this device.

import { num } from "@earendil-works/pi-roam/v1";
import { plugin, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { useCallback, useEffect, useRef, useState } from "react";
import type { LogbookId } from "./contract.ts";
import { captainsPlugin } from "./plugin.ts";
import type { Exchange } from "./you-contract.ts";

/** The answers up to here, by when they came, were seen on this device; 0: it was never opened here. */
const Heard = plugin(captainsPlugin.name).pageSlot<number>("you-heard", {
	initial: 0,
	stored: { version: 1, schema: num() },
});

/** When the collie said its part of it; 0: not yet. */
const cameAt = ({ how, at, reply }: Exchange): number => (how === "also" ? at : (reply?.at ?? 0));

/** Whether there are answers they didn't see. One about the piece in front is seen there; any other is told as it comes. */
export function useHeard(
	book: LogbookId,
	talk: readonly Exchange[],
	front: string | undefined,
	onReply: (said: Exchange) => void,
): readonly [() => void, boolean] {
	const [heard, setHeard] = usePageSlot(Heard, book);
	const [seen, setSeen] = useState<ReadonlySet<string>>(new Set());
	const before = useRef<ReadonlySet<string>>(undefined);
	const told = talk.filter((said) => cameAt(said) > 0);
	// Its card shows these.
	const onCard = told.filter(({ how }) => how !== "answer");
	// biome-ignore lint/correctness/useExhaustiveDependencies: only what came, and what is in front.
	useEffect(() => {
		const known = before.current;
		before.current = new Set(told.map(({ id }) => id));
		// Nothing said before this device was here is news to it.
		if (heard === 0) setHeard(Date.now());
		const here = onCard.filter(({ id, piece }) => piece === front && !seen.has(id)).map(({ id }) => id);
		if (here.length > 0) setSeen(new Set([...seen, ...here]));
		const came = known === undefined ? undefined : told.find(({ id, piece }) => !known.has(id) && piece !== front);
		if (came !== undefined) onReply(came);
	}, [talk, front]);
	const unread = heard > 0 && told.some((said) => cameAt(said) > heard && !seen.has(said.id));
	return [useCallback(() => setHeard(Date.now()), [setHeard]), unread];
}
