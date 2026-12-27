// Whom to offer, of what a list has: not a plugin's own sessions (internal.ts).

import { BACKGROUND_CONTEXT, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useHost } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useMemo, useState } from "react";
import { internalOf } from "./internal.ts";

/** `rows` without those in a place of a plugin's own; `undefined`: how some place is made isn't known yet. */
export function useOffered<R extends { readonly parent: WorkspaceId }>(rows: readonly R[]): readonly R[] | undefined {
	const host = useHost();
	const [known, setKnown] = useState<ReadonlyMap<WorkspaceId, boolean>>(new Map());
	const missing = [...new Set(rows.map(({ parent }) => parent))].filter((place) => !known.has(place)).sort();
	const asked = missing.join(" ");
	useEffect(() => {
		if (asked === "") return;
		let old = false;
		const places = asked.split(" ") as WorkspaceId[];
		const say = (internal: ReadonlySet<WorkspaceId>) =>
			old ||
			setKnown((before) => new Map([...before, ...places.map((each) => [each, internal.has(each)] as const)]));
		host.root((ctx) => internalOf(places, ctx), BACKGROUND_CONTEXT).then(say, () => say(new Set()));
		return () => {
			old = true;
		};
	}, [host, asked]);
	return useMemo(
		() => (asked === "" ? rows.filter(({ parent }) => known.get(parent) !== true) : undefined),
		[rows, known, asked],
	);
}
