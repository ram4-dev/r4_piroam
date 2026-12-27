// The section: the timeline with its tabs, side by side as in any social app, and what the person opened over it. On a
// phone it has a bar of its own below; with more room, the sections at one side and what is talked about at the other.

import { type ThingViewProps, useMessages } from "@earendil-works/pi-roam/v1/web";
import {
	type CSSProperties,
	type KeyboardEvent,
	type ReactNode,
	type UIEvent,
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import type { Author, DeskKind, Tab } from "./contract.ts";
import styles from "./feed.module.css";
import {
	BellIcon,
	DogIcon,
	GearIcon,
	HomeIcon,
	LikeIcon,
	PlusIcon,
	SaveIcon,
	SearchIcon,
	TalkIcon,
	UpIcon,
} from "./icons.tsx";
import { messages } from "./messages.ts";
import { Over } from "./overlays.tsx";
import { Detail, Nothing, Page, Posts, SearchBox, Turning } from "./pages.tsx";
import { Face, PostRow, Site } from "./post.tsx";
import type { FeedRoute } from "./route.ts";
import { useRowRoom } from "./row-room.ts";
import { SettingsPage } from "./settings.tsx";
import { type Feed, FeedProvider, type Overlay, useFeed, useList, usePosts } from "./use-feed.ts";

const WIDE = 700;
/** How tall the tabs are on a phone: how far they go away. */
const HEAD = 46;
type Props = ThingViewProps<typeof DeskKind, readonly ["mine"], FeedRoute>;

export function Board({ held, workspace, route }: Props) {
	const { t } = useMessages(messages);
	const { mine } = held.data;
	const [said, setSaid] = useState<{ readonly text: string }>();
	const say = useCallback((text: string) => setSaid({ text }), []);
	const failed = useCallback((error: unknown) => say(error instanceof Error ? error.message : String(error)), [say]);
	const data = usePosts(held, failed);
	const [overlay, over] = useState<Overlay>();
	const root = useRef<HTMLDivElement>(null);
	const [wide, setWide] = useState(true);
	const [bar, room] = useRowRoom();
	useLayoutEffect(() => {
		const element = root.current!;
		const measure = () => setWide(element.clientWidth >= WIDE);
		measure();
		const sized = new ResizeObserver(measure);
		sized.observe(element);
		return () => sized.disconnect();
	}, []);
	useEffect(() => {
		if (said === undefined) return;
		const timer = setTimeout(() => setSaid(undefined), 2_600);
		return () => clearTimeout(timer);
	}, [said]);
	// What came is seen while the page is: and seeing it is what keeps the feed working.
	const { call } = data;
	const { beat, ready } = mine;
	// biome-ignore lint/correctness/useExhaustiveDependencies: told again when there is something new.
	useEffect(() => {
		const look = () => {
			if (ready && document.visibilityState === "visible")
				call((read, ctx) => read.look({}, ctx)).catch(() => undefined);
		};
		look();
		document.addEventListener("visibilitychange", look);
		return () => document.removeEventListener("visibilitychange", look);
	}, [call, beat, ready]);

	const at = route.value;
	const go = route.go;
	const home = useCallback(() => go({ kind: "home" }), [go]);
	const feed = useMemo<Feed>(
		() => ({ ...data, over, say, wide, open: (id) => go({ kind: "post", id }) }),
		[data, say, wide, go],
	);
	const none = (title: string, text: string) => <Nothing text={text} title={title} />;
	let page: ReactNode = null;
	if (at.kind === "post") page = <Detail id={at.id} key={at.id} onBack={home} />;
	else if (at.kind === "search")
		page = (
			<Page
				head={
					<SearchBox focus={at.words === ""} onGo={(words) => go({ kind: "search", words })} words={at.words} />
				}
				onBack={home}
				title={t("search")}
			>
				{at.words === "" ? (
					<Topics onGo={(words) => go({ kind: "search", words })} />
				) : (
					<Posts
						empty={none(t("nothingFound"), t("nothingFor", at.words))}
						key={at.words}
						tab={{ tab: "words", name: at.words }}
					/>
				)}
			</Page>
		);
	else if (at.kind === "settings")
		page = (
			<Page onBack={home} title={t("settings")}>
				<SettingsPage onSaved={home} workspace={workspace} />
			</Page>
		);
	else if (at.kind === "news")
		page = (
			<Page onBack={home} title={t("news")}>
				<Posts empty={none(t("noNews"), t("noNewsText"))} only="why" tab={{ tab: "you", name: "" }} />
			</Page>
		);
	else if (at.kind !== "home") {
		const words = {
			saved: ["savedPosts", "noSaved", "noSavedText"],
			liked: ["liked", "noLiked", "noLikedText"],
			sent: ["sentPosts", "noSent", "noSentText"],
		} as const;
		const [title, empty, text] = words[at.kind];
		page = (
			<Page key={at.kind} onBack={home} title={t(title)}>
				<Posts empty={none(t(empty), t(text))} tab={{ tab: at.kind, name: "" }} />
			</Page>
		);
	}
	const compose = () => over({ kind: "send", post: undefined });
	const sections = [
		{ kind: "home", icon: <HomeIcon />, text: t("home") },
		{ kind: "search", icon: <SearchIcon />, text: t("explore") },
		{ kind: "news", icon: <BellIcon />, text: t("news") },
		{ kind: "sent", icon: <TalkIcon />, text: t("sentPosts") },
		{ kind: "saved", icon: <SaveIcon />, text: t("savedPosts") },
		{ kind: "liked", icon: <LikeIcon />, text: t("liked") },
		{ kind: "settings", icon: <GearIcon />, text: t("settings") },
	] as const;
	const shown = at.kind === "post" ? "home" : at.kind;
	const section = ({ kind, icon, text }: (typeof sections)[number]) => (
		<button
			aria-current={shown === kind ? "page" : undefined}
			aria-label={text}
			data-feed-go={kind}
			key={kind}
			onClick={() => (kind === "search" ? go({ kind, words: "" }) : go({ kind }))}
			title={text}
			type="button"
		>
			{icon}
			<span>{text}</span>
			{kind === "news" && mine.fresh > 0 ? <i>{mine.fresh > 99 ? "99+" : mine.fresh}</i> : null}
		</button>
	);
	const [first, second, third, fourth] = sections;
	return (
		<FeedProvider value={feed}>
			<div className={styles.feed} data-feed-board={wide ? "wide" : "phone"} data-theme={mine.theme} ref={root}>
				{wide ? (
					<nav aria-label={t("feed")} className={styles.rail}>
						{sections.map(section)}
						<button
							aria-label={t("write")}
							className={styles.button}
							data-feed-write=""
							onClick={compose}
							title={t("write")}
							type="button"
						>
							<PlusIcon />
							<span>{t("write")}</span>
						</button>
					</nav>
				) : null}
				<main
					className={styles.column}
					data-over={page === null ? undefined : ""}
					ref={bar}
					style={{ "--room-start": `${room.start}px`, "--room-end": `${room.end}px` } as CSSProperties}
				>
					<Timeline desk={mine} go={go} onAnswered={say} wide={wide} />
					{page}
					{wide ? null : (
						<>
							<nav aria-label={t("feed")} className={styles.below}>
								{section(first)}
								{section(second)}
								<button aria-label={t("write")} data-feed-write="" onClick={compose} type="button">
									<DogIcon />
								</button>
								{section(third)}
								{section(fourth)}
							</nav>
							<button aria-label={t("write")} className={styles.float} onClick={compose} type="button">
								<PlusIcon />
							</button>
						</>
					)}
				</main>
				<aside aria-label={t("explore")} className={styles.aside}>
					<SearchBox onGo={(words) => go({ kind: "search", words })} words="" />
					<section>
						<h2>{t("happening")}</h2>
						<Topics most={5} onGo={(words) => go({ kind: "search", words })} />
					</section>
					<People />
				</aside>
				{overlay === undefined ? null : <Over go={go} overlay={overlay} workspace={workspace} />}
				<output className={styles.toast} data-shown={said === undefined ? undefined : ""}>
					{said?.text}
				</output>
			</div>
		</FeedProvider>
	);
}

type TimelineProps = {
	readonly desk: Props["held"]["data"]["mine"];
	readonly go: (route: FeedRoute) => void;
	readonly wide: boolean;
	readonly onAnswered: (text: string) => void;
};
/** The tabs, each a page beside the other: a finger goes from one to the next. */
function Timeline({ desk, go, wide, onAnswered }: TimelineProps) {
	const { t } = useMessages(messages);
	const { call, over } = useFeed();
	const [projects, setProjects] = useState<readonly string[]>([]);
	const [active, setActive] = useState(0);
	const [seen, setSeen] = useState<ReadonlySet<number>>(new Set([0]));
	const pager = useRef<HTMLDivElement>(null);
	const head = useRef<HTMLDivElement>(null);
	const tabsRef = useRef<HTMLDivElement>(null);
	const last = useRef({ top: 0, hidden: 0 });
	const { beat, set } = desk;
	// biome-ignore lint/correctness/useExhaustiveDependencies: asked again when something changed.
	useEffect(() => {
		call((read, ctx) => read.settings({}, ctx)).then(
			({ settings }) =>
				setProjects((before) => {
					const names = settings.projects.map(({ name }) => name);
					return names.join("\n") === before.join("\n") ? before : names;
				}),
			() => undefined,
		);
	}, [call, beat]);
	const tabs = useMemo<{ readonly tab: Tab; readonly text: string }[]>(
		() => [
			{ tab: { tab: "you", name: "" }, text: t("you") },
			{ tab: { tab: "following", name: "" }, text: t("following") },
			...projects.map((name) => ({ tab: { tab: "project" as const, name }, text: name })),
		],
		[projects, t],
	);
	const show = (at: number) => {
		const element = pager.current!;
		if (at === active) element.children[at]?.scrollTo({ top: 0, behavior: "smooth" });
		else
			element.scrollTo({
				left: at * element.clientWidth,
				behavior: wide || Math.abs(at - active) > 1 ? "instant" : "smooth",
			});
	};
	/** The arrows go from tab to tab, as in any list of them. */
	const keyed = (event: KeyboardEvent<HTMLElement>) => {
		const to = { ArrowRight: active + 1, ArrowLeft: active - 1, Home: 0, End: tabs.length - 1 }[event.key];
		if (to === undefined) return;
		event.preventDefault();
		const at = (to + tabs.length) % tabs.length;
		pager.current!.scrollTo({ left: at * pager.current!.clientWidth, behavior: "instant" });
		(tabsRef.current?.children[at] as HTMLElement | undefined)?.focus({ preventScroll: true });
	};
	const bars = (hidden: number, away: boolean) => {
		last.current.hidden = hidden;
		if (head.current !== null) head.current.style.transform = hidden === 0 ? "" : `translateY(${-hidden}px)`;
		pager.current?.parentElement?.toggleAttribute("data-away", away);
	};
	const paged = () => {
		const element = pager.current!;
		const where = element.scrollLeft / Math.max(1, element.clientWidth);
		const near = [Math.floor(where), Math.ceil(where)];
		setSeen((before) => (near.every((each) => before.has(each)) ? before : new Set([...before, ...near])));
		const now = Math.round(where);
		if (now === active) return;
		setActive(now);
		last.current.top = element.children[now]?.scrollTop ?? 0;
		bars(0, false);
	};
	/** Going down, the bars leave the room to what is read; going up, they are back. */
	const scrolled = (event: UIEvent<HTMLElement>) => {
		const top = Math.max(0, event.currentTarget.scrollTop);
		const by = top - last.current.top;
		last.current.top = top;
		if (wide) return;
		const hidden = top < 4 ? 0 : Math.min(HEAD, Math.max(0, last.current.hidden + by));
		const was = pager.current?.parentElement?.hasAttribute("data-away") === true;
		bars(hidden, Math.abs(by) > 3 ? by > 0 && top > 60 : was);
	};
	useLayoutEffect(() => {
		const element = pager.current!;
		// The column changed its width: the tab stays.
		const sized = new ResizeObserver(() =>
			element.scrollTo({ left: active * element.clientWidth, behavior: "instant" }),
		);
		sized.observe(element);
		const chosen = tabsRef.current?.children[active] as HTMLElement | undefined;
		tabsRef.current?.scrollTo({ left: (chosen?.offsetLeft ?? 0) - 120, behavior: "smooth" });
		return () => sized.disconnect();
	}, [active]);
	const refresh = () =>
		void call((read, ctx) => read.refresh({}, ctx)).then(
			() => onAnswered(t("looking")),
			() => undefined,
		);
	return (
		<>
			<div className={styles.head} ref={head}>
				{wide ? null : (
					<button
						aria-label={t("menu")}
						className={styles.dogs}
						data-feed-menu=""
						onClick={() => over({ kind: "drawer" })}
						type="button"
					>
						<DogIcon />
					</button>
				)}
				<div className={styles.tabs} onKeyDown={keyed} ref={tabsRef} role="tablist">
					{tabs.map(({ text }, at) => (
						<button
							aria-selected={at === active}
							data-feed-tab={text}
							key={text}
							onClick={() => show(at)}
							role="tab"
							tabIndex={at === active ? 0 : -1}
							type="button"
						>
							<span>{text}</span>
						</button>
					))}
				</div>
			</div>
			<div className={styles.pager} onScroll={paged} ref={pager}>
				{tabs.map(({ tab, text }, at) => (
					<section
						aria-label={text}
						className={styles.sheetOf}
						data-feed-sheet={text}
						key={text}
						onScroll={at === active ? scrolled : undefined}
						role="tabpanel"
					>
						{!desk.ready ? (
							<Turning />
						) : !set ? (
							<Nothing text={t("welcomeText")} title={t("welcome")}>
								<button
									className={styles.button}
									data-feed-start=""
									onClick={() => go({ kind: "settings" })}
									type="button"
								>
									{t("start")}
								</button>
							</Nothing>
						) : seen.has(at) ? (
							<>
								{at === 0 ? (
									<Status desk={desk} onRefresh={refresh} onSettings={() => go({ kind: "settings" })} />
								) : null}
								<Sheet active={at === active} desk={desk} tab={tab} />
							</>
						) : null}
					</section>
				))}
			</div>
		</>
	);
}
/** What it is doing, or what it needs from the person, in one line. */
function Status({
	desk,
	onRefresh,
	onSettings,
}: {
	readonly desk: TimelineProps["desk"];
	readonly onRefresh: () => void;
	readonly onSettings: () => void;
}) {
	const { t } = useMessages(messages);
	const { working, trouble, failed, last, next } = desk;
	const again = trouble === null || trouble === "sources" || trouble === "disk";
	return (
		<div className={styles.status} data-feed-status={working ? "working" : (trouble ?? "quiet")}>
			<span>
				{working
					? t("looking")
					: trouble !== null
						? t(trouble)
						: last === 0
							? t("neverLooked")
							: t("lookedAt", last, next)}
				{working || failed.length === 0 || trouble === "sources" ? null : (
					<small data-feed-failed={failed.length} title={failed.join(", ")}>
						{t("noAnswerOf", failed)}
					</small>
				)}
			</span>
			{again || working ? (
				<button data-feed-refresh="" disabled={working} onClick={onRefresh} type="button">
					{t("lookNow")}
				</button>
			) : (
				<button onClick={onSettings} type="button">
					{t("settings")}
				</button>
			)}
		</div>
	);
}
function Sheet({
	tab,
	active,
	desk,
}: {
	readonly tab: Tab;
	readonly active: boolean;
	readonly desk: TimelineProps["desk"];
}) {
	const { t } = useMessages(messages);
	const { posts } = useFeed();
	const { ids, more, waiting, showWaiting, grow, failed } = useList(tab, active);
	const end = useRef<HTMLDivElement>(null);
	const top = useRef<HTMLDivElement>(null);
	const [far, setFar] = useState(false);
	// biome-ignore lint/correctness/useExhaustiveDependencies: looked at again after each step.
	useEffect(() => {
		const element = end.current;
		if (element === null || !more || !active) return;
		const near = new IntersectionObserver(([entry]) => entry?.isIntersecting && void grow(), {
			root: element.closest("[role=tabpanel]"),
			rootMargin: "900px",
		});
		near.observe(element);
		return () => near.disconnect();
	}, [grow, more, active, ids?.length]);
	useEffect(() => {
		const element = top.current;
		if (element === null) return;
		const seen = new IntersectionObserver(([entry]) => setFar(entry?.isIntersecting !== true), {
			root: element.closest("[role=tabpanel]"),
			rootMargin: "500px",
		});
		seen.observe(element);
		return () => seen.disconnect();
	}, []);
	const news = () =>
		void showWaiting().then(() => top.current?.closest("[role=tabpanel]")?.scrollTo({ top: 0, behavior: "smooth" }));
	return (
		<>
			<div ref={top} />
			{waiting.length === 0 ? null : (
				<>
					<button className={styles.newer} data-feed-newer={waiting.length} onClick={news} type="button">
						{t("showPosts", waiting.length)}
					</button>
					{far && active ? (
						<button className={styles.pill} onClick={news} type="button">
							<UpIcon />
							{t("showPosts", waiting.length)}
						</button>
					) : null}
				</>
			)}
			{ids === undefined ? (
				failed ? (
					<Nothing text={t("failedText")} title={t("failed")} />
				) : (
					<Turning />
				)
			) : (
				ids.map((id) => (posts.has(id) ? <PostRow id={id} key={id} /> : null))
			)}
			{ids?.length === 0 ? (
				desk.working ? (
					<Nothing text={t("firstText")} title={t("first")} />
				) : (
					<Nothing text={t(tab.tab === "you" ? "nothingYou" : "nothingHere")} title={t("nothingYet")} />
				)
			) : more ? (
				<div ref={end}>
					<Turning more />
				</div>
			) : ids === undefined ? null : (
				<p className={styles.end}>{t("theEnd")}</p>
			)}
		</>
	);
}

function useAside() {
	const { call, beat, turn, find } = useFeed();
	const [aside, setAside] = useState<{
		topics: { name: string; project: string; count: number }[];
		people: Author[];
	}>();
	// biome-ignore lint/correctness/useExhaustiveDependencies: asked again when something changed.
	useEffect(() => {
		call((read, ctx) => read.aside({}, ctx)).then(
			async (found) => {
				await find(found.people.map(({ avatar }) => avatar)).catch(() => undefined);
				setAside(found);
			},
			() => undefined,
		);
	}, [call, beat, turn, find]);
	return aside;
}
function Topics({ onGo, most = 10 }: { readonly onGo: (words: string) => void; readonly most?: number }) {
	const { t } = useMessages(messages);
	const topics = useAside()?.topics.slice(0, most) ?? [];
	if (topics.length === 0) return <p className={styles.quiet}>{t("noTopics")}</p>;
	return topics.map(({ name, project, count }) => (
		<button className={styles.topic} data-feed-topic={name} key={name} onClick={() => onGo(name)} type="button">
			<small>{project === "" ? t("inFeed") : project}</small>
			<b>{name}</b>
			<small>{t("posts", count)}</small>
		</button>
	));
}
function People() {
	const { t } = useMessages(messages);
	const { follow, follows } = useFeed();
	const people = (useAside()?.people ?? []).filter(({ handle }) => !follows.has(`bluesky:${handle}`)).slice(0, 3);
	if (people.length === 0) return null;
	return (
		<section>
			<h2>{t("toFollow")}</h2>
			{people.map((author) => (
				<div className={styles.somebody} key={author.handle}>
					<Face author={author} />
					<div>
						<Site author={author}>
							<b>{author.name}</b>
							<span className={styles.handle}>@{author.handle}</span>
						</Site>
					</div>
					<button className={styles.button} onClick={() => follow(`bluesky:${author.handle}`, true)} type="button">
						{t("follow")}
					</button>
				</div>
			))}
		</section>
	);
}
