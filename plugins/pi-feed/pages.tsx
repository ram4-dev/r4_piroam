// What opens over the timeline, which stays where it was behind: a post with its answers, a search, and the lists of
// what the person kept.
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useEffect, useRef, useState } from "react";
import type { Tab } from "./contract.ts";
import styles from "./feed.module.css";
import { BackIcon, BellIcon, DogIcon, NextIcon, SearchIcon, VerifiedIcon } from "./icons.tsx";
import { messages } from "./messages.ts";
import { Acts, Face, MoreButton, Pictures, PostRow, ReplyRow, Said, Site, WhyRow } from "./post.tsx";
import { useFeed, useList } from "./use-feed.ts";

export function Page({
	title,
	onBack,
	glass,
	head,
	children,
}: {
	readonly title: string;
	readonly onBack: () => void;
	readonly glass?: boolean;
	readonly head?: ReactNode;
	readonly children: ReactNode;
}) {
	const { t } = useMessages(messages);
	return (
		<section aria-label={title} className={styles.over} data-feed-page="">
			<header className={glass ? `${styles.top} ${styles.clear}` : styles.top}>
				<button aria-label={t("back")} className={styles.round} data-feed-back="" onClick={onBack} type="button">
					<BackIcon />
				</button>
				{head ?? <h2>{title}</h2>}
			</header>
			{children}
		</section>
	);
}

export function Detail({ id, onBack }: { readonly id: string; readonly onBack: () => void }) {
	const { t } = useMessages(messages);
	const { posts, load, follows, follow, over } = useFeed();
	const [asked, setAsked] = useState(false);
	const [words, setWords] = useState("");
	const post = posts.get(id);
	const here = post !== undefined;
	useEffect(() => {
		if (here) return;
		load([id]).then(
			() => setAsked(true),
			() => setAsked(true),
		);
	}, [here, id, load]);
	if (post === undefined)
		return (
			<Page onBack={onBack} title={t("post")}>
				{asked ? <Nothing text={t("goneText")} title={t("goneTitle")} /> : <Turning />}
			</Page>
		);
	const { author, at, replies, why, kind } = post;
	const who = `${kind}:${author.handle}`.toLowerCase();
	const mine = follows.has(who);
	const ask = (
		<form
			className={styles.answer}
			onSubmit={(event) => {
				event.preventDefault();
				over({ kind: "send", post, words });
				setWords("");
			}}
		>
			<textarea
				aria-label={t("askAgent")}
				data-feed-ask=""
				onChange={(event) => setWords(event.target.value)}
				placeholder={t("askAgent")}
				rows={1}
				value={words}
			/>
			<button className={styles.button} disabled={words.trim() === ""} type="submit">
				{t("ask")}
			</button>
		</form>
	);
	return (
		<Page
			glass
			head={
				<>
					<h2>{t("post")}</h2>
					<span className={styles.cap}>
						<button aria-label={t("send")} onClick={() => over({ kind: "send", post })} type="button">
							<DogIcon />
						</button>
						<MoreButton post={post} />
					</span>
				</>
			}
			onBack={onBack}
			title={t("post")}
		>
			<div className={styles.detail} data-feed-detail={id}>
				<div className={styles.maker}>
					<Site author={author}>
						<Face author={author} />
					</Site>
					<div>
						<Site author={author}>
							<b>
								{author.name}
								{author.verified ? <VerifiedIcon label={t("verified")} /> : null}
							</b>
							<span className={styles.handle}>@{author.handle}</span>
						</Site>
					</div>
					{mine || kind === "bluesky" ? (
						<button
							className={mine ? `${styles.button} ${styles.line}` : styles.button}
							data-feed-follow=""
							onClick={() => follow(who, !mine)}
							type="button"
						>
							{t(mine ? "following1" : "follow")}
						</button>
					) : null}
				</div>
				<Said post={post} whole />
				<Pictures post={post} />
				<div className={styles.date}>
					<a className={styles.plain} href={post.url} rel="noopener noreferrer" target="_blank">
						{t("longDate", at)}
					</a>
				</div>
				<Acts large post={post} />
			</div>
			<div className={styles.order}>
				<span>{t(replies.length === 0 ? "aboutIt" : "best")}</span>
				<a className={styles.plain} href={post.url} rel="noopener noreferrer" target="_blank">
					{t("seeOriginal")} <NextIcon />
				</a>
			</div>
			{ask}
			{why === "" ? null : <WhyRow post={post} />}
			{replies.map((reply) => (
				<ReplyRow key={reply.url} reply={reply} />
			))}
		</Page>
	);
}

/** While it comes; a page without its Pi waits for good, so after a while it says so. `more`: below what is read, where
 * it may turn unseen for long. */
export function Turning({ more = false }: { readonly more?: boolean }) {
	const { t } = useMessages(messages);
	const [long, setLong] = useState(false);
	useEffect(() => {
		const say = () => setLong(true);
		const back = () => setLong(false);
		const timer = navigator.onLine ? (more ? undefined : setTimeout(say, 8_000)) : setTimeout(say, 0);
		window.addEventListener("offline", say);
		window.addEventListener("online", back);
		return () => {
			clearTimeout(timer);
			window.removeEventListener("offline", say);
			window.removeEventListener("online", back);
		};
	}, [more]);
	return long ? (
		<output className={styles.end} data-feed-offline="">
			{t("noPi")}
		</output>
	) : (
		<div className={styles.turning}>
			<i />
		</div>
	);
}
export const Nothing = ({
	title,
	text,
	children,
}: {
	readonly title: string;
	readonly text: string;
	readonly children?: ReactNode;
}) => (
	<div className={styles.nothing}>
		<b>{title}</b>
		<span>{text}</span>
		{children}
	</div>
);
/** Some posts, more of them as the end comes near. */
export function Posts({ tab, empty, only }: { readonly tab: Tab; readonly empty: ReactNode; readonly only?: "why" }) {
	const list = useList(tab, true);
	const { posts } = useFeed();
	const end = useRef<HTMLDivElement>(null);
	const { grow, more, ids } = list;
	// biome-ignore lint/correctness/useExhaustiveDependencies: looked at again after each step.
	useEffect(() => {
		const element = end.current;
		if (element === null || !more) return;
		const near = new IntersectionObserver(([entry]) => entry?.isIntersecting && void grow(), { rootMargin: "900px" });
		near.observe(element);
		return () => near.disconnect();
	}, [grow, more, ids?.length]);
	if (ids === undefined) return <Turning />;
	const shown = only === "why" ? ids.filter((id) => (posts.get(id)?.why ?? "") !== "") : ids;
	return (
		<>
			{shown.length === 0 && !more
				? empty
				: shown.map((id) => (only === "why" ? <News id={id} key={id} /> : <PostRow id={id} key={id} />))}
			{more ? (
				<div ref={end}>
					<Turning more />
				</div>
			) : null}
		</>
	);
}
function News({ id }: { readonly id: string }) {
	const { t } = useMessages(messages);
	const { posts, open } = useFeed();
	const post = posts.get(id);
	if (post === undefined || post.hidden) return null;
	return (
		<button className={styles.news} data-feed-news={id} onClick={() => open(id)} type="button">
			<BellIcon />
			<span>
				<Face author={post.author} small />
				<span>{t("newsOf", post.author.name, post.project)}</span>
				<b>{post.why}</b>
				<small>{post.said || post.text}</small>
			</span>
		</button>
	);
}
export function SearchBox({
	words,
	onGo,
	focus,
}: {
	readonly words: string;
	readonly onGo: (words: string) => void;
	readonly focus?: boolean;
}) {
	const { t } = useMessages(messages);
	const [text, setText] = useState(words);
	const input = useRef<HTMLInputElement>(null);
	useEffect(() => setText(words), [words]);
	useEffect(() => {
		if (focus) input.current?.focus();
	}, [focus]);
	return (
		<form
			className={styles.search}
			onSubmit={(event) => {
				event.preventDefault();
				onGo(text.trim());
			}}
		>
			<SearchIcon />
			<input
				aria-label={t("search")}
				data-feed-search=""
				onChange={(event) => setText(event.target.value)}
				placeholder={t("search")}
				ref={input}
				type="search"
				value={text}
			/>
		</form>
	);
}
