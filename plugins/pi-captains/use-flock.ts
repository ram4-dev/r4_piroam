// A collie's flock as the page reads it: for the sidebar, always, and for the Lobby while it is open. What a session is
// doing is decided by the one rule (`sheep.ts`) and said by the same words, so it shows the same in both.

import { type SelectionRow, sessionOf, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useHeld, useSelection } from "@earendil-works/pi-roam/v1/web";
import { markOf, reasonOf } from "@earendil-works/pi-roam/v1/web/sessions";
import { useMemo } from "react";
import { CaptainSessions, type FlockFact, FlockFacts, type LogbookId } from "./contract.ts";
import { type Seen, seenAs } from "./sheep.ts";
import { useLogbook, useLogbookId } from "./use-logbook.ts";

export type SessionRow = SelectionRow<WorkspaceId>;
/** What the logbook says of each session of a flock; `loading`; `none`: it can't be had. */
export type Facts = ReadonlyMap<string, FlockFact> | "loading" | "none";

const OWN = ["captain"] as const;
const FACTS = ["facts"] as const;
const NO_ROWS: readonly SessionRow[] = [];

/** `screen`: whose list of its sessions, each with its own "Show more". */
export function useFlock(captain: WorkspaceId, screen: string) {
	const sessions = useSelection(CaptainSessions, { workspace: captain, screen });
	const logbook = useLogbook(captain, OWN);
	const facts = useFacts(captain, useLogbookId(captain));
	const rows = sessions.kind === "ready" ? sessions.rows : NO_ROWS;
	// Which one is the collie's own only the logbook says: until then none is of its flock.
	const id = logbook.kind === "ready" ? logbook.held.data.captain : undefined;
	const own = rows.find((each) => each.row === id);
	const crew = useMemo(() => (id === undefined ? NO_ROWS : rows.filter((each) => each.row !== id)), [rows, id]);
	return { sessions, logbook: logbook.kind, captain: id, own, crew, facts };
}

function useFacts(workspace: WorkspaceId, thing: LogbookId | undefined): Facts {
	const params = useMemo(() => (thing === undefined ? undefined : { workspace, thing }), [workspace, thing]);
	const hold = useHeld(FlockFacts, params, FACTS);
	const facts = hold.kind === "ready" ? hold.held.data.facts : undefined;
	const known = useMemo(() => facts && new Map(facts.map((each) => [each.session as string, each])), [facts]);
	return known ?? (hold.kind === "loading" ? "loading" : "none");
}

/** The sheep of a session and its words; `undefined` while the logbook's part isn't known. */
export function seenOf(row: SessionRow, asking: ReadonlySet<string>, facts: Facts): Seen | undefined {
	if (typeof facts === "string") return undefined;
	const now = { asks: asking.has(row.row), status: markOf(row), stopped: row.summary?.run === "stopped" };
	return seenAs(facts.get(sessionOf(row.row)), now);
}

/** What `row` is doing, in words: with why, where it failed. */
export function saysOf(seen: Seen, row: SessionRow, t: Words, nameOf: (session: string) => string): string {
	const reason = seen.sheep === "negra" ? reasonOf(row) : undefined;
	const words = wordsOf(seen, t, nameOf);
	if (reason !== undefined) return `${words}: ${reason}`;
	// Nothing beside it says the time here.
	return seen.sheep === "carta" && seen.pending !== undefined
		? `${words}, ${t("pendingSince", seen.pending.since)}`
		: words;
}

type Same = Exclude<Seen["says"], "sheep_lupa" | "sheep_reloj" | "sheep_fecha">;
/** This plugin's words, as `useMessages` gives them. */
export type Words = {
	(word: Same): string;
	(word: "sheep_lupa" | "sheep_reloj", name: string): string;
	(word: "sheep_fecha" | "pendingSince", at: number): string;
};
/** The words of a sheep, with the name of the other session it waits for (`""`: not known here) or its date. */
export function wordsOf({ says, pending }: Seen, t: Words, nameOf: (session: string) => string): string {
	switch (says) {
		case "sheep_lupa":
		case "sheep_reloj":
			return t(says, (pending?.on == null ? "" : nameOf(pending.on)) || (pending?.name ?? ""));
		case "sheep_fecha":
			return t(says, pending?.until ?? 0);
		default:
			return t(says);
	}
}

/** The names of `rows`, by session: the same function while they are the same. */
export function useNames(rows: readonly SessionRow[]): (session: string) => string {
	const names = JSON.stringify(rows.map(({ row, name }) => [sessionOf(row), name]));
	return useMemo(() => {
		const known = new Map(JSON.parse(names) as [string, string][]);
		return (session) => known.get(session) ?? "";
	}, [names]);
}
