// Where each of many things is, followed as it changes and told at once: where a session's agents work, which folder a
// place's sessions start in. One that can't be read is known to be so, and is tried again.

import { type Context, type Ctx, type PiRoamPrincipal, reportError, withCancel } from "@earendil-works/pi-roam/v1";
import { over, soon } from "./limits.ts";

type Root = Ctx<PiRoamPrincipal>;
export type Place = { readonly machine: string; readonly folder: string };
/** Follows one until its context ends: tells where it is now, and each time that changes. */
export type Follow<Row> = (row: Row, tell: (places: readonly Place[]) => void, root: Root) => Promise<void>;
type Scope = (fn: (root: Root) => Promise<void>, context: Context) => Promise<unknown>;

/** How long until one that failed is tried again: twice as long each time, up to a minute. */
const AGAIN_MS = 2_000;
const MOST_MS = 60_000;
const keyOf = ({ machine, folder }: Place) => `${machine}\n${folder}`;
/** Those of `some` that aren't in `others`. */
const without = (some: readonly Place[], others: readonly Place[]) => {
	const keys = new Set(others.map(keyOf));
	return some.filter((place) => !keys.has(keyOf(place)));
};

export class Places<Row> {
	readonly #follow: Follow<Row>;
	/** Told of each place one came to or left, as it does. */
	readonly #stirred: (place: Place) => void;
	readonly #heard: () => void;
	#all: ReadonlyMap<string, readonly Place[] | null> = new Map();
	#ends: ReadonlyMap<string, () => void> = new Map();

	constructor(follow: Follow<Row>, stirred: (place: Place) => void, heard: () => void) {
		this.#follow = follow;
		this.#stirred = stirred;
		this.#heard = heard;
	}

	/** Where each is now; `null`: that isn't known. */
	get all(): ReadonlyMap<string, readonly Place[] | null> {
		return this.#all;
	}

	#set(key: string, places: readonly Place[] | null): void {
		const before = this.#all.get(key) ?? [];
		const now = places ?? [];
		for (const place of [...without(before, now), ...without(now, before)]) this.#stirred(place);
		this.#all = new Map([...this.#all, [key, places]]);
		this.#heard();
	}

	/** Follows those of `rows` alone, until `context` ends. */
	be(rows: ReadonlyMap<string, Row>, scope: Scope, context: Context): void {
		const gone = [...this.#ends].filter(([key]) => !rows.has(key));
		for (const [key, end] of gone) {
			end();
			for (const place of this.#all.get(key) ?? []) this.#stirred(place);
		}
		if (gone.length > 0) {
			this.#ends = new Map([...this.#ends].filter(([key]) => rows.has(key)));
			this.#all = new Map([...this.#all].filter(([key]) => rows.has(key)));
		}
		for (const [key, row] of rows) {
			if (this.#ends.has(key)) continue;
			const { context: own, cancel } = withCancel(context);
			this.#ends = new Map([...this.#ends, [key, cancel]]);
			this.#all = new Map([...this.#all, [key, null]]);
			void this.#keep(key, row, scope, own);
		}
	}

	async #keep(key: string, row: Row, scope: Scope, own: Context): Promise<void> {
		let wait = AGAIN_MS;
		const tell = (places: readonly Place[]) => {
			if (over(own)) return;
			wait = AGAIN_MS;
			this.#set(key, places);
		};
		while (!over(own)) {
			try {
				await scope((root) => this.#follow(row, tell, root), own);
			} catch (error) {
				if (over(own)) return;
				reportError("cleanup: where one works can't be read yet", error, own);
			}
			if (over(own)) return;
			this.#set(key, null);
			await soon(wait, own);
			wait = Math.min(MOST_MS, wait * 2);
		}
	}
}
