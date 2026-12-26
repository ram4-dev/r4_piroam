// The desk behind the plugin's one thing: whose feed is whose, when to look for more, and what each person sees. One
// look at a time in all of Pi, and none for who hasn't opened their feed in days.

import { createHash } from "node:crypto";
import { join } from "node:path";
import type { PersonId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { type Asked, listIn, toSuggest } from "./ask.ts";
import type { Author, Mark, Post, Settings, Tab, Trouble } from "./contract.ts";
import { filesOf, MOST } from "./contract.ts";
import { lastHour, nextHour, wall, zoneKnown } from "./hours.ts";
import { handleOf, keyOf, type Line, lineOf, linesOf } from "./lines.ts";
import { look } from "./look.ts";
import { Media } from "./media.ts";
import { guess, type Said } from "./model.ts";
import { line, start } from "./plain.ts";
import { type Kept, Shelf } from "./shelf.ts";
import { read } from "./sources.ts";
import type { KeptMark, KeptSettings } from "./store.ts";
import { aboutOf, ordered, tasteOf } from "./taste.ts";
import { FeedError } from "./trouble.ts";
import { now, world } from "./world.ts";

const DAY = 86_400_000;
/** Nobody opened it in this long: it rests until somebody does. */
export const RESTS_MS = 3 * DAY;
/** How long a post stays that nobody kept. */
const STAYS_MS = 30 * DAY;
/** That the person looks is written at most this often. */
const SEEN_MS = 30 * 60_000;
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
};
type Parts = {
	readonly cacheDir: string;
	readonly keep: Keep;
	/** One question to the model of a person's settings, as they may use it. */
	readonly ask: (row: KeptSettings, asked: Asked, signal: AbortSignal) => Promise<Said>;
	readonly changed: () => void;
};
export type Mine = {
	readonly set: boolean;
	readonly working: boolean;
	readonly last: number;
	readonly next: number;
	readonly trouble: Trouble | null;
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
		for (const [owner, { value }] of this.#rows) {
			if (!isSet(value) || !value.on) continue;
			const { last, seen } = this.#shelf.state(owner);
			const hour = lastHour(value.times, value.zone, at);
			if (hour !== undefined && last < hour && at - seen < RESTS_MS) this.#line(owner);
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
	async #work(): Promise<void> {
		for (let owner = this.#queue.shift(); owner !== undefined; owner = this.#queue.shift()) {
			this.#working = owner;
			this.#parts.changed();
			try {
				await this.#look(owner);
			} catch (error) {
				world().heard?.(error);
				if (this.#stop.signal.aborted) break;
				this.#shelf.setState(owner, {
					last: now(),
					trouble: error instanceof FeedError ? error.trouble : "sources",
				});
			} finally {
				this.#working = undefined;
				this.#parts.changed();
			}
		}
	}
	async #look(owner: PersonId): Promise<void> {
		const row = this.#rows.get(owner);
		if (row === undefined) return;
		const { value } = row;
		const marks = [...(await this.#marksOf(owner)).values()];
		const media = this.#mediaOf(owner);
		const signal = AbortSignal.any([this.#stop.signal, AbortSignal.timeout(LONGEST_MS)]);
		const { model } = value;
		const brought = await look({
			...{ settings: value, marks, media, signal, left: value.tokens - this.#used(owner, value) },
			known: (keys) => this.#shelf.known(owner, keys),
			ask: model === null ? undefined : (asked) => this.#parts.ask(row, asked, signal),
		}).finally(() => media.done());
		const at = now();
		const had = this.#all(owner);
		for (const each of brought.posts) had.set(each.id, each);
		const gone = await this.#room(owner, had, value, at);
		for (const id of gone) had.delete(id);
		const { day } = wall(at, value.zone);
		this.#shelf.keep(
			owner,
			{ posts: brought.posts.filter(({ id }) => had.has(id)), offered: brought.offered, gone, at },
			{ last: at, trouble: brought.trouble ?? "", day, tokens: this.#used(owner, value) + brought.tokens },
		);
	}
	/** What goes: the old that nobody kept, and then the oldest until the pictures fit; their files go with them. */
	async #room(owner: PersonId, all: ReadonlyMap<string, Kept>, { disk }: Settings, at: number): Promise<string[]> {
		const media = this.#mediaOf(owner);
		const kept = await this.#marksOf(owner);
		const mine = ({ id }: Kept) => ["save", "like", "sent"].some((mark) => kept.has(`${mark} ${id}`));
		const sizes = await media.files();
		const uses = new Map<string, number>();
		for (const { post } of all.values()) for (const name of filesOf(post)) uses.set(name, (uses.get(name) ?? 0) + 1);
		const gone: string[] = [];
		let size = [...sizes].reduce((sum, [name, one]) => sum + (uses.has(name) ? one : 0), 0);
		for (const one of [...all.values()].sort((a, b) => a.added - b.added || b.place - a.place)) {
			const old = at - one.added > STAYS_MS && !mine(one);
			if (!old && size <= disk * 1024 * 1024) continue;
			gone.push(one.id);
			for (const name of filesOf(one.post)) {
				const left = uses.get(name)! - 1;
				uses.set(name, left);
				if (left === 0) size -= sizes.get(name) ?? 0;
			}
		}
		await media.remove([...sizes.keys()].filter((name) => (uses.get(name) ?? 0) === 0));
		return gone;
	}

	// What a person sees

	settings(owner: PersonId): Settings {
		return this.#rows.get(owner)?.value ?? FIRST;
	}
	async about(owner: PersonId) {
		const settings = this.settings(owner);
		const sizes = await this.#mediaOf(owner).files();
		const disk = [...sizes.values()].reduce((sum, size) => sum + size, 0);
		return {
			settings,
			used: this.#used(owner, settings),
			disk: Math.ceil(disk / 1024 / 1024),
			follows: this.#follows(owner),
		};
	}
	async change(owner: PersonId, place: WorkspaceId, value: Settings): Promise<void> {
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
		await this.#parts.keep.change(row);
		this.#rows.set(owner, row);
		if (first && isSet(row.value)) this.refresh(owner);
		this.#parts.changed();
	}
	mine(owner: PersonId): Mine {
		const { on, times, zone, theme, ...value } = this.settings(owner);
		const { last, seen, trouble } = this.#shelf.state(owner);
		const set = isSet(value);
		const working = this.#working === owner || this.#queue.includes(owner);
		const fresh = set ? [...this.#all(owner).values()].filter(({ added }) => added > seen).length : 0;
		const next = set && on ? (nextHour(times, zone, now()) ?? 0) : 0;
		return { set, working, last, next, trouble: (trouble || null) as Trouble | null, fresh, theme };
	}
	/** The person is looking; if it rested meanwhile, it wakes up. */
	looked(owner: PersonId): void {
		const at = now();
		const { seen } = this.#shelf.state(owner);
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
		if (one === undefined || one === "refused") return { kind: one ?? ("unknown" as const), name: "", found: 0 };
		const found = await read(one, AbortSignal.any([this.#stop.signal, AbortSignal.timeout(25_000)])).catch(
			() => undefined,
		);
		return { kind: one.kind, name: one.name, found: found === undefined ? -1 : found.length };
	}
	async suggest(owner: PersonId): Promise<{ words: string[]; trouble: Trouble | null }> {
		const row = this.#rows.get(owner);
		if (row === undefined || row.value.model === null) return { words: [], trouble: "noModel" };
		const asked = toSuggest(row.value.projects);
		const used = this.#used(owner, row.value);
		if (used + guess(asked.system + asked.text) + 1_000 > row.value.tokens) return { words: [], trouble: "tokens" };
		try {
			const said = await this.#parts.ask(
				row,
				asked,
				AbortSignal.any([this.#stop.signal, AbortSignal.timeout(60_000)]),
			);
			this.#shelf.setState(owner, { day: wall(now(), row.value.zone).day, tokens: used + said.tokens });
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
			world().heard?.(error);
			return { words: [], trouble: error instanceof FeedError ? error.trouble : "model" };
		}
	}
	/** Where a file of theirs is, if it is one. */
	file(owner: PersonId, name: string): string | undefined {
		return this.#mediaOf(owner).path(name);
	}

	#used(owner: PersonId, { zone }: Settings): number {
		const { day, tokens } = this.#shelf.state(owner);
		return day === wall(now(), zone).day ? tokens : 0;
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
