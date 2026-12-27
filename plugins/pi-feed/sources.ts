// What each source has that is new, all alike. Free and without a key: Bluesky's and Hugging Face's public APIs,
// GitHub's (60 requests an hour), arXiv's (one every three seconds, as it asks), Hacker News' search by Algolia, and
// whatever feed a site gives. A source that fails is left out this time and says so.

import type { Kind } from "./contract.ts";
import { feedIn, isFeed, readFeed } from "./feeds.ts";
import { keyOf, type Line } from "./lines.ts";
import { getJson, getText, publicUrl } from "./network.ts";
import { clean, fromHtml, fromMarkdown, line, start } from "./plain.ts";
import { now, world } from "./world.ts";

export type Somebody = {
	readonly name: string;
	readonly handle: string;
	readonly url: string;
	/** The address of their picture; `""`: none. */
	readonly avatar: string;
	readonly verified: boolean;
};
export type Picture = { readonly url: string; readonly width: number; readonly height: number; readonly alt: string };
/** Something found, before it is chosen: with the addresses of what it shows, not brought yet. */
export type Found = {
	/** Its own name everywhere, to know it by. */
	readonly key: string;
	readonly kind: Kind;
	readonly url: string;
	readonly at: number;
	readonly author: Somebody;
	readonly text: string;
	readonly lang: string;
	readonly links: readonly { readonly text: string; readonly url: string }[];
	readonly pictures: readonly Picture[];
	readonly video?: { readonly did: string; readonly cid: string } & Omit<Picture, "url"> & { readonly poster: string };
	readonly card?: { readonly url: string; readonly title: string; readonly site: string; readonly picture: string };
	readonly quote?: {
		readonly author: Somebody;
		readonly at: number;
		readonly text: string;
		readonly url: string;
		readonly picture: string;
	};
	/** -1: it doesn't say. */
	readonly counts: { readonly replies: number; readonly reposts: number; readonly likes: number };
	readonly by: string;
	/** The line it came by. */
	readonly via: string;
};

const DAY = 86_400_000;
const BLUESKY = "https://api.bsky.app/xrpc/";
const MANY = { account: 15, words: 12, release: 3, model: 3, papers: 15, arxiv: 6, news: 8, blog: 6 };
/** Some blogs send every post they ever had, whole. */
const FEED_MAX = 8 * 1024 * 1024;
const NONE = { replies: -1, reposts: -1, likes: -1 };

type Any = Readonly<Record<string, unknown>>;
const obj = (value: unknown): Any => (typeof value === "object" && value !== null ? (value as Any) : {});
const list = (value: unknown): readonly Any[] => (Array.isArray(value) ? value.map(obj) : []);
const text = (value: unknown, most = 5_000): string => (typeof value === "string" ? value.slice(0, most) : "");
const count = (value: unknown): number =>
	typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.floor(value) : -1;
const href = (value: unknown): string => publicUrl(text(value, 2_000))?.href ?? "";
export const siteOf = (url: string): string => publicUrl(url)?.hostname.replace(/^www\./, "") ?? "";

// Bluesky

const LABELS = /^(porn|sexual|nudity|graphic-media|gore|spam|!hide|!warn|!takedown)$/;
const profile = (handle: string) => `https://bsky.app/profile/${encodeURIComponent(handle)}`;
function somebody(of: Any): Somebody {
	const handle = text(of.handle, 260);
	const { verifiedStatus, trustedVerifierStatus } = obj(of.verification);
	return {
		...{ name: line(text(of.displayName, 200)) || handle, handle, url: profile(handle) },
		avatar: href(text(of.avatar).replace("/img/avatar/", "/img/avatar_thumbnail/")),
		verified: verifiedStatus === "valid" || trustedVerifierStatus === "valid",
	};
}
const placeOf = (uri: string, handle: string) =>
	`${profile(handle)}/post/${encodeURIComponent(uri.split("/").pop() ?? "")}`;
const sizeOf = (ratio: Any) => ({ width: Math.max(0, count(ratio.width)), height: Math.max(0, count(ratio.height)) });
function linksOf(record: Any, said: string) {
	const bytes = Buffer.from(said);
	return list(record.facets).flatMap(({ index, features }) => {
		const { byteStart, byteEnd } = obj(index);
		const url = href(list(features).find((each) => each.uri !== undefined)?.uri);
		if (url === "" || typeof byteStart !== "number" || typeof byteEnd !== "number") return [];
		return [{ text: bytes.subarray(byteStart, byteEnd).toString("utf8"), url }];
	});
}
/** A post as Bluesky gives it; `undefined`: an answer to another, or not to be shown. */
export function blueskyPost(post: Any, via: string, by = ""): Found | undefined {
	const record = obj(post.record);
	const author = somebody(obj(post.author));
	const uri = text(post.uri);
	if (uri === "" || author.handle === "" || record.reply !== undefined) return undefined;
	if ([...list(post.labels), ...list(obj(post.author).labels)].some(({ val }) => LABELS.test(text(val))))
		return undefined;
	const said = clean(text(record.text));
	const embed = obj(post.embed);
	const media = embed.media === undefined ? embed : obj(embed.media);
	const pictures = list(media.images).map((each) => ({
		...{ url: href(each.thumb), alt: line(text(each.alt, 1_000)) },
		...sizeOf(obj(each.aspectRatio)),
	}));
	const outside = obj(media.external);
	const shown = obj(embed.record);
	const quoted = shown.author === undefined ? obj(shown.record) : shown;
	const video = /embed\.video/.test(text(media.$type)) && text(media.cid) !== "";
	const [url, quotedText] = [href(outside.uri), clean(text(obj(quoted.value).text))];
	if (said === "" && pictures.length === 0 && !video) return undefined;
	const links = linksOf(record, text(record.text));
	return {
		...{ key: uri, kind: "bluesky", url: placeOf(uri, author.handle), author, by, via, text: said, links },
		at: Date.parse(text(record.createdAt)) || Date.parse(text(post.indexedAt)) || 0,
		lang: text((record.langs as unknown[] | undefined)?.[0], 12),
		pictures: pictures.filter((each) => each.url !== "").slice(0, 4),
		...(video
			? {
					video: {
						...{ did: text(obj(post.author).did), cid: text(media.cid), poster: href(media.thumbnail) },
						...{ alt: line(text(media.alt, 1_000)), ...sizeOf(obj(media.aspectRatio)) },
					},
				}
			: {}),
		...(url === ""
			? {}
			: { card: { url, title: line(text(outside.title, 300)), site: siteOf(url), picture: href(outside.thumb) } }),
		...(quoted.author === undefined || quotedText === ""
			? {}
			: {
					quote: {
						...{ author: somebody(obj(quoted.author)), text: quotedText },
						at: Date.parse(text(obj(quoted.value).createdAt)) || 0,
						url: placeOf(text(quoted.uri), text(obj(quoted.author).handle)),
						picture: href(list(obj(list(quoted.embeds)[0]).images)[0]?.thumb),
					},
				}),
		counts: { replies: count(post.replyCount), reposts: count(post.repostCount), likes: count(post.likeCount) },
	};
}
async function blueskyAccount(name: string, via: string, signal?: AbortSignal): Promise<Found[]> {
	const query = new URLSearchParams({ actor: name, filter: "posts_no_replies", limit: String(MANY.account) });
	const { feed } = obj(await getJson(`${BLUESKY}app.bsky.feed.getAuthorFeed?${query}`, signal));
	return list(feed).flatMap(({ post, reason }) => {
		const by = reason === undefined ? "" : somebody(obj(obj(reason).by)).name;
		return blueskyPost(obj(post), via, by) ?? [];
	});
}
async function blueskyWords(words: string, via: string, signal?: AbortSignal): Promise<Found[]> {
	const since = new Date(now() - 3 * DAY).toISOString();
	const query = new URLSearchParams({ q: words, sort: "top", limit: String(MANY.words), since });
	const { posts } = obj(await getJson(`${BLUESKY}app.bsky.feed.searchPosts?${query}`, signal));
	// Of the whole network, only what somebody else found worth it.
	return list(posts).flatMap((post) => (count(post.likeCount) < 3 ? [] : (blueskyPost(post, via) ?? [])));
}
export type Answer = Pick<Found, "author" | "at" | "text" | "url"> & { readonly likes: number };
/** The answers to a post that most people liked. */
export async function blueskyReplies(uri: string, most: number, signal?: AbortSignal): Promise<Answer[]> {
	const query = new URLSearchParams({ uri, depth: "1", parentHeight: "0" });
	const { thread } = obj(await getJson(`${BLUESKY}app.bsky.feed.getPostThread?${query}`, signal));
	return list(obj(thread).replies)
		.map(({ post }) => obj(post))
		.filter(({ uri: at, labels }) => at !== undefined && !list(labels).some(({ val }) => LABELS.test(text(val))))
		.sort((a, b) => count(b.likeCount) - count(a.likeCount))
		.flatMap((post) => {
			const author = somebody(obj(post.author));
			const record = obj(post.record);
			const said = clean(text(record.text));
			if (said === "" || author.handle === "") return [];
			const at = Date.parse(text(record.createdAt)) || 0;
			return [
				{
					author,
					at,
					text: said,
					url: placeOf(text(post.uri), author.handle),
					likes: Math.max(0, count(post.likeCount)),
				},
			];
		})
		.slice(0, most);
}
/** Where the whole video is, from the server that keeps its author's things. */
export async function blueskyVideo({ did, cid }: { did: string; cid: string }, signal?: AbortSignal): Promise<string> {
	const web = /^did:web:([a-z0-9.-]+)$/.exec(did)?.[1];
	if (web === undefined && !/^did:plc:[a-z2-7]{24}$/.test(did)) throw new Error("feed: no such author");
	const about = web === undefined ? `https://plc.directory/${did}` : `https://${web}/.well-known/did.json`;
	const { service } = obj(await getJson(about, signal));
	const home = href(list(service).find(({ id }) => text(id).endsWith("#atproto_pds"))?.serviceEndpoint);
	if (home === "") throw new Error("feed: no home");
	return `${new URL(home).origin}/xrpc/com.atproto.sync.getBlob?${new URLSearchParams({ did, cid })}`;
}

// The others

async function github(name: string, via: string, signal?: AbortSignal): Promise<Found[]> {
	const found = await getJson(`https://api.github.com/repos/${name}/releases?per_page=20`, signal);
	const owner = name.split("/")[0]!;
	const out = list(found).filter((each) => each.draft !== true && each.prerelease !== true);
	return out.slice(0, MANY.release).flatMap((each) => {
		const url = href(each.html_url);
		if (url === "") return [];
		const title = line(text(each.name, 200)) || text(each.tag_name, 100);
		const said = fromMarkdown(text(each.body, 12_000));
		const notes = start(said.startsWith(title) ? said.slice(title.length).trim() : said, 500);
		return [
			{
				...{ key: url, kind: "github" as const, url, via, by: "", lang: "", links: [], pictures: [], counts: NONE },
				at: Date.parse(text(each.published_at)) || 0,
				author: {
					...{ name: name.split("/")[1]!, handle: name, url: `https://github.com/${name}`, verified: false },
					avatar: `https://github.com/${owner}.png?size=96`,
				},
				text: notes === "" ? title : `${title}\n\n${notes}`,
			},
		];
	});
}
const hugging = (id: string) => `https://huggingface.co/${id}`;
async function huggingface(name: string, via: string, signal?: AbortSignal): Promise<Found[]> {
	const query = new URLSearchParams({ author: name, sort: "createdAt", limit: String(MANY.model) });
	const found: Found[] = [];
	for (const each of list(await getJson(`https://huggingface.co/api/models?${query}`, signal))) {
		const id = text(each.id, 200);
		const at = Date.parse(text(each.createdAt)) || 0;
		if (!/^[\w.-]+\/[\w.-]+$/.test(id) || now() - at > 14 * DAY) continue;
		const card = await getText(`${hugging(id)}/raw/main/README.md`, signal).catch(() => undefined);
		const about = fromMarkdown(
			(card?.text ?? "")
				.replace(/^---\n[\s\S]*?\n---\n/, "")
				.slice(0, 12_000)
				.replace(/^\|.*$/gm, ""),
		);
		found.push({
			...{
				key: hugging(id),
				kind: "huggingface",
				url: hugging(id),
				at,
				via,
				by: "",
				lang: "",
				links: [],
				pictures: [],
			},
			author: { name, handle: name, url: hugging(name), avatar: "", verified: false },
			text: start(about, 500) || id,
			card: {
				...{ url: hugging(id), title: id, site: "huggingface.co" },
				picture: `https://cdn-thumbnails.huggingface.co/social-thumbnails/models/${id}.png`,
			},
			counts: { ...NONE, likes: count(each.likes) },
		});
	}
	return found;
}
const paper = (id: string, title: string, about: string, at: number, who: string, via: string): Found => ({
	...{ key: `arxiv:${id.replace(/v\d+$/, "")}`, kind: "arxiv", url: `https://arxiv.org/abs/${id}`, at, via, by: "" },
	author: { name: who, handle: "arxiv.org", url: `https://arxiv.org/abs/${id}`, avatar: "", verified: false },
	...{ text: start(line(about), 480), lang: "en", links: [], pictures: [], counts: NONE },
	card: { url: `https://arxiv.org/abs/${id}`, title, site: "arxiv.org", picture: "" },
});
async function papers(via: string, signal?: AbortSignal): Promise<Found[]> {
	const found = await getJson(`https://huggingface.co/api/daily_papers?limit=${MANY.papers}`, signal);
	return list(found).flatMap(({ paper: each, publishedAt }) => {
		const { id, title, summary, upvotes, authors } = obj(each);
		if (!/^\d{4}\.\d{4,6}$/.test(text(id))) return [];
		const at = Date.parse(text(publishedAt)) || 0;
		const made = paper(
			text(id),
			line(text(title, 300)),
			text(summary),
			at,
			authorsOf(list(authors).map((a) => text(a.name))),
			via,
		);
		return [{ ...made, counts: { ...NONE, likes: count(upvotes) } }];
	});
}
const authorsOf = (names: readonly string[]): string =>
	names.length === 0 ? "arXiv" : names.length > 2 ? `${line(names[0]!)} et al.` : names.map(line).join(", ");
/** One request at a time, and three seconds between them, of everybody here together: what arXiv asks for. */
let arxivTurn: Promise<unknown> = Promise.resolve();
function arxivText(address: string, signal?: AbortSignal): Promise<string> {
	const mine = arxivTurn.then(async () => {
		signal?.throwIfAborted();
		return (await getText(address, signal)).text;
	});
	const pause = () => new Promise((done) => setTimeout(done, world().ask === undefined ? 3_100 : 0));
	arxivTurn = mine.then(pause, pause);
	return mine;
}
async function arxiv(words: string, via: string, signal?: AbortSignal): Promise<Found[]> {
	const asked = words
		.split(" ")
		.map((each) => `all:${each.replace(/[^\p{L}\p{N}.-]/gu, "")}`)
		.filter((each) => each !== "all:");
	const query = new URLSearchParams({
		...{ search_query: asked.join(" AND "), sortBy: "submittedDate", sortOrder: "descending" },
		max_results: String(MANY.arxiv),
	});
	const xml = await arxivText(`https://export.arxiv.org/api/query?${query}`, signal);
	return (xml.match(/<entry>[\s\S]*?<\/entry>/g) ?? []).flatMap((block) => {
		const of = (name: string) => fromHtml(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(block)?.[1] ?? "");
		const id = /arxiv\.org\/abs\/(\d{4}\.\d{4,6}(v\d+)?)/.exec(of("id"))?.[1];
		if (id === undefined) return [];
		const names = [...block.matchAll(/<name>([^<]*)<\/name>/g)].map((each) => each[1]!);
		return [paper(id, line(of("title")), of("summary"), Date.parse(of("published")) || 0, authorsOf(names), via)];
	});
}
async function news(words: string, via: string, signal?: AbortSignal): Promise<Found[]> {
	const since = Math.floor((now() - 4 * DAY) / 1_000);
	const query = new URLSearchParams({ query: words, tags: "story", hitsPerPage: String(MANY.news) });
	query.set("numericFilters", `points>20,created_at_i>${since}`);
	const { hits } = obj(await getJson(`https://hn.algolia.com/api/v1/search_by_date?${query}`, signal));
	return list(hits).flatMap((each) => {
		const [id, title, who] = [text(each.objectID, 20), line(text(each.title, 300)), text(each.author, 60)];
		if (!/^\d+$/.test(id) || title === "") return [];
		const url = `https://news.ycombinator.com/item?id=${id}`;
		const out = href(each.url);
		return [
			{
				...{ key: url, kind: "hackernews" as const, url, via, by: "", lang: "en", links: [], pictures: [] },
				at: (count(each.created_at_i) || 0) * 1_000,
				author: {
					...{ name: who, handle: who, avatar: "", verified: false },
					url: `https://news.ycombinator.com/user?id=${encodeURIComponent(who)}`,
				},
				text: title,
				...(out === "" ? {} : { card: { url: out, title, site: siteOf(out), picture: "" } }),
				counts: { ...NONE, likes: count(each.points), replies: count(each.num_comments) },
			},
		];
	});
}
/** What some blogs add to every post of their feed. */
const withoutFooter = (said: string) => said.replace(/\s*The post [^\n]{1,300} appeared first on [^\n]{1,120}$/, "");
async function blog(address: string, via: string, signal?: AbortSignal): Promise<Found[]> {
	let { text: read, url } = await getText(address, signal, {
		max: FEED_MAX,
		robots: !/feed|rss|atom|\.xml/i.test(address),
	});
	if (!isFeed(read)) {
		const at = feedIn(read);
		if (at === undefined) throw new Error("feed: no feed there");
		({ text: read, url } = await getText(new URL(at, url).href, signal, { max: FEED_MAX }));
	}
	const { title, entries } = readFeed(read, MANY.blog);
	const home = siteOf(entries[0]?.url ?? "") || siteOf(url.href);
	return entries
		.toSorted((a, b) => b.at - a.at)
		.slice(0, MANY.blog)
		.flatMap((each) => {
			const link = publicUrl(each.url, url.href)?.href;
			if (link === undefined) return [];
			const more = each.text === "" || each.text.startsWith(each.title) ? "" : start(withoutFooter(each.text), 380);
			return [
				{
					...{
						key: link,
						kind: "blog" as const,
						url: link,
						at: each.at,
						via,
						by: "",
						lang: "",
						links: [],
						pictures: [],
					},
					author: {
						...{ name: title || home, handle: siteOf(address) || home, verified: false },
						...{ url: `https://${home}/`, avatar: `https://${home}/apple-touch-icon.png` },
					},
					text: more === "" ? each.title : `${each.title}\n\n${more}`,
					card: {
						url: link,
						title: each.title,
						site: siteOf(link),
						picture: publicUrl(each.picture, url.href)?.href ?? "",
					},
					counts: NONE,
				},
			];
		});
}

const PLACES = ["Bluesky", "Hacker News", "arXiv"] as const;
/** What a line has now; fails when none of the places it names answered. `missed` hears of those that didn't. */
export async function read(from: Line, signal?: AbortSignal, missed?: (name: string) => void): Promise<Found[]> {
	const via = keyOf(from);
	const { kind, name } = from;
	if (kind === "bluesky") return blueskyAccount(name, via, signal);
	if (kind === "github") return github(name, via, signal);
	if (kind === "huggingface") return huggingface(name, via, signal);
	if (kind === "papers") return papers(via, signal);
	if (kind === "blog") return blog(name, via, signal);
	const all = await Promise.allSettled([
		blueskyWords(name, via, signal),
		news(name, via, signal),
		arxiv(name, via, signal),
	]);
	for (const [at, { status }] of all.entries()) if (status === "rejected") missed?.(PLACES[at]!);
	const good = all.flatMap((each) => (each.status === "fulfilled" ? [each.value] : []));
	if (good.length === 0) throw new Error("feed: nobody answered");
	return good.flat();
}
