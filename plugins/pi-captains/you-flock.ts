// What the sessions of the flock are doing, for the owner's chat: by the one rule and the same words as the Flock tab,
// the sidebar and the Lobby have (`sheep.ts`, `use-flock.ts`), so none of them says something else of the same session.

import { type SessionId, sessionOf, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { createContext, useMemo } from "react";
import { messages } from "./messages.ts";
import type { OwedShown } from "./owed-contract.ts";
import { captainsPlugin } from "./plugin.ts";
import type { Sheep } from "./sheep.ts";
import { useAsked } from "./use-asking.ts";
import { seenOf, useFlock, useNames, wordsOf } from "./use-flock.ts";
import { useLogbook } from "./use-logbook.ts";
import type { PieceRow } from "./you-contract.ts";

export type Doing = {
	/** The session's place, which is its id too. */
	readonly place: WorkspaceId;
	readonly name: string;
	readonly sheep: Sheep;
	readonly says: string;
	/** It asks something now, there to be answered; else what waits for them is what the collie says it is (`why`). */
	readonly asks: boolean;
	readonly why?: string;
};

const OWED = ["owed"] as const;
/** What its collie wrote of what waits for its owner. */
const noteOf = (session: SessionId, owed: readonly OwedShown[] | undefined): string | undefined =>
	owed?.find((each) => each.session === session && each.state === "owner" && each.after === null)?.note || undefined;

/** The flock of the collie at `workspace`, and the row of its own session. */
export function useDoings(workspace: WorkspaceId) {
	const { t } = useMessages(messages);
	const { sessions: asking, questions, known } = useAsked();
	const logbook = useLogbook(workspace, OWED);
	const owed = logbook.kind === "ready" ? logbook.held.data.owed.rows : undefined;
	const { own, crew, facts } = useFlock(workspace, captainsPlugin.id("you"));
	const nameOf = useNames(crew);
	const doings = useMemo(
		() =>
			crew.flatMap((row): Doing[] => {
				const seen = seenOf(row, asking, facts);
				if (seen === undefined) return [];
				const asks = asking.has(row.row);
				const why = asks ? undefined : noteOf(sessionOf(row.row), owed);
				const doing = { place: row.row, name: row.name, sheep: seen.sheep, says: wordsOf(seen, t, nameOf), asks };
				return [why === undefined ? doing : { ...doing, why }];
			}),
		[crew, asking, facts, owed, t, nameOf],
	);
	const id = own === undefined ? undefined : sessionOf(own.row);
	const asked = useMemo(() => questions.filter(({ session }) => session === id), [questions, id]);
	const changedAt = Math.max(0, own?.touchedAt ?? 0, ...crew.map(({ touchedAt }) => touchedAt));
	return { own, doings, asked, known, changedAt };
}

/** Which of the flock made a piece: by its id, or by its name where one alone has it, as the collie wrote it. */
export function doingOf(session: string | undefined, doings: readonly Doing[]): Doing | undefined {
	if (session === undefined) return undefined;
	const named = doings.filter(({ name }) => name === session);
	return doings.find(({ place }) => place === session) ?? (named.length === 1 ? named[0] : undefined);
}
export const Doings = createContext<readonly Doing[]>([]);

/** One thing of those that go on: a work the collie shows, what its session is doing, or both. */
export type Work = {
	readonly id: string;
	readonly name: string;
	readonly row: PieceRow | undefined;
	readonly doing: Doing | undefined;
};

/** What waits for the owner first, then what moves; and of what is out, the newest. */
export const MOST_WORKS = 4;
const FRESH_MS = 86_400_000;
const waits = ({ doing }: Work) => doing?.sheep === "campana";
export function worksOf(rows: readonly PieceRow[], doings: readonly Doing[], now: number): readonly Work[] {
	const isOut = (row: PieceRow | undefined) => row?.piece.stage === "live";
	const shown = rows
		.filter(({ piece }) => piece.kind === "job" && piece.stage !== undefined)
		.map((row): Work => {
			const { id, short, title = "", session } = row.piece;
			return { id, name: short ?? title, row, doing: doingOf(session, doings) };
		})
		.filter((work) => waits(work) || !isOut(work.row) || now - (work.row?.changedAt ?? 0) < FRESH_MS);
	const told = new Set(shown.map(({ doing }) => doing?.place));
	// One that waits for them is told of though the collie shows no work of it: else this would say that nothing does.
	const others = doings
		.filter((doing) => doing.sheep === "campana" && !told.has(doing.place))
		.map((doing): Work => ({ id: doing.place, name: doing.name, row: undefined, doing }));
	return [...others, ...shown].sort(
		(a, b) =>
			Number(waits(b)) - Number(waits(a)) ||
			Number(isOut(a.row)) - Number(isOut(b.row)) ||
			(b.row?.changedAt ?? 0) - (a.row?.changedAt ?? 0),
	);
}
/** How many of them wait for their owner; `asks`: with something there to be answered. */
export const waitingIn = (works: readonly Work[]) => ({
	all: works.filter(waits).length,
	asks: works.filter((work) => waits(work) && work.doing?.asks === true).length,
});

const STILL: ReadonlySet<Sheep> = new Set(["campana", "negra", "esquilada", "dormida", "pastando"]);
export function goesOn({ row, doing }: Work): boolean {
	const stage = row?.piece.stage;
	return doing === undefined ? stage === "doing" || stage === "testing" : !STILL.has(doing.sheep);
}

type Stage = NonNullable<PieceRow["piece"]["stage"]>;
/** Of a work whose session isn't here, by how far it got. */
const LOOKS: Readonly<Record<Stage, Sheep>> = {
	...{ idea: "dormida", doing: "casco", testing: "lentes", ready: "pastando", live: "esquilada", stuck: "negra" },
};
export const lookOf = (stage: Stage): Sheep => LOOKS[stage];
