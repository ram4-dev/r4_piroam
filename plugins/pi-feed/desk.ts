// The desk behind the plugin's one thing: whose feed is whose, when to look for more, and what each person sees. One
// look at a time in all of Pi, and none for who hasn't opened their feed in days.

import { createHash, randomUUID } from "node:crypto";
import { statfs } from "node:fs/promises";
import { join } from "node:path";
import type { PersonId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { type Asked, listIn, toSuggest } from "./ask.ts";
import type { Author, Helpers, Mark, Plan, PlanChange, Post, Settings, Tab, Trouble } from "./contract.ts";
import { MOST, PLAN } from "./contract.ts";
import { lastHour, nextHour, zoneKnown } from "./hours.ts";
import { handleOf, keyOf, type Line, lineOf, linesOf } from "./lines.ts";
import { look } from "./look.ts";
import { Media } from "./media.ts";
import { guess, type Said } from "./model.ts";
import { rememberWaits } from "./network.ts";
import { line, start } from "./plain.ts";
import { Room } from "./room.ts";
import { FIRST as FIRST_STATE, type Kept, Shelf, type State } from "./shelf.ts";
import { read } from "./sources.ts";
import type { HelperChange, KeptHelpers, KeptMark, KeptSettings } from "./store.ts";
import { aboutOf, ordered, tasteOf } from "./taste.ts";
import { Cut, FeedError, Silent } from "./trouble.ts";
import { type Part, same, undone } from "./undo.ts";
import { now, world } from "./world.ts";

const DAY = 86_400_000;
/** Nobody opened it in this long: it rests until somebody does. */
export const RESTS_MS = 3 * DAY;
/** How long a post stays that nobody kept. */
const STAYS_MS = 30 * DAY;
/** That the person looks is written at most this often. */
const SEEN_MS = 30 * 60_000;
/** A disk that let it down is tried again after this. */
const STUCK_MS = 10 * 60_000;
/** With less than this free, in bytes, nothing is looked for: Pi itself needs it. */
const FREE_MIN = 200 * 1024 * 1024;
/** How many changes of agents can be taken back, and how often one may ask to look. */
const UNDOES = 10;
const AGAIN_MS = 5 * 60_000;
/** What an agent asked can't be; said to it in these words. */
export class Refused extends Error {}
type Suggested = { words: string[]; trouble: Trouble | null };
const LONGEST_MS = 15 * 60_000;

export const FIRST: Settings = {
	...{ on: true, projects: [], sources: [], language: "en", times: ["08:00", "13:00", "19:00"], zone: "UTC" },
	...{ each: 15, tokens: 200_000, disk: 200, model: null, theme: "auto" },
};
export type Keep = {
	settings(): Promise<readonly KeptSettings[]>;
	change(row: KeptSettings): Promise<void>;
	marks(owner: PersonId): Promise<readonly KeptMark[]>;
	mark(row: KeptMark): Promise<void>;
	unmark(owner: PersonId, id: string, mark: KeptMark["mark"]): Promise<void>;
	helpers(): Promise<readonly KeptHelpers[]>;
	keepHelpers(row: KeptHelpers): Promise<void>;
};
type Parts = {
	readonly cacheDir: string;
	readonly keep: Keep;
	/** One question to the model of a person's settings, as they may use it. */
	readonly ask: (row: KeptSettings, asked: Asked, signal: AbortSignal, most: number) => Promise<Said>;
	/** Whether it is asked by a session of the person's own, which holds it to `most`. */
	readonly held: (row: KeptSettings) => Promise<boolean>;
	readonly changed: () => void;
	/** Their settings are others: what was only for the model before isn't needed any more. */
	readonly chose: (row: KeptSettings) => Promise<void>;
};
export type Mine = {
	readonly set: boolean;
	readonly working: boolean;
	readonly last: number;
	readonly next: number;
	readonly trouble: Trouble | null;
	readonly failed: string[];
	readonly fresh: number;
	readonly theme: Settings["theme"];
};

export class Desk {
	readonly #parts: Parts;
	readonly #shelf: Shelf;
	readonly #rows = new Map<PersonId, KeptSettings>();
	readonly #marks = new Map<PersonId, Promise<Map<string, KeptMark>>>();
	/** The posts of who is looking, so that a page doesn't read them all from the disk each time. */
	readonly #posts = new Map<PersonId, Map<string, Kept>>();
	readonly #media = new Map<PersonId, Media>();
	readonly #queue: PersonId[] = [];
	readonly #stop = new AbortController();
	/** Whom the disk let down, and until when it isn't tried by itself. */
	readonly #stuck = new Map<PersonId, number>();
	/** Of whose model, and until when, nothing is asked: it answered nobody. */
	readonly #silent = new Map<PersonId, { readonly which: string; readonly until: number }>();
	/** Whom the disk let down and hasn't been found well since: they are told so. */
	readonly #full = new Set<PersonId>();
	readonly #helpers = new Map<PersonId, KeptHelpers>();
	readonly #suggesting = new Map<PersonId, Promise<Suggested>>();
	#planning: Promise<unknown> = Promise.resolve();
	#waiting = false;
	#working: PersonId | undefined;
	#running: Promise<void> = Promise.resolve();

	constructor(parts: Parts) {
		this.#parts = parts;
		this.#shelf = new Shelf(this.#folder);
	}
	get #folder(): string {
		return join(this.#parts.cacheDir, "ram4.feed");
	}
	async start(): Promise<void> {
		for (const row of await this.#parts.keep.helpers()) this.#helpers.set(row.owner, row);
		for (const row of await this.#parts.keep.settings()) this.#rows.set(row.owner, row);
	}
	async stop(): Promise<void> {
		this.#stop.abort();
		await this.#running.catch(() => undefined);
		this.#shelf.close();
	}

	// When

	/** Looks at the clock: whoever's hour came goes in the queue. */
	due(): void {
		const at = now();
		for (const owner of this.#full) if ((this.#stuck.get(owner) ?? 0) <= at) void this.#recheck(owner);
		for (const [owner, { value }] of this.#rows) {
			if (this.#full.has(owner) || !isSet(value) || !value.on || (this.#stuck.get(owner) ?? 0) > at) continue;
			const { tried, seen } = this.#state(owner);
			const hour = lastHour(value.times, value.zone, at);
			// However its hours are moved, one look and the next are never closer than that.
			if (hour !== undefined && tried < hour && at - tried >= AGAIN_MS && at - seen < RESTS_MS) this.#line(owner);
		}
	}
	/** Whether the disk is well again: only then the notice goes, and its hours count. */
	async #recheck(owner: PersonId): Promise<void> {
		this.#stuck.set(owner, now() + STUCK_MS);
		try {
			if (!(await this.#hasDisk())) return;
			this.#shelf.setState(owner, { trouble: "" });
			this.#stuck.delete(owner);
			this.#full.delete(owner);
			this.#changed();
		} catch (error) {
			this.#heard(error);
		}
	}
	/** `false`: it was looking, or about to, already. */
	refresh(owner: PersonId): boolean {
		if (!isSet(this.settings(owner))) return false;
		return this.#line(owner);
	}
	#line(owner: PersonId): boolean {
		if (this.#working === owner || this.#queue.includes(owner) || this.#stop.signal.aborted) return false;
		this.#queue.push(owner);
		if (this.#working === undefined) this.#running = this.#work();
		return true;
	}
	/** Never fails: nobody waits for it, and what nobody hears would take Pi's server down. */
	async #work(): Promise<void> {
		for (let owner = this.#queue.shift(); owner !== undefined; owner = this.#queue.shift()) {
			this.#working = owner;
			this.#changed();
			try {
				await this.#look(owner);
				this.#stuck.delete(owner);
				this.#full.delete(owner);
			} catch (error) {
				this.#heard(error);
				if (!this.#stop.signal.aborted) this.#failed(owner, error instanceof FeedError ? error.trouble : "sources");
			}
			this.#working = undefined;
			this.#changed();
			if (this.#stop.signal.aborted) return;
		}
	}
	#failed(owner: PersonId, trouble: Trouble): void {
		try {
			this.#shelf.setState(owner, trouble === "disk" ? { trouble } : { trouble, last: now(), brought: 0 });
			if (trouble !== "disk") return;
		} catch (error) {
			this.#heard(error);
		}
		// Told from memory, and not tried by itself again for a while.
		this.#full.add(owner);
		this.#stuck.set(owner, now() + STUCK_MS);
	}
	#changed(): void {
		try {
			this.#parts.changed();
		} catch (error) {
			this.#heard(error);
		}
	}
	#heard(error: unknown): void {
		try {
			world().heard?.(error);
		} catch {}
	}
	/** As it is written; when it can't be read, as if nothing were. */
	#state(owner: PersonId): State {
		try {
			return this.#shelf.state(owner);
		} catch (error) {
			this.#heard(error);
			this.#full.add(owner);
			this.#stuck.set(owner, Math.max(this.#stuck.get(owner) ?? 0, now() + STUCK_MS));
			return FIRST_STATE;
		}
	}
	/** Something that must be written before going on. */
	#written<T>(write: () => T): T {
		try {
			return write();
		} catch (error) {
			if (error instanceof FeedError) throw error;
			this.#heard(error);
			throw new FeedError("disk");
		}
	}
	/** The sites that asked to wait before Pi started again: known before the first request, and not when Pi starts. */
	#waits(): void {
		if (this.#waiting) return;
		this.#waiting = true;
		const keep = (host: string, until: number) => {
			try {
				this.#shelf.wait(host, until);
			} catch (error) {
				this.#heard(error);
			}
		};
		let kept: [string, number][] = [];
		try {
			kept = this.#shelf.waits(now());
		} catch (error) {
			this.#heard(error);
		}
		rememberWaits(kept, keep);
	}
	async #hasDisk(): Promise<boolean> {
		const free = world().free;
		if (free !== undefined) return free() > FREE_MIN;
		const disk = await statfs(this.#parts.cacheDir).catch(() => undefined);
		return disk === undefined || disk.bavail * disk.bsize > FREE_MIN;
	}
	/**
	 * One question to the model. What it may take is written down as taken before it is asked, so that neither several
	 * at once, nor a Pi that dies meanwhile, nor a model that fails after answering pass the day's limit.
	 */
	async #ask(row: KeptSettings, asked: Asked, answer: number, signal: AbortSignal): Promise<Said> {
		for (let cuts = 0, others = 0; ; ) {
			// The model as it is chosen now: the person may change it while this looks.
			const { model } = this.settings(row.owner);
			try {
				return await this.#askOnce({ ...row, value: { ...row.value, model } }, asked, answer, signal);
			} catch (error) {
				if (signal.aborted) throw new FeedError("model");
				if (!same(this.settings(row.owner).model, model) && ++others < 4) continue;
				if (!(error instanceof Cut)) throw error;
				this.#heard(error);
				// An update of Pi in the middle is no trouble of the model's: once more, and counted once more.
				if (++cuts === 2) throw new FeedError("model");
			}
		}
	}
	async #askOnce(row: KeptSettings, asked: Asked, answer: number, signal: AbortSignal): Promise<Said> {
		const { owner, value } = row;
		if (value.model === null) throw new FeedError("noModel");
		const which = JSON.stringify([value.model.provider, value.model.model]);
		const rests = this.#silent.get(owner);
		if (rests !== undefined && rests.which === which && rests.until > now()) throw new FeedError("model");
		const held = await this.#parts.held(row);
		const most = answer * 2 + 500;
		// One that is held to a most is written down with all of it: the day's limit isn't passed by a long answer.
		const takes = guess(asked.system + asked.text) + (held ? most : answer);
		const taken = this.#written(() => {
			const at = now();
			if (this.#shelf.used(owner, at - DAY) + takes > value.tokens) throw new FeedError("tokens");
			return this.#shelf.take(owner, at, takes, at - DAY);
		});
		const settle = (tokens: number) => this.#written(() => this.#shelf.settle(taken, tokens));
		let said: Said;
		try {
			said = await this.#parts.ask(row, asked, signal, most);
		} catch (error) {
			// One that was let go of because the person chose another did nothing wrong.
			if (error instanceof Silent && same(this.settings(owner).model, value.model))
				this.#silent.set(owner, { which, until: now() + STUCK_MS });
			// It never got to be asked. Any other failure may have been charged, and stays as taken.
			const unasked =
				error instanceof Cut
					? !error.asked
					: error instanceof FeedError && (error.trouble === "noModel" || error.trouble === "provider");
			if (unasked) settle(0);
			throw error;
		}
		// One that doesn't say is charged all that was put aside.
		if (said.tokens > 0) settle(said.tokens);
		return { ...said, tokens: said.tokens > 0 ? said.tokens : takes };
	}
	async #look(owner: PersonId): Promise<void> {
		const row = this.#rows.get(owner);
		if (row === undefined) return;
		const { value } = row;
		if (!(await this.#hasDisk())) throw new FeedError("disk");
		this.#written(() => this.#shelf.setState(owner, { tried: now() }));
		this.#waits();
		const kept = await this.#marksOf(owner);
		const media = this.#mediaOf(owner);
		const signal = AbortSignal.any([this.#stop.signal, AbortSignal.timeout(LONGEST_MS)]);
		const had = this.#all(owner);
		const mine = ({ id }: Kept) => ["save", "like", "sent"].some((mark) => kept.has(`${mark} ${id}`));
		const old = [...had.values()]
			.map((one) => ({ one, mine: mine(one) }))
			.sort((a, b) => Number(a.mine) - Number(b.mine) || a.one.added - b.one.added || b.one.place - a.one.place);
		const past = now() - STAYS_MS;
		const stale = new Set(old.filter((each) => !each.mine && each.one.added < past).map(({ one }) => one.id));
		const staying = old.map(({ one }) => one).filter(({ id }) => !stale.has(id));
		try {
			const room = await media.open(
				(sizes) => new Room(value.disk * 1024 * 1024, sizes, staying, (name) => media.drop(name)),
			);
			room.fit();
			let spent = 0;
			const brought = await look({
				...{ settings: value, marks: [...kept.values()], media, signal },
				known: (keys) => this.#shelf.known(owner, keys),
				ask:
					value.model === null
						? undefined
						: async (asked, answer) => {
								const said = await this.#ask(row, asked, answer, signal);
								spent += said.tokens;
								return said;
							},
			});
			const at = now();
			const gone = [...stale, ...room.gone].filter((id) => !brought.posts.some((post) => post.id === id));
			const { posts, offered, trouble, failed } = brought;
			this.#written(() =>
				this.#shelf.keep(...([owner, { posts, offered, gone, at }] as const), {
					last: at,
					trouble: trouble ?? "",
					failed: failed.join("\n").slice(0, 2_000),
					brought: posts.length,
					spent,
				}),
			);
			for (const each of posts) had.set(each.id, each);
			for (const id of gone) had.delete(id);
		} finally {
			media.close();
			// One asked for as the person chose another may have been made again after it was let go of.
			const current = this.#rows.get(owner);
			if (current !== undefined && !same(current.value.model, value.model))
				await this.#parts.chose(current).catch((error) => this.#heard(error));
		}
	}

	// What a person sees

	settings(owner: PersonId): Settings {
		return this.#rows.get(owner)?.value ?? FIRST;
	}
	/** Where their settings were kept from, whose models it uses. */
	placeOf(owner: PersonId): WorkspaceId | undefined {
		return this.#rows.get(owner)?.place;
	}
	async about(owner: PersonId) {
		const settings = this.settings(owner);
		const sizes = await this.#mediaOf(owner).files();
		const disk = [...sizes.values()].reduce((sum, size) => sum + size, 0);
		return {
			settings,
			used: this.#used(owner),
			disk: Math.ceil(disk / 1024 / 1024),
			follows: this.#follows(owner),
		};
	}
	/** `byAgent`: what it begins waits as anything an agent asks for. */
	async change(owner: PersonId, place: WorkspaceId, value: Settings, byAgent = false): Promise<void> {
		if (!zoneKnown(value.zone)) throw new Error("feed: no such zone");
		const names = new Set<string>();
		const row: KeptSettings = {
			...{ owner, place },
			value: {
				...value,
				projects: value.projects
					.map(({ name, about }) => ({ name: line(name), about: about.trim() }))
					.filter(({ name }) => name !== "" && !names.has(name) && names.add(name))
					.slice(0, MOST.projects),
				sources: [...new Set(value.sources.map((each) => each.trim()))]
					.filter((each) => each !== "")
					.slice(0, MOST.sources),
				times: [...new Set(value.times)].sort().slice(0, MOST.times),
			},
		};
		const first = !isSet(this.settings(owner));
		const before = this.settings(owner).model;
		await this.#parts.keep.change(row);
		this.#rows.set(owner, row);
		if (before !== null && !same(before, row.value.model))
			await this.#parts.chose(row).catch((error) => this.#heard(error));
		if (first && row.value.on && isSet(row.value)) byAgent ? this.lookNow(owner) : this.refresh(owner);
		this.#parts.changed();
	}
	/** A person's own save: of what an agent did, what is no longer there needs no way back. */
	async save(owner: PersonId, place: WorkspaceId, value: Settings): Promise<void> {
		await this.change(owner, place, value);
		await this.#tidyHelpers(owner);
	}

	// Their agents

	async #keepHelpers(row: KeptHelpers): Promise<void> {
		await this.#parts.keep.keepHelpers(row);
		this.#helpers.set(row.owner, row);
		this.#changed();
	}
	async #tidyHelpers(owner: PersonId): Promise<void> {
		const helpers = this.#helpersOf(owner);
		// Each as it would be found once those after it were taken back.
		let then = this.settings(owner);
		const changes: HelperChange[] = [];
		for (const change of helpers.changes.toReversed()) {
			const back = undone(change.before, change.after, then);
			if (Object.keys(back).length === 0) continue;
			changes.unshift(change);
			then = { ...then, ...back };
		}
		if (changes.length < helpers.changes.length) await this.#keepHelpers({ ...helpers, changes });
	}
	#helpersOf(owner: PersonId): KeptHelpers {
		return this.#helpers.get(owner) ?? { owner, on: true, changes: [] };
	}
	letsHelpers(owner: PersonId): boolean {
		return this.#helpersOf(owner).on;
	}
	async letHelpers(owner: PersonId, on: boolean): Promise<void> {
		await this.#keepHelpers({ ...this.#helpersOf(owner), on });
	}
	helpers(owner: PersonId): Helpers {
		const { on, changes } = this.#helpersOf(owner);
		const last = changes.at(-1);
		if (last === undefined) return { on, last: null };
		const { id, name, at, before, after } = last;
		const back = undone(before, after, this.settings(owner));
		return { on, last: { id, name, at, what: PLAN.filter((each) => each in back) } };
	}
	plan(owner: PersonId): Plan {
		const { projects, sources, model, times, each, language, zone, on, tokens } = this.settings(owner);
		const { last, brought, spent, failed, trouble } = this.#state(owner);
		const mine = this.mine(owner);
		return {
			...{ projects: [...projects], sources: [...sources], model, times: [...times], each, language, zone },
			...{ looksByItself: on, tokensUsed: this.#used(owner), tokensMost: tokens },
			looking: mine.working,
			last:
				last === 0 && mine.trouble === null
					? null
					: {
							...{ at: last === 0 ? "" : new Date(last).toISOString(), posts: brought, tokens: spent },
							noAnswer: failed === "" ? [] : failed.split("\n"),
							trouble: mine.trouble ?? ((trouble || null) as Trouble | null),
						},
		};
	}
	/** One at a time: what was before the second is what the first left. */
	setPlan(
		owner: PersonId,
		place: WorkspaceId,
		by: { session: string; name: string; run: string },
		part: PlanChange,
	): Promise<Plan> {
		const turn = this.#planning.then(async () => {
			const old = this.settings(owner);
			const changed = PLAN.filter((each) => part[each] !== undefined && !same(part[each], old[each]));
			const bad = (part.sources ?? []).filter((each) => typeof lineOf(each) !== "object");
			if (bad.length > 0)
				throw new Refused(`These can't be read, so nothing changed: ${bad.join(", ").slice(0, 600)}`);
			if ((part.sources?.length ?? 0) > MOST.sources || (part.projects?.length ?? 0) > MOST.projects)
				throw new Refused(`At most ${MOST.projects} projects and ${MOST.sources} sources`);
			if ((part.times?.length ?? 0) > MOST.times) throw new Refused(`At most ${MOST.times} times`);
			if (part.zone !== undefined && !zoneKnown(part.zone)) throw new Refused("There is no such zone");
			if (changed.length === 0) return this.plan(owner);
			const pick = (from: Partial<Settings>) =>
				Object.fromEntries(changed.map((each) => [each, from[each]])) as Part;
			const helpers = this.#helpersOf(owner);
			const last = helpers.changes.at(-1);
			// What the same run does one after another is one change, while nobody else touched it.
			const goesOn =
				last !== undefined &&
				by.run !== "" &&
				last.session === by.session &&
				last.run === by.run &&
				PLAN.every((each) => !(each in last.after) || same((last.after as Part)[each], old[each]));
			const from = goesOn ? { ...pick(old), ...last.before } : pick(old);
			const change = {
				...by,
				...{ id: randomUUID(), at: now(), before: from as HelperChange["before"] },
				after: { ...(goesOn ? last.after : {}), ...pick(part) } as HelperChange["after"],
			};
			const others = goesOn ? helpers.changes.slice(0, -1) : helpers.changes;
			// How to go back first: no change is left without it.
			await this.#keepHelpers({ ...helpers, changes: [...others, change].slice(-UNDOES) });
			await this.change(owner, this.#rows.get(owner)?.place ?? place, { ...old, ...pick(part) }, true);
			// Its settings are kept a little cleaner than they were said, and back where it began it is no change.
			const settled = Object.fromEntries(
				Object.keys(change.after).map((each) => [each, this.settings(owner)[each as (typeof PLAN)[number]]]),
			) as HelperChange["after"];
			await this.#keepHelpers({ ...helpers, changes: [...others, { ...change, after: settled }].slice(-UNDOES) });
			await this.#tidyHelpers(owner);
			return this.plan(owner);
		});
		this.#planning = turn.catch(() => undefined);
		return turn;
	}
	undoHelper(owner: PersonId, id: string): Promise<boolean> {
		const turn = this.#planning.then(async () => {
			const helpers = this.#helpersOf(owner);
			const last = helpers.changes.at(-1);
			const row = this.#rows.get(owner);
			if (last?.id !== id || row === undefined) return false;
			await this.change(owner, row.place, { ...row.value, ...undone(last.before, last.after, row.value) });
			await this.#keepHelpers({ ...helpers, changes: helpers.changes.slice(0, -1) });
			await this.#tidyHelpers(owner);
			return true;
		});
		this.#planning = turn.catch(() => undefined);
		return turn;
	}
	/** Asked by an agent: not again and again, which only a person's own hand may. */
	lookNow(owner: PersonId): boolean {
		if (now() - this.#state(owner).tried < AGAIN_MS) return false;
		return this.refresh(owner);
	}

	mine(owner: PersonId): Mine {
		const { on, times, zone, theme, ...value } = this.settings(owner);
		const { last, seen, trouble, failed } = this.#state(owner);
		const at = now();
		const set = isSet(value);
		const working = this.#working === owner || this.#queue.includes(owner);
		const stuck = this.#full.has(owner);
		return {
			...{ set, working, last, theme },
			next: set && on ? (nextHour(times, zone, at) ?? 0) : 0,
			trouble: stuck ? "disk" : ((trouble || null) as Trouble | null),
			failed: failed === "" ? [] : failed.split("\n"),
			fresh: set && !stuck ? [...this.#all(owner).values()].filter(({ added }) => added > seen).length : 0,
		};
	}
	/** The person is looking; if it rested meanwhile, it wakes up. */
	looked(owner: PersonId): void {
		const at = now();
		const { seen } = this.#state(owner);
		const news = [...this.#all(owner).values()].some(({ added }) => added > seen);
		if (!news && at - seen < SEEN_MS) return;
		this.#shelf.setState(owner, { seen: at });
		if (news) this.#parts.changed();
		if (at - seen > SEEN_MS) this.due();
	}
	async order(owner: PersonId, { tab, name }: Tab): Promise<string[]> {
		const marks = await this.#marksOf(owner);
		const all = [...this.#all(owner).values()];
		if (tab === "saved" || tab === "liked" || tab === "sent") {
			const mark = tab === "saved" ? "save" : tab === "liked" ? "like" : "sent";
			return [...marks.values()]
				.filter((each) => each.mark === mark)
				.sort((a, b) => b.at - a.at)
				.map(({ id }) => id);
		}
		const shown = all.filter(({ id }) => !marks.has(`hide ${id}`));
		const taste = tasteOf([...marks.values()], now());
		const byTime = (some: Kept[]) => some.sort((a, b) => b.post.at - a.post.at);
		const some =
			tab === "you"
				? ordered(shown, taste)
				: tab === "project"
					? ordered(
							shown.filter(({ post }) => post.project === name),
							taste,
						)
					: tab === "following"
						? byTime(shown.filter(({ post }) => this.#follows(owner).includes(followed(post))))
						: byTime(shown.filter(({ post }) => says(post, name)));
		return some.slice(0, 500).map(({ id }) => id);
	}
	async posts(owner: PersonId, ids: readonly string[]): Promise<Post[]> {
		const marks = await this.#marksOf(owner);
		const all = this.#all(owner);
		return ids.slice(0, 40).flatMap((id) => {
			const kept = (["save", "like", "sent"] as const).map((mark) => marks.get(`${mark} ${id}`)?.about.post);
			const post = all.get(id)?.post ?? kept.find((each) => each != null);
			if (post == null) return [];
			const has = (mark: Mark) => marks.has(`${mark} ${id}`);
			return [{ ...post, liked: has("like"), saved: has("save"), hidden: has("hide") }];
		});
	}
	async mark(owner: PersonId, id: string, mark: KeptMark["mark"], on: boolean): Promise<void> {
		const marks = await this.#marksOf(owner);
		const key = `${mark} ${id}`;
		if (!on) {
			if (!marks.has(key)) return;
			await this.#parts.keep.unmark(owner, id, mark);
			marks.delete(key);
			return;
		}
		const [post] = await this.posts(owner, [id]);
		if (post === undefined) return;
		const whole = mark !== "hide" ? { ...post, liked: false, saved: false, hidden: false } : null;
		const about = { ...aboutOf(post), start: start(line(post.text), 140), post: whole };
		const row: KeptMark = { owner, id, mark, at: now(), about };
		await this.#parts.keep.mark(row);
		marks.set(key, row);
	}
	aside(owner: PersonId) {
		const posts = [...this.#all(owner).values()]
			.sort((a, b) => b.added - a.added)
			.slice(0, 150)
			.map(({ post }) => post);
		const topics = new Map<string, { name: string; project: string; count: number }>();
		const people = new Map<string, Author>();
		const follows = new Set(this.#follows(owner));
		for (const post of posts) {
			const { topic, project, author, kind } = post;
			const key = topic.toLowerCase();
			if (topic !== "") topics.set(key, { name: topic, project, count: (topics.get(key)?.count ?? 0) + 1 });
			if (kind === "bluesky" && !follows.has(followed(post))) people.set(author.handle, author);
		}
		return {
			topics: [...topics.values()]
				.filter(({ count }) => count > 1)
				.sort((a, b) => b.count - a.count)
				.slice(0, 10),
			people: [...people.values()].slice(0, 12),
		};
	}
	/** `kind:handle`, as a post names whom it is of: adds a line, or takes out those that bring them. */
	async follow(owner: PersonId, who: string, on: boolean): Promise<void> {
		const row = this.#rows.get(owner);
		if (row === undefined) return;
		const { sources } = row.value;
		const [, kind = "", handle = ""] = /^(\w+):(.+)$/.exec(who) ?? [];
		const rest = sources.filter((text) => {
			const one = lineOf(text);
			return typeof one !== "object" || followName(one) !== who;
		});
		const to = on
			? kind === "bluesky" && rest.length === sources.length
				? [...sources, `@${handle}`]
				: sources
			: rest;
		await this.change(owner, row.place, { ...row.value, sources: to });
	}
	#follows(owner: PersonId): string[] {
		return linesOf(this.settings(owner).sources).flatMap((one) => followName(one) ?? []);
	}
	/** Reads a line now, to say whether it can be. */
	async check(text: string) {
		const one = lineOf(text);
		this.#waits();
		if (one === undefined || one === "refused") return { kind: one ?? ("unknown" as const), name: "", found: 0 };
		const found = await read(one, AbortSignal.any([this.#stop.signal, AbortSignal.timeout(25_000)])).catch(
			() => undefined,
		);
		return { kind: one.kind, name: one.name, found: found === undefined ? -1 : found.length };
	}
	/** One at a time: asked again meanwhile, it is the same one. */
	suggest(owner: PersonId): Promise<Suggested> {
		const going = this.#suggesting.get(owner);
		if (going !== undefined) return going;
		const asked = this.#suggest(owner).finally(() => this.#suggesting.delete(owner));
		this.#suggesting.set(owner, asked);
		return asked;
	}
	async #suggest(owner: PersonId): Promise<Suggested> {
		const row = this.#rows.get(owner);
		if (row === undefined || row.value.model === null) return { words: [], trouble: "noModel" };
		try {
			const signal = AbortSignal.any([this.#stop.signal, AbortSignal.timeout(150_000)]);
			const said = await this.#ask(row, toSuggest(row.value.projects), 1_000, signal);
			const had = new Set(linesOf(row.value.sources).map(keyOf));
			const words = listIn(said.text)
				.filter((each) => typeof each === "string" && each.length <= 60)
				.map((each) => line(each as string))
				.filter((each) => {
					const one = lineOf(each);
					return typeof one === "object" && one.kind === "words" && !had.has(keyOf(one));
				});
			return { words: [...new Set(words)].slice(0, 24), trouble: null };
		} catch (error) {
			this.#heard(error);
			return { words: [], trouble: error instanceof FeedError ? error.trouble : "model" };
		}
	}
	/** Where a file of theirs is, if it is one. */
	file(owner: PersonId, name: string): string | undefined {
		return this.#mediaOf(owner).path(name);
	}

	/** In the last 24 hours. */
	#used(owner: PersonId): number {
		try {
			return this.#shelf.used(owner, now() - DAY);
		} catch (error) {
			this.#heard(error);
			return 0;
		}
	}
	#all(owner: PersonId): Map<string, Kept> {
		let all = this.#posts.get(owner);
		if (all === undefined) {
			all = new Map(this.#shelf.all(owner).map((each) => [each.id, each]));
			this.#posts.set(owner, all);
		}
		return all;
	}
	#marksOf(owner: PersonId): Promise<Map<string, KeptMark>> {
		let marks = this.#marks.get(owner);
		if (marks === undefined) {
			marks = this.#parts.keep
				.marks(owner)
				.then((rows) => new Map(rows.map((row) => [`${row.mark} ${row.id}`, row])));
			marks.catch(() => this.#marks.delete(owner));
			this.#marks.set(owner, marks);
		}
		return marks;
	}
	#mediaOf(owner: PersonId): Media {
		let media = this.#media.get(owner);
		if (media === undefined) {
			media = new Media(join(this.#folder, createHash("sha256").update(owner).digest("hex").slice(0, 20)));
			this.#media.set(owner, media);
		}
		return media;
	}
}

const isSet = ({ sources }: Pick<Settings, "sources">): boolean => linesOf(sources).length > 0;
export const followed = ({ kind, author }: Pick<Post, "kind" | "author">): string =>
	`${kind}:${author.handle}`.toLowerCase();
const followName = (one: Line): string | undefined => {
	const handle = handleOf(one);
	return handle === undefined ? undefined : `${one.kind}:${handle}`.toLowerCase();
};
const bare = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const says = (post: Post, words: string): boolean => {
	const { text, said, author, card, topic, project, why } = post;
	const all = bare([text, said, author.name, author.handle, card?.title ?? "", topic, project, why].join(" "));
	return bare(words)
		.split(/\s+/)
		.every((word) => all.includes(word));
};
