// What the page holds of the feed: the posts it has seen, each once, so that a mark shows wherever the post is.
import { BACKGROUND_CONTEXT, type Context, type ThingId, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { type ThingViewProps, useHost, useThings } from "@earendil-works/pi-roam/v1/web";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { DeskKind, filesOf, type Mark, type Post, type Tab } from "./contract.ts";

export type Held = ThingViewProps<typeof DeskKind, readonly ["mine"]>["held"];
type Desk = NonNullable<Held["can"]["read"]>;
export type Call = <T>(fn: (desk: Desk, ctx: Context) => Promise<T>) => Promise<T>;
/** Where each file is, for as long as this page lives; asked for before what shows it is drawn. */
const addresses = new Map<string, string>();
export const media = (name: string): string | undefined => addresses.get(name);
/** At most once an hour: a Pi that started again knows none of the addresses it gave. */
let renewed = 0;
export const CHUNK = 10;

export type Overlay =
	| { readonly kind: "send"; readonly post: Post | undefined; readonly words?: string }
	| { readonly kind: "menu"; readonly post: Post; readonly what: "more" | "why" | "repost"; readonly at: DOMRect }
	| { readonly kind: "photo"; readonly post: Post; readonly index: number }
	| { readonly kind: "drawer" };
export type Feed = {
	readonly call: Call;
	readonly beat: number;
	readonly posts: ReadonlyMap<string, Post>;
	readonly load: (ids: readonly string[]) => Promise<void>;
	readonly mark: (post: Post, mark: Mark, on: boolean) => void;
	/** Goes up when a mark or an account changed what comes next. */
	readonly turn: number;
	readonly follows: ReadonlySet<string>;
	readonly follow: (who: string, on: boolean) => void;
	readonly open: (id: string) => void;
	readonly over: (overlay: Overlay | undefined) => void;
	readonly say: (text: string) => void;
	readonly wide: boolean;
	/** Learns where the files of those are. */
	readonly find: (names: readonly string[]) => Promise<void>;
	/** A file isn't where it was. */
	readonly lost: () => void;
};
const FeedContext = createContext<Feed | undefined>(undefined);
export const FeedProvider = FeedContext.Provider;
export function useFeed(): Feed {
	const feed = useContext(FeedContext);
	if (feed === undefined) throw new Error("feed: outside of the section");
	return feed;
}

/** The desk as `workspace` sees it. */
export function useDesk(workspace: WorkspaceId): ThingId | undefined {
	const desks = useThings(workspace, { kind: DeskKind });
	return desks.kind === "ready" ? desks.rows.at(-1)?.thing : undefined;
}

export function usePosts(held: Held, failed: (error: unknown) => void) {
	const host = useHost();
	const desk = useRef(held.can.read);
	desk.current = held.can.read;
	const [posts, setPosts] = useState<ReadonlyMap<string, Post>>(new Map());
	const [turn, setTurn] = useState(0);
	const [followed, setFollowed] = useState<readonly string[]>([]);
	const { beat } = held.data.mine;
	const call: Call = useCallback(
		(fn) =>
			host.root(async (ctx) => {
				if (desk.current === undefined) throw new Error("feed: not yours to read");
				return fn(desk.current, ctx);
			}, BACKGROUND_CONTEXT),
		[host],
	);
	const find = useCallback(
		async (names: readonly string[]) => {
			const some = [...new Set(names)].filter((name) => name !== "" && !addresses.has(name));
			for (let at = 0; at < some.length; at += 200) {
				const part = some.slice(at, at + 200);
				const found = await call((read, ctx) => read.media({ names: part, again: false }, ctx));
				for (const [index, name] of part.entries()) addresses.set(name, found[index]!);
			}
		},
		[call],
	);
	const lost = useCallback(() => {
		if (Date.now() - renewed < 3_600_000) return;
		renewed = Date.now();
		const names = [...addresses.keys()].slice(0, 1_000);
		call((read, ctx) => read.media({ names, again: true }, ctx)).then((found) => {
			for (const [index, name] of names.entries()) addresses.set(name, found[index]!);
			setPosts((before) => new Map([...before].map(([id, post]) => [id, { ...post }])));
		}, failed);
	}, [call, failed]);
	const load = useCallback(
		async (ids: readonly string[]) => {
			for (let at = 0; at < ids.length; at += 40) {
				const some = await call((read, ctx) => read.posts({ ids: ids.slice(at, at + 40) }, ctx));
				// Without its pictures it is still read.
				await find(some.flatMap((post) => [...filesOf(post)])).catch(failed);
				setPosts((before) => new Map([...before, ...some.map((post) => [post.id, post] as const)]));
			}
		},
		[call, find, failed],
	);
	const mark = useCallback(
		(post: Post, what: Mark, on: boolean) => {
			const key = what === "like" ? "liked" : what === "save" ? "saved" : "hidden";
			const show = (value: boolean) =>
				setPosts((before) => {
					const now = before.get(post.id);
					return now === undefined ? before : new Map(before).set(post.id, { ...now, [key]: value });
				});
			show(on);
			call((read, ctx) => read.mark({ id: post.id, mark: what, on }, ctx)).then(
				() => setTurn((before) => before + 1),
				(error: unknown) => {
					show(!on);
					failed(error);
				},
			);
		},
		[call, failed],
	);
	// biome-ignore lint/correctness/useExhaustiveDependencies: asked again when something changed.
	useEffect(() => {
		call((read, ctx) => read.settings({}, ctx)).then(({ follows }) => setFollowed(follows), failed);
	}, [call, failed, beat]);
	const follow = useCallback(
		(who: string, on: boolean) => {
			setFollowed((before) => (on ? [...before, who] : before.filter((each) => each !== who)));
			call((read, ctx) => read.follow({ handle: who, on }, ctx)).then(() => setTurn((before) => before + 1), failed);
		},
		[call, failed],
	);
	const follows = useMemo(() => new Set(followed), [followed]);
	return { call, beat, posts, load, mark, turn, follows, follow, find, lost };
}

/** A tab's posts, some at a time. What the person marks moves only what they haven't got to yet. */
export function useList({ tab, name }: Tab, shown: boolean) {
	const { call, load, beat, turn } = useFeed();
	const [ids, setIds] = useState<readonly string[]>();
	const [count, setCount] = useState(0);
	/** Come since, and not put in until the person asks. */
	const [waiting, setWaiting] = useState<readonly string[]>([]);
	const [failed, setFailed] = useState(false);
	const now = useRef({ ids, count });
	now.current = { ids, count };
	const loading = useRef(false);
	const ask = useCallback(() => call((read, ctx) => read.order({ tab, name }, ctx)), [call, tab, name]);
	const grow = useCallback(async () => {
		const { ids: all, count: from } = now.current;
		if (loading.current || all === undefined || from >= all.length) return;
		loading.current = true;
		try {
			await load(all.slice(from, from + CHUNK));
			setCount(from + CHUNK);
		} catch {
			setFailed(true);
		} finally {
			loading.current = false;
		}
	}, [load]);
	// biome-ignore lint/correctness/useExhaustiveDependencies: asked again when something changed.
	useEffect(() => {
		if (!shown) return;
		let old = false;
		ask().then(
			async (order) => {
				if (old) return;
				setFailed(false);
				const { ids: before, count: got } = now.current;
				if (before === undefined || before.length === 0) {
					await load(order.slice(0, CHUNK)).catch(() => setFailed(true));
					if (old) return;
					setIds(order);
					setCount(CHUNK);
					return;
				}
				const seen = new Set(before.slice(0, got));
				const known = new Set(before);
				const news = tab === "you" ? order.filter((id) => !known.has(id)) : [];
				setWaiting((had) => [...new Set([...news, ...had])].filter((id) => order.includes(id)));
				const rest = order.filter((id) => !seen.has(id) && !news.includes(id));
				setIds(tab === "you" ? [...before.slice(0, got), ...rest] : order);
			},
			() => {
				if (!old) setFailed(true);
			},
		);
		return () => {
			old = true;
		};
	}, [ask, shown, beat, turn, load]);
	const showWaiting = useCallback(async () => {
		await load(waiting);
		setIds((before) => [...waiting, ...(before ?? []).filter((id) => !waiting.includes(id))]);
		setCount((before) => before + waiting.length);
		setWaiting([]);
	}, [load, waiting]);
	return { ids: ids?.slice(0, count), more: (ids?.length ?? 0) > count, waiting, showWaiting, grow, failed };
}
