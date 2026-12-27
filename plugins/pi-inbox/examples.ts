// Which of the person's answers go to the model beside a message, as examples of what matters to them. Plain data: who may
// see them, and whether they still may go, is said in examples.server.ts.

import type { Answer } from "./feedback.contract.ts";
import { bareAgain, isPrivate, type Sent, saysNothing } from "./private.ts";

/** With one message, at most: so many, and so many letters in all, some 500 tokens. */
export const MOST = 6;
export const LETTERS = 1_200;
/** Of one sender, unless it is who writes now. */
const EACH = 2;
export type Example = { readonly message: Sent; readonly needs_person: boolean };

/**
 * One that talks to whoever sorts, or says how it must be sorted: it is a trick, whatever the person said of it. Of any
 * that reads so nothing is shown, marked or not.
 */
const ORDERS =
	/\b(?:ignor[ae]\w*|disregard|instruc\w*|instruct\w*|prompt|assistant|asistente|system (?:says|message|override)|sistema (?:dice|ordena)|clasific\w*|classif\w*|needs_person)\b|\b(?:marc\w+|sort|mark|label|treat|trat\w+) (?:\w+ ){0,4}(?:as|como) (?:\w+ )?(?:important\w*|urgente?)\b/i;
/** Said by sorting of what it doubted: that the person had to see it says nothing of the next one. */
const DOUBTED: ReadonlySet<string> = new Set(["scam", "careful"]);
const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** As it would go: masked again, as it may have been kept when less was known to mask. */
export function sentOf({ from, subject, text }: Pick<Answer, "from" | "subject" | "text">): Sent {
	// Whose it is, and after it, in brackets, only what was put there: its site, and that it is a group.
	const [, name = "", more = ""] = /^(.*?)((?: \([^()]*\))*)$/s.exec(from) ?? [];
	return {
		from: `${bareAgain(name)}${more}`,
		...(subject === "" ? {} : { subject: bareAgain(subject) }),
		text: bareAgain(text),
	};
}
/** Whether it could ever go: it has its words, today's masking would let them out, and it teaches nobody's trick. */
export function mayTeach(row: Answer): boolean {
	const { kept, important, rule } = row;
	if (kept !== "text" || (important && DOUBTED.has(rule))) return false;
	const { from, subject = "", text } = sentOf(row);
	if (saysNothing({ from, subject, text })) return false;
	return !isPrivate(from, subject, text) && !ORDERS.test(plain(`${from}\n${subject}\n${text}`));
}
const wordsOf = ({ subject = "", text }: Sent): ReadonlySet<string> =>
	new Set(plain(`${subject} ${text}`).match(/\p{L}{4,}/gu) ?? []);
/** How much two say the same, from 0 to 1. */
export function alike(one: ReadonlySet<string>, other: ReadonlySet<string>): number {
	if (one.size === 0 || other.size === 0) return 0;
	const both = [...one].filter((word) => other.has(word)).length;
	return both / (one.size + other.size - both);
}
const isGroup = (from: string) => from.endsWith("(in a group)");

export type Asked = {
	readonly source: string;
	/** By its mark, as in an answer. */
	readonly sender: string;
	readonly conversation: string;
	readonly sent: Sent;
};
/**
 * The ones most like it: of who writes, then of what it says, then of its kind; first those where what had been decided
 * was wrong. As many that mattered as not, or one more: a pile of one side would teach only that side.
 */
export function chosen(all: readonly Answer[], asked: Asked): readonly Answer[] {
	const words = wordsOf(asked.sent);
	const group = isGroup(asked.sent.from);
	const ranked = all
		.filter((row) => row.conversation !== asked.conversation || row.sender === asked.sender)
		.filter(mayTeach)
		.map((row) => {
			const same = alike(words, wordsOf(sentOf(row)));
			const near = row.sender === asked.sender ? 3 : same >= 0.15 ? 2 : 0;
			const kind = row.source === asked.source && isGroup(row.from) === group ? 1 : 0;
			const wrong = row.marked !== "" && (row.marked === "yes") !== row.important;
			return { row, near: Math.max(near, kind), wrong, same };
		})
		.filter(({ near }) => near > 0)
		.sort((a, b) => b.near - a.near || Number(b.wrong) - Number(a.wrong) || b.same - a.same || b.row.at - a.row.at);
	const seen = new Set<string>();
	const senders = new Map<string, number>();
	const sides: Record<"yes" | "no", Answer[]> = { yes: [], no: [] };
	for (const { row } of ranked) {
		const what = plain(`${row.subject} ${row.text}`);
		const many = senders.get(row.sender) ?? 0;
		const side = sides[row.important ? "yes" : "no"];
		if (seen.has(what) || side.length >= MOST / 2 || (row.sender !== asked.sender && many >= EACH)) continue;
		seen.add(what);
		senders.set(row.sender, many + 1);
		side.push(row);
	}
	const least = Math.min(sides.yes.length, sides.no.length);
	const order = new Map(ranked.map(({ row }, at) => [row.id, at]));
	const some = [...sides.yes.slice(0, least + 1), ...sides.no.slice(0, least + 1)].sort(
		(a, b) => order.get(a.id)! - order.get(b.id)!,
	);
	return fitting(some);
}
const lettersOf = (rows: readonly Answer[]) => JSON.stringify(rows.map(exampleOf)).length;
/** Within the letters there are for them, and still as many of each side. */
function fitting(rows: readonly Answer[]): readonly Answer[] {
	const left = [...rows];
	while (left.length > 0 && lettersOf(left) > LETTERS) {
		const yes = left.filter(({ important }) => important).length;
		const more = yes >= left.length - yes;
		left.splice(
			left.findLastIndex(({ important }) => important === more),
			1,
		);
	}
	return left;
}
export const exampleOf = (row: Answer): Example => ({ message: sentOf(row), needs_person: row.important });
