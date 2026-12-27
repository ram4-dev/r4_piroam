// Who reviews whose work in a flock, as its collie said it: until the one who reviews ends, or the other goes on.

import { arr, EpochMs, nul, obj, SessionId, type Static, str, union } from "@earendil-works/pi-roam/v1";
import type { FlockPending } from "./contract.ts";
import type { OwedShown } from "./owed-contract.ts";

/** The work of `session` is reviewed by `by`, named `name`; `null`: it waits for a machine still, under `ticket`. */
export const Review = obj({
	session: SessionId,
	by: union([SessionId, nul()]),
	name: str(),
	ticket: union([str(), nul()]),
	/** The message that gave it, by the id Pi keeps it under: a report from before it had that one ends nothing. */
	order: union([str(), nul()]),
	since: EpochMs,
});
export type Review = Static<typeof Review>;
/** Of one session several may review the work: it is in review until the last of them ends. */
export const Reviewing = arr(Review);

/** All that is kept of who waits for whose turn. */
export const Turns = obj({
	reviews: Reviewing,
	/** The last message each session was given. */
	orders: arr(obj({ session: SessionId, order: str() })),
	/** A report set aside until `on` ends the turn it was given by `order`. */
	waits: arr(obj({ session: SessionId, on: SessionId, order: str() })),
});
export const NO_TURNS: Static<typeof Turns> = { reviews: [], orders: [], waits: [] };

/** In minutes, longer than the queue for a machine keeps a request: nobody is in review for one that got lost. */
export const TICKET_MOST = 25 * 60;

/** What keeps `session` from being free, by its newest report and by who reviews it; `null`: nothing does. */
export function pendingOf(
	session: SessionId,
	owed: readonly Pick<OwedShown, "session" | "state" | "since" | "on" | "until" | "after">[],
	reviews: readonly Review[],
): FlockPending | null {
	// The one asked last, while it is at it.
	const review = reviews.findLast((each) => each.session === session);
	if (review !== undefined)
		return { kind: "review", on: review.by, name: review.name, since: review.since, until: null };
	const row = owed.find((each) => each.session === session && each.after === null);
	return row === undefined ? null : { kind: row.state, on: row.on, name: null, since: row.since, until: row.until };
}

/** Whether a review is over with no word of it: a session of it left, the one that reviews isn't at work, or never came. */
export function isOver(
	{ session, by, ticket, since }: Review,
	{
		here,
		works,
		isAsked,
		every,
		now,
	}: {
		readonly here: { has(session: SessionId): boolean };
		readonly works: (session: SessionId) => boolean;
		/** Whether the request for its machine waits still: gone with nothing said, an older version answered it. */
		readonly isAsked: (ticket: string | null) => boolean;
		readonly every: number;
		readonly now: number;
	},
): boolean {
	if (!here.has(session)) return true;
	if (by === null) return now - since >= (isAsked(ticket) ? TICKET_MOST * 60_000 : every);
	return !here.has(by) || (!works(by) && now - since >= every);
}
