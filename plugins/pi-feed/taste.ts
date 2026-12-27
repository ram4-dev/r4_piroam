// What the person's marks say of what to show next. Three weights and nothing hidden: the project, the author, the
// source. It only orders; the model is told a few of them in its own request.

import type { Kept } from "./shelf.ts";
import type { KeptMark } from "./store.ts";

const WEIGHTS = { like: 1, save: 2, sent: 3, hide: -2 } as const;
const DAY = 86_400_000;
/** Of older marks nothing is learnt: tastes change. */
const LEARNS_MS = 90 * DAY;
export type About = { readonly project: string; readonly author: string; readonly kind: string };
export type Taste = (about: About) => number;

export function tasteOf(marks: readonly KeptMark[], at: number): Taste {
	const sums = new Map<string, number>();
	const add = (key: string, weight: number) => sums.set(key, (sums.get(key) ?? 0) + weight);
	for (const { mark, at: when, about } of marks) {
		if (at - when > LEARNS_MS) continue;
		const weight = WEIGHTS[mark];
		if (about.project !== "") add(`p ${about.project}`, weight * 0.4);
		add(`a ${about.author}`, weight);
		add(`k ${about.kind}`, weight * 0.15);
	}
	const of = (key: string) => sums.get(key) ?? 0;
	// From -1 to 1: ten marks say more than one, and never drown the rest.
	return ({ project, author, kind }) => Math.tanh((of(`p ${project}`) + of(`a ${author}`) + of(`k ${kind}`)) / 4);
}
export const aboutOf = ({ project, author, kind }: Kept["post"]): About => ({ project, author: author.handle, kind });

/** The order of “For you”: a day newer weighs as much as the whole taste, and what came together keeps its places. */
export function ordered(all: readonly Kept[], taste: Taste): Kept[] {
	const worth = new Map(
		all.map((each) => [each.id, each.added / DAY + (1 - each.place) * 0.8 + taste(aboutOf(each.post))]),
	);
	return all.toSorted((a, b) => worth.get(b.id)! - worth.get(a.id)! || (a.id < b.id ? -1 : 1));
}
