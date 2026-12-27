// One look for a person: what their sources have that is new, what the model chooses, says in their language and
// explains, and the pictures. Everything is asked for first and written once, at the end; cut before that, nothing was.

import { createHash } from "node:crypto";
import {
	type Asked,
	chosen,
	corrected,
	type Note,
	type Told,
	toChoose,
	toCorrect,
	toJudge,
	told,
	toTell,
	type Whole,
	wanting,
} from "./ask.ts";
import type { Post, Reply, Settings, Trouble } from "./contract.ts";
import { previewIn } from "./feeds.ts";
import { type Line, linesOf } from "./lines.ts";
import type { Media } from "./media.ts";
import { guess, type Said } from "./model.ts";
import { getText, publicUrl } from "./network.ts";
import { line, start } from "./plain.ts";
import type { Kept } from "./shelf.ts";
import { type Answer, blueskyReplies, blueskyVideo, type Found, read, type Somebody, siteOf } from "./sources.ts";
import type { KeptMark } from "./store.ts";
import { type Taste, tasteOf } from "./taste.ts";
import { FeedError } from "./trouble.ts";
import { now, world } from "./world.ts";

const DAY = 86_400_000;
/** News of a network grow old sooner than a release or a post of a blog. */
const FRESH = { bluesky: 5, hackernews: 5, arxiv: 21, github: 21, huggingface: 14, blog: 14 } as const;
/** How many the model is shown, and how many it tells of at once. */
const OFFERED = 140;
const BATCH = 8;
const AT_ONCE = 4;

export type Parts = {
	readonly settings: Settings;
	readonly marks: readonly KeptMark[];
	readonly media: Media;
	readonly known: (keys: readonly string[]) => ReadonlySet<string>;
	/** `answer`: about how many tokens it may say. Left out: no model was chosen, and what comes is shown as it came. */
	readonly ask?: ((asked: Asked, answer: number) => Promise<Said>) | undefined;
	readonly signal: AbortSignal;
};
export type Brought = {
	readonly posts: readonly Kept[];
	readonly offered: readonly string[];
	readonly trouble: Trouble | undefined;
	/** The sources that didn't answer, by the name the person knows them by. */
	readonly failed: readonly string[];
};

export async function each<T, R>(
	all: readonly T[],
	most: number,
	fn: (one: T, at: number) => Promise<R>,
): Promise<R[]> {
	const made: R[] = new Array(all.length);
	let next = 0;
	const worker = async () => {
		for (let at = next++; at < all.length; at = next++) made[at] = await fn(all[at]!, at);
	};
	await Promise.all(Array.from({ length: Math.min(most, all.length) }, worker));
	return made;
}
const idOf = (key: string): string => createHash("sha256").update(key).digest("base64url").slice(0, 20);

export async function look(parts: Parts): Promise<Brought> {
	const { settings, marks, signal } = parts;
	const at = now();
	const lines = linesOf(settings.sources);
	const { found, failed, dead } = await gather(lines, signal);
	if (lines.length > 0 && found.length === 0 && dead === lines.length) throw new FeedError("sources");
	const taste = tasteOf(marks, at);
	const known = parts.known(found.map(({ key }) => key));
	const offered = shuffled(
		found.filter((one) => !known.has(one.key) && at - one.at < FRESH[one.kind] * DAY && one.at < at + DAY),
		taste,
		at,
	).slice(0, OFFERED);
	if (offered.length === 0) return { posts: [], offered: [], trouble: undefined, failed };

	let trouble: Trouble | undefined;
	/** One request; `spare`: nothing is missed without it. */
	const ask = async (asked: Asked, answer: number, spare = false): Promise<string | undefined> => {
		if (parts.ask === undefined) return undefined;
		try {
			return (await parts.ask(asked, answer)).text;
		} catch (error) {
			signal.throwIfAborted();
			// What it takes can't be written down: nothing more is asked.
			if (error instanceof FeedError && error.trouble === "disk") throw error;
			world().heard?.(error);
			if (!spare) trouble ??= error instanceof FeedError ? error.trouble : "model";
			return undefined;
		}
	};

	const shown = offered.map((one, index) => ({
		id: String(index + 1),
		from: one.author.handle,
		text: start(shortOf(one), 300),
	}));
	const said = await ask(toChoose(settings.projects, shown, settings.each, tasteWords(marks)), settings.each * 30);
	const ids = new Set(shown.map(({ id }) => id));
	let picks = said === undefined ? [] : chosen(said, ids, settings.projects);
	// Without a model, or with an answer that isn't one: the first of each source, in turns.
	if (picks.length === 0) picks = shown.map(({ id }) => ({ id, project: "" }));
	const chose = picks.slice(0, settings.each).map(({ id, project }) => ({ one: offered[Number(id) - 1]!, project }));

	const full = await each(chose, AT_ONCE, async ({ one, project }) => ({ project, ...(await more(one, signal)) }));
	const wholes: Whole[] = full.map(({ one, answers }, index) => ({
		...{ id: String(index + 1), from: one.author.handle, text: one.text },
		...(one.card === undefined ? {} : { link: one.card.title }),
		...(one.quote === undefined ? {} : { quotes: start(one.quote.text, 400) }),
		...(one.pictures[0]?.alt ? { image: start(one.pictures[0].alt, 200) } : {}),
		...(answers.length === 0 ? {} : { replies: answers.map(({ text }) => text) }),
	}));
	const all = new Map<string, Told>();
	const batches = Array.from({ length: Math.ceil(wholes.length / BATCH) }, (_, n) =>
		wholes.slice(n * BATCH, (n + 1) * BATCH),
	);
	await each(batches, 2, async (batch) => {
		// What it left out is asked for once more.
		for (let missing = batch, tries = 0; missing.length > 0 && tries < 2; tries += 1) {
			const asked = toTell(settings.projects, missing, settings.language);
			const answer = await ask(asked, guess(JSON.stringify(missing)) + missing.length * 120);
			if (answer === undefined) return;
			for (const [id, one] of told(answer, missing, settings.projects, settings.language)) all.set(id, one);
			missing = missing.filter(({ id }) => !all.has(id));
		}
		const drafts = batch.flatMap(({ id, text }) => {
			const said = all.get(id)?.said ?? "";
			return said === "" ? [] : [{ id, original: text, text: said }];
		});
		if (drafts.length === 0) return;
		// Read once more; if it can't be, what there is is good enough.
		const answer = await ask(toCorrect(settings.projects, drafts, settings.language), drafts.length * 60, true);
		if (answer !== undefined)
			for (const [id, one] of corrected(answer, all, batch, settings.language)) all.set(id, one);
	});
	const notes = wholes.flatMap((post): Note[] => {
		const { why = "", project = "" } = all.get(post.id) ?? {};
		const about = settings.projects.find(({ name }) => name === project)?.about ?? "";
		const text = start([post.text, post.link ?? "", post.quotes ?? ""].join("\n").trim(), 700);
		return why === "" ? [] : [{ id: post.id, post: text, project, about, note: why }];
	});
	if (notes.length > 0) {
		const answer = await ask(toJudge(settings.projects, notes), notes.length * 60, true);
		for (const id of wanting(answer ?? "")) if (all.has(id)) all.set(id, { ...all.get(id)!, why: "" });
	}
	const posts = await each(full, AT_ONCE, async ({ one, project, answers }, index): Promise<Kept> => {
		const about = all.get(String(index + 1));
		const post = await postOf(one, answers, about, project, parts);
		return { id: post.id, added: at, place: index / full.length, via: one.via, post };
	});
	return { posts, offered: offered.map(({ key }) => key), trouble, failed };
}

const shortOf = ({ text, card, quote }: Found): string =>
	[
		text,
		card === undefined || text.startsWith(card.title) ? "" : `[${card.title}]`,
		quote === undefined ? "" : `“${quote.text}”`,
	]
		.filter((part) => part !== "")
		.join(" ");
function tasteWords(marks: readonly KeptMark[]) {
	const newest = marks.toSorted((a, b) => b.at - a.at);
	const of = (...names: KeptMark["mark"][]) =>
		[...new Set(newest.filter(({ mark }) => names.includes(mark)).map(({ about }) => about.start))].slice(0, 8);
	return { liked: of("sent", "save", "like"), disliked: of("hide") };
}

export async function gather(lines: readonly Line[], signal: AbortSignal) {
	const failed = new Set<string>();
	let dead = 0;
	const all = await each(lines, AT_ONCE, (one) =>
		read(one, signal, (name) => failed.add(name)).catch((error: unknown) => {
			signal.throwIfAborted();
			world().heard?.(error);
			dead += 1;
			if (one.kind !== "words") failed.add(one.kind === "blog" ? siteOf(one.name) : one.name);
			return [];
		}),
	);
	const found = new Map<string, Found>();
	for (const one of all.flat()) {
		// An account the person follows says more of why it is here than some words.
		if (!found.has(one.key) || found.get(one.key)!.via.startsWith("words:")) found.set(one.key, one);
	}
	return { found: [...found.values()], failed: [...failed], dead };
}
/** The best of each source, in turns, so that one that talks much doesn't leave out the rest. */
function shuffled(all: readonly Found[], taste: Taste, at: number): Found[] {
	const worth = ({ counts, at: when, author, kind }: Found) =>
		Math.log10(Math.max(0, counts.likes) + 2 * Math.max(0, counts.reposts) + 1) * 0.5 -
		(at - when) / (3 * DAY) +
		taste({ project: "", author: author.handle, kind }) * 1.5;
	const groups = new Map<string, Found[]>();
	for (const one of all) {
		// Of an author the person sent away more than once, nothing.
		if (taste({ project: "", author: one.author.handle, kind: "" }) < -0.7) continue;
		const key = one.via.startsWith("words:") ? `${one.via} ${one.kind}` : one.via;
		groups.set(key, [...(groups.get(key) ?? []), one]);
	}
	const sorted = [...groups.values()].map((group) => group.toSorted((a, b) => worth(b) - worth(a)));
	const turns: Found[] = [];
	for (let turn = 0; sorted.some((group) => group.length > turn); turn += 1)
		turns.push(...sorted.flatMap((group) => group[turn] ?? []).toSorted((a, b) => worth(b) - worth(a)));
	return turns;
}

/** What only a chosen one is worth asking for: its answers, and how the page it links to shows itself. */
async function more(one: Found, signal: AbortSignal): Promise<{ one: Found; answers: Answer[] }> {
	const [answers, card] = await Promise.all([
		one.kind === "bluesky" && one.counts.replies > 0 ? blueskyReplies(one.key, 3, signal).catch(() => []) : [],
		preview(one, signal).catch(() => one.card),
	]);
	signal.throwIfAborted();
	return { one: card === undefined ? one : { ...one, card }, answers };
}
async function preview(one: Found, signal: AbortSignal): Promise<Found["card"]> {
	const { card } = one;
	if (card === undefined || card.picture !== "" || one.kind === "arxiv") return card;
	const { text, url } = await getText(card.url, signal, { max: 1_500_000, robots: true });
	const { title, picture } = previewIn(text);
	return { ...card, title: card.title || title, picture: publicUrl(picture, url.href)?.href ?? "" };
}

async function postOf(
	one: Found,
	answers: readonly Answer[],
	about: Told | undefined,
	project: string,
	parts: Parts,
): Promise<Post> {
	const { media, signal } = parts;
	const picture = (url: string) => media.bring(url, "picture", signal);
	const author = async ({ avatar, ...rest }: Somebody) => ({ ...rest, avatar: await picture(avatar) });
	const pictures = await Promise.all(
		one.pictures.map(async ({ url, ...rest }) => ({ ...rest, media: await picture(url) })),
	);
	const { video, card, quote } = one;
	const whole = video === undefined ? "" : await blueskyVideo(video, signal).catch(() => "");
	const replies: Reply[] = await Promise.all(
		answers.map(async ({ author: who, ...rest }, at) => ({
			...rest,
			author: await author(who),
			said: about?.replies[at] ?? "",
		})),
	);
	signal.throwIfAborted();
	return {
		...{ id: idOf(one.key), kind: one.kind, url: one.url, at: one.at, text: one.text, lang: one.lang, by: one.by },
		author: await author(one.author),
		said: about?.said ?? "",
		links: [...one.links],
		pictures: pictures.filter((each) => each.media !== ""),
		video:
			video === undefined
				? null
				: {
						...{ media: await media.bring(whole, "video", signal), poster: await picture(video.poster) },
						...{ width: video.width, height: video.height, seconds: 0, gif: false },
					},
		card: card === undefined ? null : { ...card, title: line(card.title), picture: await picture(card.picture) },
		quote:
			quote === undefined
				? null
				: {
						...quote,
						author: await author(quote.author),
						said: about?.quote ?? "",
						picture: await picture(quote.picture),
					},
		...{
			counts: one.counts,
			replies,
			project: about?.project || project,
			topic: about?.topic ?? "",
			why: about?.why ?? "",
		},
		...{ liked: false, saved: false, hidden: false },
	};
}
