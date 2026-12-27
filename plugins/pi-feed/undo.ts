// Taking back what an agent changed, and no more: what the person did since stays, in the same list too.

import { PLAN, type Project, type Settings } from "./contract.ts";

export type Part = Partial<Pick<Settings, (typeof PLAN)[number]>>;
export const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** `now` without what came in between `before` and `after`, and with what went, where they still are as it left them. */
function listBack<T>(before: readonly T[], after: readonly T[], now: readonly T[], keyOf: (one: T) => string): T[] {
	if (same(after, now)) return [...before];
	const [was, left, is] = [before, after, now].map((all) => new Map(all.map((one) => [keyOf(one), one]))) as [
		Map<string, T>,
		Map<string, T>,
		Map<string, T>,
	];
	const back: T[] = [];
	for (const [key, one] of is) {
		// The person's own, or theirs since.
		if (!left.has(key) || !same(left.get(key), one)) back.push(one);
		else if (was.has(key)) back.push(was.get(key)!);
	}
	// What the agent took out, unless it is there again.
	for (const [key, one] of was) if (!left.has(key) && !is.has(key)) back.push(one);
	return back;
}
/** What to put in the settings to be rid of a change; without what would change nothing. */
export function undone(before: Part, after: Part, now: Settings): Part {
	const back: Record<string, unknown> = {};
	for (const each of PLAN) {
		if (!(each in before) || !(each in after)) continue;
		if (each === "projects")
			back[each] = listBack(before[each]!, after[each]!, now[each], ({ name }: Project) => name);
		else if (each === "sources" || each === "times")
			back[each] = listBack(before[each]!, after[each]!, now[each], String);
		else back[each] = same(after[each], now[each]) ? before[each] : now[each];
		if (same(back[each], now[each])) delete back[each];
	}
	return back as Part;
}
