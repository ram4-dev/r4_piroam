// The sessions that wait for whoever looks: Pi's own requests (a question, a permission) they can answer now.

import {
	BACKGROUND_CONTEXT,
	checkValue,
	Question as PiQuestion,
	type RequestId,
	RequestInbox,
	type RequestView,
	type Static,
} from "@earendil-works/pi-roam/v1";
import { useHeld, useHost } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useState } from "react";
import type { Question } from "./you-asked.ts";

const REVISION = ["revision"] as const;
/** The most Pi gives at once. */
const PAGE = 100;

type Asked = {
	/** The sessions that ask something, by whatever way. */
	readonly sessions: ReadonlySet<string>;
	/** What they ask in their own conversation, and not with `show` (`you-asks.ts`), the oldest first. */
	readonly questions: readonly Question[];
	/** Whether Pi has said it. */
	readonly known: boolean;
};
const NONE: Asked = { sessions: new Set(), questions: [], known: false };

export const useAsking = (): ReadonlySet<string> => useAsked().sessions;

function questionOf({ request, type, input, description, why, raisedAt, conversation }: RequestView): Question[] {
	// Asked with `show`, it is a piece already: that one was asked from no conversation.
	if (conversation === undefined) return [];
	const its = { request, session: conversation.session, why, at: raisedAt };
	if (type !== PiQuestion.name || checkValue(PiQuestion.input, input) !== undefined)
		return [{ ...its, question: description, choices: null }];
	const { question, choices = [] } = input as Static<typeof PiQuestion.input>;
	return [{ ...its, question, choices }];
}

export function useAsked(): Asked {
	const host = useHost();
	const hold = useHeld(RequestInbox, {}, REVISION);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const revision = held?.data.revision;
	const [asking, setAsking] = useState(NONE);
	// biome-ignore lint/correctness/useExhaustiveDependencies: `revision`: something was asked or answered.
	useEffect(() => {
		if (held === undefined) return;
		let old = false;
		host
			.root(async (ctx) => {
				const sessions = new Set<string>();
				const questions: Question[] = [];
				for (let after: RequestId | undefined; ; ) {
					const { rows, next } = await held.plain.actionablePage(
						{ limit: PAGE, ...(after === undefined ? {} : { after }) },
						ctx,
					);
					for (const row of rows) {
						// Asked at the session, or from it about a place above.
						sessions.add(row.workspace);
						if (row.conversation !== undefined) sessions.add(row.conversation.session);
						questions.push(...questionOf(row));
					}
					if (next === undefined || old) return { sessions, questions: questions.toReversed(), known: true };
					after = next;
				}
			}, BACKGROUND_CONTEXT)
			.then(
				(now) => {
					// The same again: nobody who shows them is drawn again.
					const said = ({ sessions, questions, known }: Asked) =>
						JSON.stringify([[...sessions], questions, known]);
					if (!old) setAsking((before) => (said(before) === said(now) ? before : now));
				},
				// What was known stays: Pi's own Inbox says what went wrong, and the next change reads it again.
				() => undefined,
			);
		return () => {
			old = true;
		};
	}, [host, held, revision]);
	return asking;
}
