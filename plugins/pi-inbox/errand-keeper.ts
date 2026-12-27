// Whose errands there are and how each goes. With nothing of Pi's: who makes a session, gives it words and hears of it
// is told from outside (errands.server.ts).

import type { PersonId } from "@earendil-works/pi-roam/v1";
import type { Asked, Errand } from "./errand-contract.ts";

/** One that is over is forgotten after so long; and any, much later. */
const SEEN_MS = 7 * 86_400_000;
const OLD_MS = 60 * 86_400_000;
/** Idle, with no answer, for so long: it won't come. What was just placed takes a moment to begin. */
const GRACE_MS = 15_000;
/** What the person reads when it can't be given: said as it is. */
export class NotGiven extends Error {}

export type Heard = { readonly state: "waiting" | "working" | "answered" | "ended" | "unknown" };
/** Who asks, as Pi says it. */
export type By = { readonly person: PersonId; readonly name: string };
export type Parts = {
	readonly keep: {
		readonly put: (person: PersonId, errand: Errand) => Promise<void>;
		readonly drop: (person: PersonId, ids: readonly string[]) => Promise<void>;
	};
	/** The session it is for: made now, or the one there is, if the person may ask something of it. */
	readonly session: (by: By, asked: Asked) => Promise<{ readonly session: string; readonly name: string }>;
	/** As the person. The same `id` is placed once. */
	readonly send: (by: By, session: string, asked: Asked) => Promise<void>;
	/** How each of these sessions is, from what Pi knows without waking any; left out: it is gone. */
	readonly facts: (sessions: readonly string[]) => Promise<ReadonlyMap<string, "working" | "idle" | "failed">>;
	/** Lets that session read what the errand is about, and says through which thing. */
	readonly open: (by: By, session: string) => Promise<string>;
	readonly shut: (session: string, reading: string) => Promise<void>;
	/** Whether the person put it away, as an archived mail; `false` where nobody knows. */
	readonly away: (person: PersonId, of: Pick<Errand, "source" | "conversation">) => Promise<boolean>;
	/** Gives a session made for an errand what any other has. */
	readonly unlock: (session: string) => Promise<void>;
	readonly hear: (session: string, id: string) => Promise<Heard>;
	readonly changed: () => void;
	readonly now?: () => number;
	readonly heard?: (error: unknown) => void;
};
type Mine = { readonly errands: Map<string, Errand> };

export class ErrandKeeper {
	readonly #parts: Parts;
	readonly #people = new Map<PersonId, Mine>();
	readonly #now: () => number;
	/** Since when each is idle with no answer. */
	readonly #lost = new Map<string, number>();
	/** One at a time, each person's: a second press finds the first. */
	readonly #turns = new Map<PersonId, Promise<unknown>>();
	#looking: Promise<void> | undefined;
	constructor(parts: Parts) {
		this.#parts = parts;
		this.#now = parts.now ?? Date.now;
	}
	load(errands: readonly { readonly person: PersonId; readonly errand: Errand }[]): void {
		for (const { person, errand } of errands) this.#of(person).errands.set(errand.id, errand);
	}
	#of(person: PersonId): Mine {
		const mine = this.#people.get(person) ?? { errands: new Map() };
		this.#people.set(person, mine);
		return mine;
	}
	view(person: PersonId) {
		const { errands } = this.#of(person);
		return {
			errands: [...errands.values()].sort((a, b) => b.at - a.at),
		};
	}
	get busy(): boolean {
		return [...this.#people.values()].some(({ errands }) => [...errands.values()].some(isFollowed));
	}
	async #put(person: PersonId, errand: Errand): Promise<Errand> {
		await this.#parts.keep.put(person, errand);
		this.#of(person).errands.set(errand.id, errand);
		this.#parts.changed();
		return errand;
	}
	give(by: By, asked: Asked): Promise<Errand> {
		const { person } = by;
		const turn = (this.#turns.get(person) ?? Promise.resolve()).then(() => this.#give(by, asked));
		this.#turns.set(
			person,
			turn.catch(() => undefined),
		);
		return turn;
	}
	async #give(by: By, asked: Asked): Promise<Errand> {
		const { person } = by;
		const mine = this.#of(person);
		const before = mine.errands.get(asked.id);
		if (before !== undefined && before.state !== "starting") return before;
		const { id, source, conversation, who, subject, whom } = asked;
		// Made already and not told yet: that one, and not another.
		let at = before ?? {
			...{ id, source, conversation, who, subject, seen: false, over: false, ended: 0, at: this.#now() },
			...{
				own: whom.to === "new",
				locked: whom.to === "new",
				reading: "",
				written: "",
				away: await this.#parts.away(person, asked),
			},
			...{ state: "starting" as const, ...(await this.#parts.session(by, asked)) },
		};
		if (before === undefined) await this.#put(person, at);
		if (asked.reads && at.reading === "")
			at = await this.#put(person, { ...at, reading: await this.#parts.open(by, at.session) });
		await this.#parts.send(by, at.session, asked);
		// What was asked before of the same is over: this is who has it.
		const old = [...mine.errands.values()].filter(
			(each) => each.id !== id && each.source === source && each.conversation === conversation,
		);
		if (old.length > 0) {
			await this.#parts.keep.drop(
				person,
				old.map(({ id }) => id),
			);
			for (const each of old) {
				mine.errands.delete(each.id);
				await this.#shut(each);
			}
		}
		return this.#put(person, { ...at, state: "working" });
	}
	/** Of the person's own: nobody else's are found. */
	one(person: PersonId, id: string): Errand | undefined {
		return this.#of(person).errands.get(id);
	}
	/** Whose and which it is that is read through that thing. */
	through(reading: string): { person: PersonId; errand: Errand } | undefined {
		if (reading === "") return undefined;
		for (const [person, { errands }] of this.#people)
			for (const errand of errands.values()) if (errand.reading === reading) return { person, errand };
		return undefined;
	}
	/** What says that it may not read any more is `reading`: the thing itself goes after. */
	async #shut({ session, reading }: Errand): Promise<void> {
		if (reading !== "") await this.#parts.shut(session, reading).catch((error) => this.#parts.heard?.(error));
	}
	async cut(person: PersonId, id: string, over = false): Promise<void> {
		const errand = this.one(person, id);
		if (errand === undefined || (errand.reading === "" && (!over || errand.over))) return;
		await this.#put(person, { ...errand, reading: "", ...(over ? { over, seen: true } : {}) });
		await this.#shut(errand);
	}
	async work(person: PersonId, id: string): Promise<void> {
		const errand = this.one(person, id);
		if (errand?.locked !== true) return;
		await this.#parts.unlock(errand.session);
		await this.#put(person, { ...this.one(person, id)!, locked: false });
	}
	/** Put away after it was given, from wherever: it is read no more. Gives whether it is so. */
	async put(person: PersonId, errand: Errand): Promise<boolean> {
		if (errand.reading === "" || errand.away || !(await this.#parts.away(person, errand))) return false;
		await this.cut(person, errand.id, true);
		return true;
	}
	async write(reading: string, text: string): Promise<void> {
		const at = this.through(reading);
		if (at !== undefined) await this.#put(at.person, { ...at.errand, written: text });
	}
	/** Once, whoever comes first: two pages don't both put it. */
	async take(person: PersonId, id: string): Promise<string> {
		const errand = this.one(person, id);
		if (errand === undefined || errand.written === "") return "";
		const { written } = errand;
		this.#of(person).errands.set(id, { ...errand, written: "" });
		await this.#put(person, { ...this.one(person, id)!, written: "" });
		return written;
	}
	async see(person: PersonId, id: string, seen: boolean): Promise<void> {
		const errand = this.one(person, id);
		if (errand !== undefined && errand.seen !== seen)
			// Taken back, it is there to be told again; what it could read stays cut.
			await this.#put(person, { ...errand, seen, ...(seen ? {} : { over: false }) });
	}
	/** Two at once are one. */
	look(): Promise<void> {
		this.#looking ??= this.#look()
			.catch((error: unknown) => this.#parts.heard?.(error))
			.finally(() => {
				this.#looking = undefined;
			});
		return this.#looking;
	}
	async #look(): Promise<void> {
		const all = [...this.#people].flatMap(([person, { errands }]) =>
			[...errands.values()].map((errand) => ({ person, errand })),
		);
		const now = this.#now();
		for (const { person, errand } of all) {
			const { ended, over, at, id } = errand;
			if (!(over && now - ended > SEEN_MS) && now - at <= OLD_MS) continue;
			await this.#parts.keep.drop(person, [id]);
			this.#of(person).errands.delete(id);
			await this.#shut(errand);
		}
		const open = all.filter(({ errand }) => isFollowed(errand) && errand.state !== "starting");
		if (open.length === 0) return;
		const facts = await this.#parts.facts([...new Set(open.map(({ errand }) => errand.session))]);
		for (const { person, errand } of open)
			try {
				const { session, id } = errand;
				const how = facts.get(session);
				if (how === undefined && errand.reading !== "") await this.cut(person, id);
				else if (await this.put(person, errand)) continue;
				const ended = errand.state !== "working";
				if (how === "working") {
					this.#lost.delete(id);
					// The person went on talking with it.
					const now = this.one(person, id);
					if (ended && errand.own && now !== undefined)
						await this.#put(person, { ...now, state: "working", ended: 0, seen: false, over: false });
				}
				// Told more, it failed between two looks.
				if (how === "failed" && errand.own && errand.state === "answered")
					await this.#put(person, { ...this.one(person, id)!, state: "failed", ended: now, seen: false });
				if (how === "working" || ended) continue;
				const end = async (state: "answered" | "failed" | "stopped") => {
					this.#lost.delete(id);
					// Given to somebody else meanwhile: there is nothing to say of it.
					const last = this.one(person, id);
					if (last?.state === "working") await this.#put(person, { ...last, state, ended: now });
				};
				if (how === undefined) {
					await end("stopped");
					continue;
				}
				const { state } = await this.#parts.hear(session, id);
				if (state === "answered") await end("answered");
				else if (state === "working") this.#lost.delete(id);
				else {
					const since = this.#lost.get(id) ?? now;
					this.#lost.set(id, since);
					if (now - since >= GRACE_MS) await end(how === "failed" ? "failed" : "stopped");
				}
			} catch (error) {
				// Its worker is starting, or was just replaced: the next look asks again.
				this.#parts.heard?.(error);
			}
	}
}
/** Those of which there may be something to hear: a session made for one can be told more, and one that reads, end. */
const isFollowed = ({ state, own, over, reading }: Errand): boolean =>
	state === "starting" || state === "working" || reading !== "" || (own && !over && state !== "stopped");
