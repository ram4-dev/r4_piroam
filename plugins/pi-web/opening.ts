// What is seen of a site that comes through the bridge, from the moment it is asked for (`DESIGN.md`). Each opening has a
// number, and what is told of another one counts for nothing. No page and no network in here.

export type Failure = "" | "down" | "elsewhere" | "big";
/** What the server says of the opening it has now; `run` 0: none, as after Pi started again. */
export type Said = {
	readonly run: number;
	readonly entered: boolean;
	readonly came: boolean;
	readonly failed: Failure;
	readonly asked: boolean;
};
/** The page that was opened, and all that is known of it: it goes with it. */
export type Page = {
	readonly url: string;
	readonly run: number;
	/** The server named it. */
	readonly isSeen: boolean;
	readonly entered: boolean;
	readonly came: boolean;
	readonly failed: Failure;
	/** It asked for the script with the copy. */
	readonly asked: boolean;
	/** Pi's page doesn't frame its address until it loads again. */
	readonly isBlocked: boolean;
};
/** `anyway`: without asking the page for what it saved last. `past`: also with what Pi has, whatever is left. */
export type How = "asking" | "anyway" | "past";
export type State = {
	readonly round: number;
	readonly how: How;
	/** The browser is on Pi's machine, as far as is known. */
	readonly isLocal: boolean;
	/**
	 * `settling`: what the one before saved is on its way to Pi, and its page stays. `asking`: Pi's server is getting it
	 * ready. `open`: it has a page. `refused`: Pi couldn't, and is asked again in a moment, or not (`tries`).
	 */
	readonly stage: "settling" | "asking" | "open" | "refused";
	readonly page: Page | undefined;
	readonly error: string;
	readonly isLate: boolean;
	/** How many it opened by itself since somebody asked. */
	readonly tries: number;
	readonly said: Said;
};
export type Event =
	| { readonly kind: "again"; readonly how?: How; readonly isLocal?: boolean }
	| { readonly kind: "settled"; readonly round: number }
	| { readonly kind: "opened"; readonly round: number; readonly url: string; readonly run: number }
	/** `isFinal`: it was said why, and asking again changes nothing. */
	| { readonly kind: "refused"; readonly round: number; readonly error: string; readonly isFinal: boolean }
	| { readonly kind: "said"; readonly said: Said }
	/** The person goes on with the page there is, and nothing is opened. */
	| { readonly kind: "stayed" }
	| { readonly kind: "blocked"; readonly url: string }
	| { readonly kind: "timer"; readonly round: number; readonly timer: Timer };
/** `far`: long enough for whatever it is. `near`: for a bridge on this machine. `lost`: for the server to name it. */
export type Timer = "far" | "near" | "lost" | "retry";
export const TIMERS: Record<Timer, number> = { far: 25_000, near: 6_000, lost: 4_000, retry: 1_500 };
const TRIES = 6;

export const NOTHING: Said = { run: 0, entered: false, came: false, failed: "", asked: false };
export const begun = (isLocal: boolean): State => ({
	...{ round: 1, how: "asking", isLocal, stage: "settling" },
	...{ page: undefined, error: "", isLate: false, tries: 0, said: NOTHING },
});

/** Another opening. The page there is stays until what it saved is settled. */
const another = (state: State, { tries, how = "asking", isLocal = state.isLocal }: Partial<State>): State => ({
	...state,
	...{ round: state.round + 1, stage: "settling", error: "", isLate: false },
	...{ tries: tries ?? 0, how, isLocal },
});
/** Opened again by itself, as many times as it may; after that, it is said. */
const byItself = (state: State, isLocal = state.isLocal): State =>
	state.tries < TRIES ? another(state, { tries: state.tries + 1, isLocal }) : { ...state, isLate: true };

/** What the server says, put on the page it is of. */
function heard(state: State): State {
	const { page, said } = state;
	if (page === undefined) return state;
	if (said.run === page.run) {
		const came = page.came || said.came;
		const next = { ...page, isSeen: true, entered: page.entered || said.entered, asked: page.asked || said.asked };
		return {
			...state,
			tries: came ? 0 : state.tries,
			page: { ...next, came, failed: came ? "" : said.failed },
		};
	}
	// It had it, and has nothing now: Pi started again, or the plugin did.
	const isGone = said.run === 0 && page.isSeen && state.stage === "open";
	return isGone ? byItself({ ...state, page: { ...page, isSeen: false } }) : state;
}

export function step(state: State, event: Event): State {
	if ("round" in event && event.round !== state.round) return state;
	switch (event.kind) {
		case "again":
			return another(state, event);
		case "settled":
			return state.stage === "settling" ? { ...state, stage: "asking", page: undefined } : state;
		case "opened": {
			if (state.stage !== "asking") return state;
			const { url, run } = event;
			const page = { ...NOTHING, url, run, isSeen: false, isBlocked: false };
			return heard({ ...state, stage: "open", page });
		}
		case "refused":
			if (state.stage !== "asking" && state.stage !== "settling") return state;
			return { ...state, stage: "refused", error: event.error, tries: event.isFinal ? TRIES : state.tries };
		case "said":
			return heard({ ...state, said: event.said });
		case "stayed":
			return state.stage === "settling" && state.page !== undefined ? heard({ ...state, stage: "open" }) : state;
		case "blocked":
			return state.page?.url === event.url ? { ...state, page: { ...state.page, isBlocked: true } } : state;
		case "timer":
			if (!timersOf(state).includes(event.timer)) return state;
			if (event.timer === "far") return { ...state, isLate: true };
			return byItself(state, event.timer === "near" ? false : state.isLocal);
	}
}

/** What is waited for now, each for no longer than it says. */
export function timersOf({ stage, page, isLocal, isLate, tries }: State): readonly Timer[] {
	if (stage === "refused") return tries < TRIES ? ["retry"] : [];
	if (isLate) return [];
	if (stage === "asking") return ["far"];
	if (stage !== "open" || page === undefined || page.came || page.isBlocked || page.failed !== "") return [];
	if (!page.isSeen) return ["lost"];
	return isLocal && !page.entered ? ["near"] : ["far"];
}

export type View =
	| { readonly kind: "page" | "question" | "blocked" | "opening" }
	| { readonly kind: "failed"; readonly why: Exclude<Failure, ""> | "late" | "refused"; readonly error: string };
/** The one place that says what is over the panel. */
export function view(state: State, isAsked: boolean): View {
	const { stage, page, error, isLate, tries } = state;
	if (page?.came === true) return { kind: "page" };
	if (isAsked) return { kind: "question" };
	if (stage === "settling" || stage === "asking")
		return isLate ? { kind: "failed", why: "late", error: "" } : { kind: "opening" };
	if (stage === "refused") return tries < TRIES ? { kind: "opening" } : { kind: "failed", why: "refused", error };
	if (page?.isBlocked === true) return { kind: "blocked" };
	if (page !== undefined && page.failed !== "") return { kind: "failed", why: page.failed, error: "" };
	return isLate ? { kind: "failed", why: "late", error: "" } : { kind: "opening" };
}

export type Clock = (run: () => void, ms: number) => () => void;
const byTheClock: Clock = (run, ms) => {
	const timer = setTimeout(run, ms);
	return () => clearTimeout(timer);
};
/** The openings of one panel, one after another: keeps the state, its clocks, and has each one done (`open`). */
export class Openings {
	#state: State;
	readonly #open: (state: State) => void;
	readonly #changed: (state: State) => void;
	readonly #clock: Clock;
	readonly #timers = new Map<string, () => void>();
	#isOver = false;

	constructor(isLocal: boolean, open: (state: State) => void, changed: (state: State) => void, clock = byTheClock) {
		this.#state = begun(isLocal);
		this.#open = open;
		this.#changed = changed;
		this.#clock = clock;
	}
	get state(): State {
		return this.#state;
	}
	begin(): void {
		this.#open(this.#state);
	}
	tell(event: Event): void {
		if (this.#isOver) return;
		const before = this.#state;
		this.#state = step(before, event);
		if (this.#state === before) return;
		const { round } = this.#state;
		const wanted = new Set(timersOf(this.#state).map((timer) => `${round} ${timer}`));
		for (const [key, stop] of this.#timers) {
			if (wanted.has(key)) continue;
			stop();
			this.#timers.delete(key);
		}
		for (const timer of timersOf(this.#state)) {
			const key = `${round} ${timer}`;
			if (this.#timers.has(key)) continue;
			const ended = () => {
				this.#timers.delete(key);
				this.tell({ kind: "timer", round, timer });
			};
			this.#timers.set(key, this.#clock(ended, TIMERS[timer]));
		}
		this.#changed(this.#state);
		if (round !== before.round) this.#open(this.#state);
	}
	end(): void {
		this.#isOver = true;
		for (const stop of this.#timers.values()) stop();
		this.#timers.clear();
	}
}
