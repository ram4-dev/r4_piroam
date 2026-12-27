// What the person said was important and nobody had marked: over whatever is said of it, sorting on or off, until it is
// done with. The same for the list and for the number in the bar.

import { BACKGROUND_CONTEXT } from "@earendil-works/pi-roam/v1";
import { useHeld, useHost } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useMemo, useState } from "react";
import { Feedback, type Raised } from "./feedback.contract.ts";
import type { Said, Verdicts } from "./sorted.ts";

const STATE = ["feedback"] as const;
const NONE: readonly Raised[] = [];

export function useRaised(sorted: Verdicts | undefined): {
	/** `undefined`: there is nothing to say, and nothing changes. */
	readonly verdicts: Verdicts | undefined;
	/** The answer that raised each, by its service and its conversation. */
	readonly raised: ReadonlyMap<string, string>;
} {
	const host = useHost();
	const hold = useHeld(Feedback, {}, STATE);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const plain = held?.plain;
	const beat = held?.data.feedback.beat;
	const [all, setAll] = useState(NONE);
	// biome-ignore lint/correctness/useExhaustiveDependencies: `beat`: there is something to ask again.
	useEffect(() => {
		if (plain === undefined) return;
		let old = false;
		host
			.root((ctx) => plain.raised({}, ctx), BACKGROUND_CONTEXT)
			.then(
				(now) => {
					if (!old) setAll((before) => (before.length === 0 && now.length === 0 ? before : now));
				},
				// What was known stays: the next change asks again.
				() => undefined,
			);
		return () => {
			old = true;
		};
	}, [host, plain, beat]);
	return useMemo(() => {
		const raised = new Map(all.map(({ id, source, conversation }) => [`${source} ${conversation}`, id]));
		if (all.length === 0) return { verdicts: sorted, raised };
		const over = all.map(({ id, source, conversation, at, row }): readonly [string, Said] => [
			`${source} ${conversation}`,
			{ source, conversation, at, important: true, said: "", raised: id, row },
		]);
		return { verdicts: new Map([...(sorted ?? []), ...over]), raised };
	}, [all, sorted]);
}
