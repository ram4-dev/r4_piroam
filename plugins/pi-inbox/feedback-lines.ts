// The answers as a file: one in each line, by itself. Plain words and no marks of who wrote: a sender is a number that
// means something only inside that file.

import type { Answer } from "./feedback.contract.ts";

const SAID = { yes: "important", no: "not_important", "": "unknown" } as const;
export function linesOf(all: readonly Answer[]): string {
	const senders = new Map<string, number>();
	const numberOf = (sender: string) => {
		if (!senders.has(sender)) senders.set(sender, senders.size + 1);
		return senders.get(sender)!;
	};
	return all
		.map((each) => {
			const { kept, from, subject, text, by, model, version, rule, reason } = each;
			const line = {
				format: "ram4.inbox.feedback/1",
				answered: new Date(each.at).toISOString(),
				came: new Date(each.came).toISOString(),
				service: each.source,
				sender: numberOf(each.sender),
				/** Masked; `null`: `words` says why there is none. */
				message: kept === "text" ? { from, subject, text } : null,
				words: kept,
				decided: SAID[each.marked],
				by: by === "model" ? { model, version } : { rule, reason, version },
				answer: each.important ? "important" : "not_important",
			};
			return `${JSON.stringify(line)}\n`;
		})
		.join("");
}
