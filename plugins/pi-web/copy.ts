// The rules of what a site saves (`DESIGN.md`): what one opening of a panel has, what Pi confirmed, what is still to be
// sent and what waits for the person to choose. No page and no network in here: `journal` is what outlives the page, and
// `keep` is Pi.

import type { Moved, Sender } from "./sender.ts";

/** One thing that Pi hasn't confirmed: the last that opening `by` saved, from revision `base` on. */
export type Entry = {
	readonly by: string;
	readonly seq: number;
	readonly base: number;
	readonly text: string;
	readonly at: number;
};
/** What outlives the page, of one person and site. */
export type Journal = {
	all(): Promise<readonly Entry[]>;
	/** In the place of what `by` had there. */
	put(entry: Entry): Promise<void>;
	/** Takes out that very one: a later one of the same opening stays. */
	drop(entry: Pick<Entry, "by" | "seq">): Promise<void>;
	/** The openings that go on now, in any tab. */
	live(): Promise<ReadonlySet<string>>;
};
/**
 * `rev` and `at`: of what Pi has. `newer`: that isn't what was sent started from; `gone`: the person deleted it. `big`:
 * it starts from there, and doesn't fit.
 */
export type Answer = {
	readonly kind: "kept" | "newer" | "gone" | "big";
	readonly rev: number;
	readonly at: number;
};
export type Pi = (entry: Entry, moved: Moved) => Promise<Answer>;

/** What Pi has: revision `rev`, number `seq` of opening `by`; of one deleted, by nobody. Numbers never come back. */
type Row = { readonly rev: number; readonly by: string; readonly seq: number };
/**
 * Pi's side of the second rule. `write`: it starts from the last one Pi handed over (`base`), or follows an earlier one
 * of the same opening, whose confirmation got lost. `had`: a later one of that opening went over it already.
 */
export function verdict(row: Row | undefined, sent: Omit<Entry, "text" | "at">): "write" | "had" | "newer" {
	if (row === undefined) return "write";
	if (row.by === sent.by) return sent.seq > row.seq ? "write" : "had";
	return row.rev === sent.base ? "write" : "newer";
}

/** `newer`: Pi has another, saved `at`; `gone`: it was deleted there then. `silent`: the page doesn't say what it has now. */
export type Question =
	| { readonly kind: "newer" | "gone"; readonly entry: Entry; readonly rev: number; readonly at: number }
	| { readonly kind: "silent" };
export type CopyState = {
	/** Pi hasn't confirmed what was saved a while ago. */
	readonly isLate: boolean;
	/** What was saved last is only in this browser, as it doesn't fit in Pi. */
	readonly isBig: boolean;
	/** What was saved last isn't even in the journal: it goes with the page. */
	readonly isLoose: boolean;
	readonly question: Question | undefined;
};
export const CALM: CopyState = { isLate: false, isBig: false, isLoose: false, question: undefined };
/** `start`: opened from this and not from Pi's. `wait`: not yet, the state says why. */
export type Ready = { readonly kind: "open"; readonly start: Entry | undefined } | { readonly kind: "wait" };

export type Parts = {
	readonly by: string;
	readonly journal: Journal;
	readonly keep: Pi;
	/** The panel's: every opening of it sends by the same one. */
	readonly sender: Sender;
	readonly changed: (state: CopyState) => void;
	readonly now?: () => number;
	/** How long Pi may take to confirm before it is told. */
	readonly patience?: number;
};
const PATIENCE_MS = 10_000;

export class Copies {
	readonly by: string;
	readonly #parts: Parts;
	readonly #patience: number;
	#state = CALM;
	/** The revision the page said it has; `undefined`: it didn't. Nothing is sent before. */
	#base: number | undefined;
	#seq = 0;
	/** What this opening saved and Pi hasn't confirmed. */
	#own: Entry | undefined;
	/** Every write of the journal, one after another. */
	#writes: Promise<unknown> = Promise.resolve();
	#sending: Promise<void> | undefined;
	#settling: Promise<Ready> | undefined;
	#isOver = false;

	constructor(parts: Parts) {
		this.by = parts.by;
		this.#parts = parts;
		this.#patience = parts.patience ?? PATIENCE_MS;
	}
	get state(): CopyState {
		return this.#state;
	}
	#say(what: Partial<CopyState>): void {
		this.#state = { ...this.#state, ...what };
		if (!this.#isOver) this.#parts.changed(this.#state);
	}
	#now = (): number => (this.#parts.now ?? Date.now)();

	/** The page has revision `rev`, whole. */
	got(rev: number): void {
		this.#base = rev;
	}
	/** The page has something of its own that didn't start from what Pi handed over. */
	stray(text: string): Promise<void> {
		this.#base = -1;
		return this.saved(text);
	}
	/** The site saved: written down first, then sent. */
	async saved(text: string): Promise<void> {
		if (this.#base === undefined || this.#isOver) return;
		this.#seq += 1;
		const entry = { by: this.by, seq: this.#seq, base: this.#base, text, at: this.#now() };
		this.#own = entry;
		await this.#write(entry);
		void this.#send();
	}
	/** What an opening before this one left, taken over by this one: the page starts from it. */
	async adopt(entry: Entry): Promise<void> {
		this.#seq += 1;
		const own = { ...entry, by: this.by, seq: this.#seq };
		this.#own = own;
		await this.#write(own);
		if (!this.#state.isLoose) await this.#parts.journal.drop(entry);
		this.#say({ isBig: true });
	}
	#write(entry: Entry): Promise<void> {
		const work = this.#writes.then(async () => {
			// A later one is on its way there.
			if (this.#own !== undefined && this.#own.seq > entry.seq) return;
			const isLoose = await this.#parts.journal.put(entry).then(
				() => false,
				() => true,
			);
			if (isLoose !== this.#state.isLoose) this.#say({ isLoose });
		});
		this.#writes = work;
		return work;
	}

	/** Sends what is left until Pi confirms the last, or there is something to choose. */
	#send(): Promise<void> {
		this.#sending ??= this.#sendAll().finally(() => {
			this.#sending = undefined;
		});
		return this.#sending;
	}
	async #sendAll(): Promise<void> {
		while (this.#own !== undefined && this.#state.question === undefined && !this.#isOver) {
			const entry: Entry = this.#own;
			const answer = await this.#ask(entry);
			if (answer !== undefined && !(await this.#heard(entry, answer))) return;
		}
	}
	/** Pi's answer. `undefined`: it didn't get there, and is to be asked again. */
	async #ask(entry: Entry): Promise<Answer | undefined> {
		let isDone = false;
		const late = new Promise<void>((resolve) => setTimeout(resolve, this.#patience)).then(() => {
			if (!isDone) this.#say({ isLate: true });
		});
		const { keep, sender } = this.#parts;
		const answer = await sender
			.send(
				`${entry.by} ${entry.seq} ${entry.base}`,
				(moved) => keep(entry, moved),
				() => !this.#isOver,
			)
			// Refused at once is no reason to ask again at once.
			.catch(() => late.then(() => undefined));
		isDone = true;
		if (answer !== undefined && this.#state.isLate) this.#say({ isLate: false });
		return answer;
	}
	/** Whether there may be more to send. */
	async #heard(entry: Entry, { kind, rev, at }: Answer): Promise<boolean> {
		if (kind === "newer" || kind === "gone") {
			this.#say({ question: { kind, entry, rev, at } });
			return false;
		}
		if (kind === "big") {
			// It follows what Pi has: from here on, that is what it starts from.
			this.#base = rev;
			if (this.#own !== undefined) this.#own = { ...this.#own, base: rev };
			this.#say({ isBig: true });
			// The next that is saved may fit; this one won't.
			return this.#own !== undefined && this.#own.seq > entry.seq;
		}
		if (entry.by === this.by) {
			this.#base = rev;
			if (this.#own?.seq === entry.seq) this.#own = undefined;
			else if (this.#own !== undefined) this.#own = { ...this.#own, base: rev };
		}
		await this.#drop(entry);
		if (this.#own === undefined && (this.#state.isBig || this.#state.isLoose))
			this.#say({ isBig: false, isLoose: false });
		return true;
	}
	#drop(entry: Entry): Promise<void> {
		const work = this.#writes.then(() => this.#parts.journal.drop(entry)).catch(() => undefined);
		this.#writes = work;
		return work;
	}

	/**
	 * Before the site is opened, or opened again: everything not confirmed is, or is asked about. Nothing is opened over
	 * what is still to be resolved. Asked for again meanwhile, it is the same one.
	 */
	settle(): Promise<Ready> {
		this.#settling ??= this.#settle().finally(() => {
			this.#settling = undefined;
		});
		return this.#settling;
	}
	async #settle(): Promise<Ready> {
		await this.#writes;
		if (this.#state.question !== undefined) return { kind: "wait" };
		const { journal } = this.#parts;
		// Too big for Pi, and nothing newer there: what the site opens with. Of two, the last; the other waits its turn.
		const big: Entry[] = [];
		for (;;) {
			const [all, live] = await Promise.all([journal.all().catch(() => []), journal.live()]);
			const [entry] = all
				.filter(({ by }) => by !== this.by && !live.has(by) && !big.some((each) => each.by === by))
				.toSorted((a, b) => a.at - b.at);
			if (entry === undefined) break;
			const answer = await this.#ask(entry);
			if (this.#isOver) return { kind: "wait" };
			if (answer === undefined) continue;
			if (answer.kind === "big") big.push({ ...entry, base: answer.rev });
			else await this.#heard(entry, answer);
			if (this.#state.question !== undefined) return { kind: "wait" };
		}
		await this.#send();
		if (this.#state.question !== undefined || this.#isOver) return { kind: "wait" };
		if (this.#own !== undefined) big.push(this.#own);
		return { kind: "open", start: big.toSorted((a, b) => a.at - b.at).at(-1) };
	}
	/** The page doesn't answer: whether it is opened again all the same is the person's to say. */
	silent(): void {
		this.#say({ question: { kind: "silent" } });
	}
	/** `mine`: what is here goes over what Pi was said to have, and over nothing later. Else it is given up. */
	async choose(mine: boolean): Promise<void> {
		const { question } = this.#state;
		if (question === undefined) return;
		if (question.kind === "silent") {
			this.#say({ question: undefined });
			// What was left goes on its way: nothing was sent while it was asked.
			void this.#send();
			return;
		}
		const { rev } = question;
		// While it was asked the site may have saved more.
		const entry = this.#own?.by === question.entry.by ? this.#own : question.entry;
		if (!mine) {
			if (entry === this.#own) this.#own = undefined;
			await this.#drop(entry);
			return this.#say({ question: undefined, isBig: false });
		}
		const over = { ...entry, base: rev };
		if (entry === this.#own) {
			this.#base = rev;
			this.#own = over;
			await this.#write(over);
		} else await this.#parts.journal.put(over).catch(() => undefined);
		this.#say({ question: undefined });
		void this.#send();
	}
	/** This opening ends. What it had stays in the journal, for the next. */
	end(): void {
		this.#isOver = true;
	}
}
