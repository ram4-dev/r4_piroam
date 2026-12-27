// The desk: one in Pi, what the bar's entry opens. For people only: an agent gets nothing from it, and each person has
// their own feed, sources and marks.

import {
	arr,
	bool,
	int,
	type KindName,
	method,
	nul,
	obj,
	oneOf,
	type Static,
	str,
	union,
	viewer,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { Project as CodingProject } from "@earendil-works/pi-roam/v1/coding";
import { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { messages } from "./messages.ts";
import { feedPlugin } from "./plugin.ts";

export const DeskView = feedPlugin.view("desk");

export const KINDS = ["bluesky", "github", "huggingface", "arxiv", "hackernews", "blog"] as const;
export type Kind = (typeof KINDS)[number];
/** What a line of the person's sources can be (`lines.ts`). */
export const LINE_KINDS = ["bluesky", "github", "huggingface", "papers", "blog", "words"] as const;
export const LANGUAGES = ["es-AR", "es", "en", "pt", "fr", "de", "it", "ja"] as const;
export type Language = (typeof LANGUAGES)[number];
export const THEMES = ["auto", "light", "dim", "dark"] as const;
export const MARKS = ["like", "save", "hide"] as const;
export type Mark = (typeof MARKS)[number];
/** Why there is nothing new, or not all of it. */
export const TROUBLES = ["noModel", "provider", "model", "tokens", "sources", "disk"] as const;
export type Trouble = (typeof TROUBLES)[number];

/** `media`: a file of `media.ts`, by its name; `""`: none. */
const Media = str({ max: 80 });
export const Author = obj({ name: str(), handle: str(), url: str(), avatar: Media, verified: bool() });
export type Author = Static<typeof Author>;
const Link = obj({ text: str(), url: str() });
export const Reply = obj({ author: Author, at: int(), text: str(), said: str(), url: str(), likes: int() });
export type Reply = Static<typeof Reply>;
export const Post = obj({
	id: str(),
	kind: oneOf(...KINDS),
	url: str(),
	at: int(),
	author: Author,
	/** As its author wrote it. */
	text: str(),
	/** In the person's language; `""`: it was already, or there is no translation. */
	said: str(),
	/** The language it was written in, as its source says; `""`: it doesn't. */
	lang: str(),
	links: arr(Link),
	pictures: arr(obj({ media: Media, width: int(), height: int(), alt: str() })),
	/** `media` `""`: too big to keep, and seen where it was posted. `seconds` 0: not known. */
	video: union([
		nul(),
		obj({ media: Media, poster: Media, width: int(), height: int(), seconds: int(), gif: bool() }),
	]),
	card: union([nul(), obj({ url: str(), title: str(), site: str(), picture: Media })]),
	quote: union([nul(), obj({ author: Author, at: int(), text: str(), said: str(), url: str(), picture: Media })]),
	/** -1: its source doesn't say. */
	counts: obj({ replies: int(), reposts: int(), likes: int() }),
	/** Who brought it to the person, by reposting it; `""`. */
	by: str(),
	replies: arr(Reply),
	/** The person's project it helps, what it is about, and what to do with it. */
	project: str(),
	topic: str(),
	why: str(),
	liked: bool(),
	saved: bool(),
	hidden: bool(),
});
export type Post = Static<typeof Post>;

/** The files it shows, by their names. */
export function filesOf({ author, pictures, video, card, quote, replies }: Post): Set<string> {
	const names = [
		...[author.avatar, video?.media, video?.poster, card?.picture, quote?.author.avatar, quote?.picture],
		...pictures.map(({ media }) => media),
		...replies.map((each) => each.author.avatar),
	];
	return new Set(names.filter((name): name is string => name !== undefined && name !== ""));
}

export const MOST = { projects: 12, sources: 150, times: 6 } as const;
export const Project = obj({ name: str({ min: 1, max: 40 }), about: str({ max: 600 }) });
export type Project = Static<typeof Project>;
export const Settings = obj({
	on: bool(),
	projects: arr(Project),
	/** One a line, as the person wrote it. */
	sources: arr(str({ min: 1, max: 300 })),
	language: oneOf(...LANGUAGES),
	/** `HH:MM`, by the clock of `zone`. */
	times: arr(str({ pattern: "^([01][0-9]|2[0-3]):[0-5][0-9]$" })),
	zone: str({ min: 1, max: 60 }),
	/** Posts each time. */
	each: int({ min: 5, max: 40 }),
	/** The most tokens of a day. */
	tokens: int({ min: 20_000, max: 5_000_000 }),
	/** The most disk its pictures and videos take, in MB. */
	disk: int({ min: 20, max: 2_000 }),
	model: union([ModelChoice, nul()]),
	theme: oneOf(...THEMES),
});
export type Settings = Static<typeof Settings>;

export const TABS = ["you", "following", "project", "saved", "liked", "sent", "words"] as const;
/** `name`: a project's, or the words looked for. */
export const Tab = obj({ tab: oneOf(...TABS), name: str({ max: 200 }) });
export type Tab = Static<typeof Tab>;
const Id = str({ min: 1, max: 40 });

export const DeskKind = feedPlugin.thing("desk", {
	version: 1,
	state: {
		mine: obj({
			ready: bool(),
			/** Goes up when there is something to read again. */
			beat: int(),
			/** There are projects and sources to work with. */
			set: bool(),
			working: bool(),
			/** The last time it looked, and the next; 0: never. */
			last: int(),
			next: int(),
			trouble: union([oneOf(...TROUBLES), nul()]),
			/** The sources that didn't answer the last time. */
			failed: arr(str()),
			/** What came since the person last looked. */
			fresh: int(),
			theme: oneOf(...THEMES),
		}),
	},
	methods: {
		/** The posts of a tab, in order, by their names only. */
		order: method(Tab, arr(str())),
		posts: method(obj({ ids: arr(Id) }), arr(Post)),
		/** Where the browser finds those files, in order; `again`: the addresses given before no longer do. */
		media: method(obj({ names: arr(Media), again: bool() }), arr(str())),
		mark: method(obj({ id: Id, mark: oneOf(...MARKS), on: bool() }), nul()),
		/** The person is looking: what keeps it working. */
		look: method(obj({}), nul()),
		/** Looks for posts now; `false`: it was looking already. */
		refresh: method(obj({}), bool()),
		aside: method(
			obj({}),
			obj({
				topics: arr(obj({ name: str(), project: str(), count: int() })),
				/** Those of its posts whom the person doesn't follow yet. */
				people: arr(Author),
			}),
		),
		follow: method(obj({ handle: str({ min: 1, max: 300 }), on: bool() }), nul()),
		settings: method(obj({}), obj({ settings: Settings, used: int(), disk: int(), follows: arr(str()) })),
		change: method(Settings, nul()),
		/** Whether a line can be read, and what it is. */
		check: method(
			obj({ line: str({ min: 1, max: 300 }) }),
			obj({ kind: oneOf(...LINE_KINDS, "refused", "unknown"), name: str(), found: int() }),
		),
		/** Words to look for, thought up by the model from the projects; none is kept. */
		suggest: method(obj({}), obj({ words: arr(str()), trouble: union([oneOf(...TROUBLES), nul()]) })),
		/** Opens a session in `place` with the post as data and the person's words. */
		send: method(
			obj({
				/** `""`: only the words. */
				id: str({ max: 40 }),
				words: str({ min: 1, max: 4_000 }),
				place: WorkspaceId,
				request: str({ min: 1, max: 60 }),
			}),
			obj({ session: WorkspaceId }),
		),
	},
	ticks: {
		read: {
			label: messages.message("tickRead"),
			for: "people",
			gives: [
				...(["mine", "order", "posts", "media", "mark", "look", "refresh", "aside"] as const),
				...(["follow", "settings", "change", "check", "suggest", "send"] as const),
			],
			atLeast: viewer,
		},
	},
	seed: { name: "Feed", input: {} },
	input: obj({}),
});

/** Where a session may be opened for a post: the projects, and the collies' places (their plugin's kind, by name). */
export const Places = feedPlugin.selection("places", {
	kinds: [CodingProject, { name: "ram4.captains.captain" as KindName }],
	depth: "below",
	sort: [{ by: "touchedAt", dir: "desc" }],
});
