// Who reviews whose work in a flock, as its collie said it: until the one who reviews ends, or the other goes on.

import { arr, EpochMs, obj, SessionId, type Static } from "@earendil-works/pi-roam/v1";
import type { FlockPending } from "./contract.ts";
import type { OwedShown } from "./owed-contract.ts";

/** The work of `session` is reviewed by `by`. */
export const Review = obj({ session: SessionId, by: SessionId, since: EpochMs });
export type Review = Static<typeof Review>;
export const Reviewing = arr(Review);

/** What keeps `session` from being free, by its newest report and by who reviews it; `null`: nothing does. */
export function pendingOf(
	session: SessionId,
	owed: readonly Pick<OwedShown, "session" | "state" | "since" | "on" | "until" | "after">[],
	reviews: readonly Review[],
): FlockPending | null {
	const review = reviews.find((each) => each.session === session);
	if (review !== undefined) return { kind: "review", on: review.by, since: review.since, until: null };
	const row = owed.find((each) => each.session === session && each.after === null);
	return row === undefined ? null : { kind: row.state, on: row.on, since: row.since, until: row.until };
}
