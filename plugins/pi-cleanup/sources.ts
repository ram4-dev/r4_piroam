// What Pi tells this plugin, by where it comes from. Each is a fact with a date, as what a machine tells is: one that
// can't be read, or was read too long ago, says nothing of now.

export const SOURCES = ["sessions", "places", "projects", "archive", "machines", "notes"] as const;
export type Source = (typeof SOURCES)[number];
/** When each was last read, whole and right; 0: never, or not since it failed. */
export type Read = Readonly<Record<Source, number>>;

const MINUTE = 60_000;
/** How old each may be: over twice as long as it takes to be read again. */
export const LATE_MS: Read = {
	/** The list of those that aren't archived. */
	sessions: 2 * MINUTE,
	/** Where each works, and its subagents. */
	places: 12 * MINUTE,
	/** The folder each place's sessions start in. */
	projects: 12 * MINUTE,
	/** Which are archived, and since when. */
	archive: 12 * MINUTE,
	/** Which there are, and whether each is the one that was asked. */
	machines: 12 * MINUTE,
	/** What this plugin itself keeps. */
	notes: 12 * MINUTE,
};
/**
 * Whether what was read at `at` says nothing any more. 0 is older than any. One from a time to come is of a
 * clock that was wrong.
 */
export const isLate = (source: Source, at: number, now: number): boolean => at > now || now - at > LATE_MS[source];
export const lateOf = (read: Read, now: number): Source[] =>
	SOURCES.filter((source) => isLate(source, read[source], now));
