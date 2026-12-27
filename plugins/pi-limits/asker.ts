// Who is asked, and when: whose each sign-in is, rarely, and each account's limits on one of them, another when that one
// doesn't answer. A question that fails takes nobody away: only the word of the provider or the CLI does.
import type { Context } from "@earendil-works/pi-roam/v1";
import type { Account } from "./account.ts";
import { accountAt, isUnknown, type Knows, reached, type Source, type Told } from "./entries.ts";
import { type Ask, Poller } from "./poller.ts";
import { NoLimits } from "./read.ts";

/** What a source answers: its limits, and whose they are as far as it says. */
export type Answer = Told & { readonly account: Account | undefined };
/** How a source is asked. */
export type Asks = {
	readonly who: (source: Source, context: Context) => Promise<Account>;
	readonly limits: (source: Source, context: Context) => Promise<Answer>;
};

/** A percentage moves slowly, and the addresses that are not documented refuse who asks often. */
const PROVIDER_MS = 10 * 60_000;
/** A CLI starts for this one. */
const MACHINE_MS = 20 * 60_000;
/** Whose a sign-in is hardly ever changes; one asked for its limits says it again each time. */
const WHO_MS = 3 * 60 * 60_000;
const WHO_AGAIN_MS = 20 * 60_000;
/** One that didn't answer goes after the others of its account for this long. */
const REST_MS = 60 * 60_000;
/** How many of an account's are tried in one go. */
const TRIES = 3;

const MINUTE_MS = 60_000;
/** A window about to be renewed: what it says then is what matters. */
const untilRenewed = ({ windows }: Told): number =>
	Math.min(
		...windows.map(({ resetsAt }) => resetsAt + MINUTE_MS - Date.now()).filter((ms) => ms > MINUTE_MS),
		Number.POSITIVE_INFINITY,
	);

const everyMs = (source: Source | undefined) => (source?.machine === null ? PROVIDER_MS : MACHINE_MS);

export class Asker {
	readonly #ask: Asks;
	/** Whose each source is, and the limits of each account. */
	readonly #who: Poller<Account>;
	readonly #limits: Poller<Told>;
	readonly knows: Knows;
	/** What each page looks at, whose sources may be of the same accounts. */
	readonly #looked = new Map<object, readonly Source[]>();
	readonly #resting = new Map<string, number>();

	/** `say` hears how each question goes, by its key and one word. */
	constructor(ask: Asks, say: (line: string) => void) {
		this.#ask = ask;
		this.#who = new Poller((line) => say(`account of ${line}`), { pauseMs: 500 });
		this.#limits = new Poller(say, { mostMs: TRIES * MINUTE_MS });
		this.knows = { who: (source) => this.#who.known(source), limits: (key) => this.#limits.known(key) };
		this.#who.listen(() => {
			for (const [holder, sources] of this.#looked) this.#limits.want(holder, this.#limitsAsks(sources));
		});
	}

	listen(changed: () => void): () => void {
		const stops = [this.#who.listen(changed), this.#limits.listen(changed)];
		return () => {
			for (const stop of stops) stop();
		};
	}

	/** `holder` looks at `sources` from now on. */
	look(holder: object, sources: readonly Source[]): void {
		const before = this.#looked.get(holder);
		const there = new Set(before?.filter(reached).map(({ id }) => id));
		const back = before === undefined ? [] : sources.filter((each) => reached(each) && !there.has(each.id));
		this.#looked.set(holder, sources);
		this.#who.want(holder, this.#whoAsks(sources));
		this.#limits.want(holder, this.#limitsAsks(sources));
		// A machine that is on again: what failed while it was off needn't wait its turn.
		for (const source of back) {
			this.#resting.delete(source.id);
			if (this.knows.who(source.id)?.why === "offline") this.#who.hurry(source.id);
			const key = accountAt(source, this.knows)?.key;
			if (key !== undefined && this.knows.limits(key)?.state === "failed") this.#limits.hurry(key);
		}
	}

	leave(holder: object): void {
		this.#looked.delete(holder);
		this.#who.want(holder, []);
		this.#limits.want(holder, []);
	}

	/** Asks `sources` whose they are and the limits of `keys` now; an account that comes back is asked for its own then. */
	refresh(sources: readonly Source[], keys: readonly string[]): void {
		for (const { id } of sources) {
			this.#resting.delete(id);
			this.#who.hurry(id);
		}
		this.#limits.refresh(keys);
	}

	close(): void {
		this.#who.close();
		this.#limits.close();
	}

	/** Those of an account that can be asked now, whoever looks at them: first the ones that answered, Pi's own before. */
	#askable(key: string): Source[] {
		const all = new Map([...this.#looked.values()].flat().map((source) => [source.id, source]));
		const after = ({ id, machine }: Source) =>
			((this.#resting.get(id) ?? 0) > Date.now() ? 2 : 0) + (machine === null ? 0 : 1);
		return [...all.values()]
			.filter((source) => reached(source) && accountAt(source, this.knows)?.key === key)
			.sort((a, b) => after(a) - after(b));
	}
	/** An account's limits from one of its sources: another is asked only when that one doesn't answer. */
	async #askAccount(key: string, context: Context): Promise<Told> {
		let first: unknown;
		for (const source of this.#askable(key).slice(0, TRIES)) {
			try {
				const { account, ...told } = await this.#ask.limits(source, context);
				if (account?.key === key) {
					this.#resting.delete(source.id);
					return told;
				}
				// Another has signed in there since, or it doesn't say who: it is asked, and nobody is taken away meanwhile.
				if (account === undefined) this.#who.hurry(source.id);
				else this.#who.tell(source.id, account);
				this.#resting.set(source.id, Date.now() + REST_MS);
				first ??= new NoLimits("network");
			} catch (error) {
				first ??= error;
				const { why, waitMs } = error instanceof NoLimits ? error : new NoLimits("network");
				if (why === "signIn") this.#who.hurry(source.id);
				this.#resting.set(source.id, Date.now() + Math.max(REST_MS, waitMs));
				// It asked the account to wait, by whichever way.
				if (why === "tooMany") throw error;
			}
		}
		throw first ?? new NoLimits("offline");
	}
	async #askAlone(source: Source, context: Context): Promise<Told> {
		try {
			const { account, ...told } = await this.#ask.limits(source, context);
			if (account !== undefined) this.#who.tell(source.id, account);
			return told;
		} catch (error) {
			if (error instanceof NoLimits && error.why === "signIn") this.#who.hurry(source.id);
			throw error;
		}
	}

	#whoAsks(sources: readonly Source[]): Ask<Account>[] {
		return (
			sources
				.filter((source) => source.family !== null && reached(source))
				// Pi's own first: it answers at once, and names the account.
				.sort((a, b) => Number(a.machine !== null) - Number(b.machine !== null))
				.map((source) => ({
					...{ key: source.id, everyMs: WHO_MS, againMs: WHO_AGAIN_MS },
					read: async (context) => {
						const before = this.knows.who(source.id);
						const account = await this.#ask.who(source, context);
						// Back after a failure or signed in again: its limits needn't wait for what they were put off.
						if (before !== undefined && before.why !== "none") {
							this.#resting.delete(source.id);
							this.#limits.hurry(account.key);
						}
						return account;
					},
				}))
		);
	}
	#limitsAsks(sources: readonly Source[]): Ask<Told>[] {
		const keys = new Set(sources.filter(reached).flatMap((source) => accountAt(source, this.knows)?.key ?? []));
		return [
			...[...keys].map((key) => ({
				...{ key, everyMs: everyMs(this.#askable(key)[0]), soonerMs: untilRenewed },
				read: (context: Context) => this.#askAccount(key, context),
			})),
			...sources
				.filter((source) => isUnknown(source, this.knows))
				.map((source) => ({
					...{ key: source.id, everyMs: everyMs(source), soonerMs: untilRenewed },
					read: (context: Context) => this.#askAlone(source, context),
				})),
		];
	}
}
