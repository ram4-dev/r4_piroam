// Where each of many things is, followed as it changes and told at once: where a session's agents work, which folder a
// place's sessions start in. Each is followed anew from time to time, and the follow before is let go only once the new
// one told. One that can't be read is known to be so, and is tried again.

import { type Context, type Ctx, type PiRoamPrincipal, reportError, withCancel } from "@earendil-works/pi-roam/v1";
import { over, soon, within } from "./limits.ts";

type Root = Ctx<PiRoamPrincipal>;
export type Place = { readonly machine: string; readonly folder: string };
/** Follows one until its context ends: tells where it is now, and each time that changes. */
export type Follow<Row> = (row: Row, tell: (places: readonly Place[]) => void, root: Root) => Promise<void>;
type Scope = (fn: (root: Root) => Promise<void>, context: Context) => Promise<unknown>;

export type PlacesOn = {
	readonly now: () => number;
	/** One came to `place`, or left it. */
	readonly stirred: (place: Place) => void;
	readonly heard: () => void;
	/** One couldn't be read, or wasn't for too long: something may have gone by unseen. */
	readonly broke: () => void;
	/** How often each is followed anew. */
	readonly anewMs: number;
	/** What is older says nothing. */
	readonly lateMs: number;
};

/** How long until one that failed is tried again: twice as long each time, up to a minute. */
const AGAIN_MS = 2_000;
const MOST_MS = 60_000;
/** How long one may take to tell for the first time. */
const FIRST_MS = 30_000;
/** One that is being archived fails a moment before it is known to be gone. */
const GRACE_MS = 1_000;

type One = {
	/** The last it told. */
	readonly places: readonly Place[];
	/** When it was last read; 0: it wasn't yet. */
	readonly at: number;
	/** Whether that is of now. */
	readonly known: boolean;
	/** It couldn't be read. */
	readonly failed: boolean;
};
const NONE: One = { places: [], at: 0, known: false, failed: false };

const keyOf = ({ machine, folder }: Place) => `${machine}\n${folder}`;
/** Those of `some` that aren't in `others`. */
const without = (some: readonly Place[], others: readonly Place[]) => {
	const keys = new Set(others.map(keyOf));
	return some.filter((place) => !keys.has(keyOf(place)));
};

export class Places<Row> {
	readonly #follow: Follow<Row>;
	readonly #on: PlacesOn;
	#ones: ReadonlyMap<string, One> = new Map();
	#ends: ReadonlyMap<string, () => void> = new Map();

	constructor(follow: Follow<Row>, on: PlacesOn) {
		this.#follow = follow;
		this.#on = on;
	}

	/** Where each is now; `null`: that isn't known. */
	get all(): ReadonlyMap<string, readonly Place[] | null> {
		return new Map([...this.#ones].map(([key, { places, known }]) => [key, known ? places : null]));
	}

	/** When the one read longest ago was; 0: one couldn't be. One that is new counts once it told. */
	get at(): number {
		const ones = [...this.#ones.values()];
		if (ones.some(({ failed }) => failed)) return 0;
		return Math.min(this.#on.now(), ...ones.flatMap(({ at }) => (at === 0 ? [] : [at])));
	}

	#set(key: string, one: Partial<One>): void {
		this.#ones = new Map([...this.#ones, [key, { ...(this.#ones.get(key) ?? NONE), ...one }]]);
		this.#on.heard();
	}

	/** `first`: of a follow that begins; from one that began before the last failure, it says what stirred and no more. */
	#tell(key: string, places: readonly Place[], first: boolean): void {
		const { places: had, at, known, failed } = this.#ones.get(key) ?? NONE;
		const now = this.#on.now();
		// Unknown for a while, it may have been anywhere, and back.
		const before = known ? had : [];
		const stirred = known ? [...without(before, places), ...without(places, before)] : [...had, ...places];
		for (const place of stirred) this.#on.stirred(place);
		if (failed || (at > 0 && now - at > this.#on.lateMs)) this.#on.broke();
		if (first) this.#set(key, { places, at: now, known: true, failed: false });
		else this.#set(key, { places });
	}

	/** Follows those of `rows` alone, until `context` ends. */
	be(rows: ReadonlyMap<string, Row>, scope: Scope, context: Context): void {
		const gone = [...this.#ends].filter(([key]) => !rows.has(key));
		for (const [key, end] of gone) {
			end();
			for (const place of this.#ones.get(key)?.places ?? []) this.#on.stirred(place);
		}
		if (gone.length > 0) {
			this.#ends = new Map([...this.#ends].filter(([key]) => rows.has(key)));
			this.#ones = new Map([...this.#ones].filter(([key]) => rows.has(key)));
		}
		for (const [key, row] of rows) {
			if (this.#ends.has(key)) continue;
			const { context: own, cancel } = withCancel(context);
			this.#ends = new Map([...this.#ends, [key, cancel]]);
			this.#ones = new Map([...this.#ones, [key, NONE]]);
			void this.#keep(key, row, scope, own);
		}
	}

	async #keep(key: string, row: Row, scope: Scope, own: Context): Promise<void> {
		let last: () => void = () => undefined;
		let wait = AGAIN_MS;
		while (!over(own)) {
			const { context: turn, cancel } = withCancel(own);
			const first = Promise.withResolvers<void>();
			let told = false;
			const tell = (places: readonly Place[]) => {
				if (over(turn)) return;
				this.#tell(key, places, !told);
				told = true;
				first.resolve();
			};
			const ended = scope((root) => this.#follow(row, tell, root), turn).then(() => {
				throw new Error("it ended");
			});
			ended.catch(() => undefined);
			try {
				await within("where one works", Promise.race([first.promise, ended]), FIRST_MS);
				last();
				last = cancel;
				wait = AGAIN_MS;
				// Not all at once: there may be hundreds.
				await Promise.race([soon(this.#on.anewMs * (0.75 + Math.random() / 4), own), ended]);
			} catch (error) {
				// One before it goes on, if it does: it may still tell of something.
				if (last !== cancel) cancel();
				if (over(own)) break;
				this.#set(key, { known: false });
				await soon(GRACE_MS, own);
				if (over(own)) break;
				reportError("cleanup: where one works can't be read yet", error, own);
				this.#set(key, { failed: true });
				this.#on.broke();
				await soon(wait, own);
				wait = Math.min(MOST_MS, wait * 2);
			}
		}
		last();
	}
}
