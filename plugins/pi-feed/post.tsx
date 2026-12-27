// A post as a timeline draws it, and its answers.
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { type MouseEvent, type ReactNode, type SyntheticEvent, useEffect, useRef, useState } from "react";
import type { Author, Post, Reply } from "./contract.ts";
import styles from "./feed.module.css";
import {
	DogIcon,
	LikeIcon,
	MoreIcon,
	PageIcon,
	PersonIcon,
	PlayIcon,
	ReplyIcon,
	RepostIcon,
	RobotIcon,
	SaveIcon,
	SendIcon,
	TongueIcon,
	VerifiedIcon,
} from "./icons.tsx";
import { messages } from "./messages.ts";
import { media, useFeed } from "./use-feed.ts";
import { Words } from "./words.tsx";

/** Its file made room for others: the post reads on without it. */
function usePicture() {
	const { lost } = useFeed();
	return {
		onError: ({ currentTarget }: SyntheticEvent<HTMLImageElement>) => {
			currentTarget.style.visibility = "hidden";
			lost();
		},
		onLoad: ({ currentTarget }: SyntheticEvent<HTMLImageElement>) => {
			currentTarget.style.visibility = "";
		},
	};
}
const HUES = ["#536471", "#1d6fb8", "#7856ff", "#b8246e", "#b45a00", "#00795a"];
export function Face({
	author,
	small,
}: {
	readonly author: Pick<Author, "name" | "avatar">;
	readonly small?: boolean;
}) {
	const { lost } = useFeed();
	const [broken, setBroken] = useState("");
	const src = media(author.avatar);
	const look = small ? `${styles.face} ${styles.small}` : styles.face;
	if (src !== undefined && src !== "" && src !== broken)
		return (
			<img
				alt=""
				className={look}
				decoding="async"
				loading="lazy"
				onError={() => {
					setBroken(src);
					lost();
				}}
				src={src}
			/>
		);
	const letter = [...author.name.replace(/^@/, "")][0] ?? "?";
	return (
		<span
			aria-hidden="true"
			className={look}
			style={{ background: HUES[(letter.codePointAt(0) ?? 0) % HUES.length] }}
		>
			{letter.toUpperCase()}
		</span>
	);
}
export const Site = ({ author, children }: { readonly author: Author; readonly children: ReactNode }) =>
	author.url === "" ? (
		children
	) : (
		<a className={styles.plain} href={author.url} rel="noopener noreferrer" target="_blank">
			{children}
		</a>
	);

export function Who({
	author,
	at,
	children,
}: {
	readonly author: Author;
	readonly at: number;
	readonly children?: ReactNode;
}) {
	const { t } = useMessages(messages);
	return (
		<div className={styles.who}>
			<Site author={author}>
				<b>{author.name}</b>
				{author.verified ? <VerifiedIcon label={t("verified")} /> : null}
				<span className={styles.handle}>@{author.handle}</span>
			</Site>
			{at === 0 ? null : (
				<time className={styles.time} dateTime={new Date(at).toISOString()}>
					{t("ago", at)}
				</time>
			)}
			{children}
		</div>
	);
}

/** The words in the person's language, and as they were written. */
export function Said({ post, whole }: { readonly post: Post; readonly whole?: boolean }) {
	const { t } = useMessages(messages);
	const { open } = useFeed();
	const [original, setOriginal] = useState(false);
	const inTongue = post.said !== "" && !original;
	const text = inTongue ? post.said : post.text;
	const long = whole !== true && text.length > 420;
	const line =
		post.said === "" ? null : (
			<div className={styles.tongue}>
				{whole ? <TongueIcon /> : null}
				{original ? null : <span>{t("translated")}</span>}
				<button aria-expanded={original} data-feed-original="" onClick={() => setOriginal(!original)} type="button">
					{t(original ? "showTranslation" : "showOriginal")}
				</button>
			</div>
		);
	return (
		<>
			{whole ? line : null}
			<Words
				lang={inTongue ? undefined : post.lang}
				links={post.links}
				text={long ? `${text.slice(0, 340).replace(/\s+\S*$/, "")}…` : text}
			/>
			{long ? (
				<button className={styles.blue} onClick={() => open(post.id)} type="button">
					{t("showMore")}
				</button>
			) : null}
			{whole ? null : line}
		</>
	);
}

function Video({ post }: { readonly post: Post }) {
	const { t } = useMessages(messages);
	const { over } = useFeed();
	const ref = useRef<HTMLVideoElement>(null);
	const picture = usePicture();
	const video = post.video!;
	useEffect(() => {
		const element = ref.current;
		if (element === null || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
		const seen = new IntersectionObserver(
			([entry]) => {
				if ((entry?.intersectionRatio ?? 0) > 0.55) element.play().catch(() => undefined);
				else element.pause();
			},
			{ threshold: [0, 0.55, 0.8] },
		);
		seen.observe(element);
		return () => seen.disconnect();
	}, []);
	const box = shape(video.width, video.height);
	if (video.media === "")
		return (
			<a className={styles.media} href={post.url} rel="noopener noreferrer" style={box} target="_blank">
				{video.poster === "" ? null : <img alt="" loading="lazy" {...picture} src={media(video.poster)} />}
				<span className={styles.play}>
					<PlayIcon />
				</span>
				<span className={styles.badge}>{t("watchThere")}</span>
			</a>
		);
	return (
		<button
			aria-label={t("seeVideo")}
			className={styles.media}
			data-feed-video=""
			onClick={() => over({ kind: "photo", post, index: 0 })}
			style={box}
			type="button"
		>
			<video
				loop
				muted
				playsInline
				poster={video.poster === "" ? undefined : media(video.poster)}
				preload="none"
				ref={ref}
				src={media(video.media)}
			/>
		</button>
	);
}
/** As wide as the column, and no taller than reading on allows. */
function shape(width: number, height: number) {
	const ratio = width > 0 && height > 0 ? Math.min(Math.max(width / height, 0.75), 4) : 16 / 9;
	return { aspectRatio: ratio.toFixed(3), ...(ratio < 1.1 ? { maxInlineSize: `${Math.round(510 * ratio)}px` } : {}) };
}
export function Pictures({ post }: { readonly post: Post }) {
	const { t } = useMessages(messages);
	const { over } = useFeed();
	const picture = usePicture();
	const { pictures, video, card, quote } = post;
	return (
		<>
			{pictures.length === 0 ? null : (
				<div
					className={`${styles.media} ${styles.grid}`}
					data-count={pictures.length}
					style={pictures.length === 1 ? shape(pictures[0]!.width, pictures[0]!.height) : undefined}
				>
					{pictures.map((each, index) => (
						<button
							aria-label={t("seePicture", index + 1)}
							data-feed-picture=""
							key={each.media}
							onClick={() => over({ kind: "photo", post, index })}
							type="button"
						>
							<img alt={each.alt} decoding="async" loading="lazy" {...picture} src={media(each.media)} />
						</button>
					))}
				</div>
			)}
			{video === null ? null : <Video post={post} />}
			{card === null ? null : card.picture === "" ? (
				<a className={styles.page} href={card.url} rel="noopener noreferrer" target="_blank">
					<i>
						<PageIcon />
					</i>
					<span>
						<small>{card.site}</small>
						<b>{card.title}</b>
					</span>
				</a>
			) : (
				<>
					<a
						className={`${styles.media} ${styles.card}`}
						href={card.url}
						rel="noopener noreferrer"
						target="_blank"
					>
						<img alt="" decoding="async" loading="lazy" {...picture} src={media(card.picture)} />
						<span className={styles.title}>
							<span>{card.title}</span>
						</span>
					</a>
					<a className={styles.from} href={card.url} rel="noopener noreferrer" target="_blank">
						{t("from", card.site)}
					</a>
				</>
			)}
			{quote === null ? null : (
				<a className={styles.quote} href={quote.url} rel="noopener noreferrer" target="_blank">
					<span className={styles.quoted}>
						<span className={styles.who}>
							<Face author={quote.author} small />
							<b>{quote.author.name}</b>
							{quote.author.verified ? <VerifiedIcon label={t("verified")} /> : null}
							<span className={styles.handle}>@{quote.author.handle}</span>
							{quote.at === 0 ? null : <span className={styles.time}>{t("ago", quote.at)}</span>}
						</span>
						<span className={styles.words}>{quote.said || quote.text}</span>
					</span>
					{quote.picture === "" ? null : <img alt="" loading="lazy" {...picture} src={media(quote.picture)} />}
				</a>
			)}
			{card === null && post.kind !== "bluesky" ? (
				<a className={styles.from} href={post.url} rel="noopener noreferrer" target="_blank">
					{t("from", new URL(post.url).hostname.replace(/^www\./, ""))}
				</a>
			) : null}
		</>
	);
}

/** A count that turns over when the person changes it. */
function Count({ value, on }: { readonly value: number; readonly on?: boolean }) {
	const { t } = useMessages(messages);
	const all = Math.max(0, value) + (on ? 1 : 0);
	return (
		<span className={styles.count} data-on={on ? "" : undefined}>
			<span key={String(on)}>{all === 0 ? "" : t("count", all)}</span>
		</span>
	);
}
export function Acts({ post, large }: { readonly post: Post; readonly large?: boolean }) {
	const { t } = useMessages(messages);
	const { mark, over, open, say } = useFeed();
	/** What the person just pressed: only that moves. */
	const [moved, setMoved] = useState("");
	const menu = (what: "why" | "repost") => (event: MouseEvent<HTMLButtonElement>) =>
		over({ kind: "menu", post, what, at: event.currentTarget.getBoundingClientRect() });
	const act = (name: string) => ({
		"data-feed-act": name,
		"data-moved": moved === name ? "" : undefined,
		type: "button" as const,
	});
	const save = (
		<button
			{...act("save")}
			aria-label={t("save")}
			aria-pressed={post.saved}
			onClick={() => {
				setMoved("save");
				mark(post, "save", !post.saved);
				say(t(post.saved ? "unsaved" : "saved"));
			}}
			title={t("save")}
		>
			<SaveIcon />
		</button>
	);
	const send = (
		<button {...act("send")} aria-label={t("send")} onClick={() => over({ kind: "send", post })} title={t("send")}>
			<SendIcon />
		</button>
	);
	return (
		<div className={styles.acts} data-large={large ? "" : undefined}>
			<button {...act("reply")} aria-label={t("replies")} onClick={() => open(post.id)} title={t("replies")}>
				<ReplyIcon />
				<Count value={post.counts.replies} />
			</button>
			<button {...act("repost")} aria-label={t("share")} onClick={menu("repost")} title={t("share")}>
				<RepostIcon />
				<Count value={post.counts.reposts} />
			</button>
			<button
				{...act("like")}
				aria-label={t("like")}
				aria-pressed={post.liked}
				onClick={() => {
					setMoved("like");
					mark(post, "like", !post.liked);
				}}
				title={t("like")}
			>
				<LikeIcon />
				<Count on={post.liked} value={post.counts.likes} />
			</button>
			{large ? (
				<>
					{save}
					{send}
				</>
			) : (
				<>
					<button {...act("why")} aria-label={t("why")} onClick={menu("why")} title={t("why")}>
						<DogIcon />
					</button>
					<span className={styles.last}>
						{save}
						{send}
					</span>
				</>
			)}
		</div>
	);
}
export function MoreButton({ post }: { readonly post: Post }) {
	const { t } = useMessages(messages);
	const { over } = useFeed();
	return (
		<button
			aria-label={t("more")}
			className={styles.more}
			data-feed-more=""
			onClick={(event) =>
				over({ kind: "menu", post, what: "more", at: event.currentTarget.getBoundingClientRect() })
			}
			title={t("more")}
			type="button"
		>
			<MoreIcon />
		</button>
	);
}

/** Pressed anywhere that does nothing else, it opens. */
export const opens = (fn: () => void) => (event: MouseEvent<HTMLElement>) => {
	if (event.target instanceof Element && event.target.closest("a, button, input, textarea, video") !== null) return;
	if ((getSelection()?.toString() ?? "") !== "") return;
	fn();
};
export function PostRow({ id }: { readonly id: string }) {
	const { t } = useMessages(messages);
	const { posts, open, mark } = useFeed();
	const post = posts.get(id);
	if (post === undefined) return null;
	if (post.hidden)
		return (
			<div className={styles.gone} data-feed-gone={id}>
				<div>
					<span>{t("lessLikeThis")}</span>
					<button onClick={() => mark(post, "hide", false)} type="button">
						{t("undo")}
					</button>
				</div>
			</div>
		);
	const why = post.by !== "" ? t("reposted", post.by) : post.project !== "" ? t("forProject", post.project) : "";
	return (
		<div data-feed-row={id}>
			{why === "" ? null : (
				<div className={styles.context}>
					{post.by !== "" ? <RepostIcon /> : <PersonIcon />}
					<span>{why}</span>
				</div>
			)}
			{/* biome-ignore lint/a11y/useKeyWithClickEvents: its time and its replies button open it too. */}
			<article className={styles.post} data-feed-post={id} onClick={opens(() => open(id))}>
				<div className={styles.side}>
					<Site author={post.author}>
						<Face author={post.author} />
					</Site>
				</div>
				<div className={styles.main}>
					<Who at={post.at} author={post.author}>
						<MoreButton post={post} />
					</Who>
					<Said post={post} />
					<Pictures post={post} />
					<Acts post={post} />
				</div>
			</article>
		</div>
	);
}
export function ReplyRow({ reply }: { readonly reply: Reply }) {
	const { t } = useMessages(messages);
	const [original, setOriginal] = useState(false);
	const { said, text } = reply;
	return (
		<article className={styles.post}>
			<div className={styles.side}>
				<Site author={reply.author}>
					<Face author={reply.author} />
				</Site>
			</div>
			<div className={styles.main}>
				<Who at={reply.at} author={reply.author} />
				<Words text={said === "" || original ? text : said} />
				<div className={styles.tongue}>
					{said === "" ? null : (
						<button onClick={() => setOriginal(!original)} type="button">
							{t(original ? "showTranslation" : "showOriginal")}
						</button>
					)}
					<a className={styles.plain} href={reply.url} rel="noopener noreferrer" target="_blank">
						{reply.likes > 0 ? t("likes", reply.likes) : t("seeOriginal")}
					</a>
				</div>
			</div>
		</article>
	);
}
/** Why it is here, said by the plugin itself and marked as such. */
export function WhyRow({ post }: { readonly post: Post }) {
	const { t } = useMessages(messages);
	return (
		<article className={styles.post} data-feed-why="">
			<div className={styles.side}>
				<span className={`${styles.face} ${styles.dog}`}>
					<DogIcon />
				</span>
			</div>
			<div className={styles.main}>
				<div className={styles.who}>
					<b>{t("feed")}</b>
				</div>
				<div className={styles.robot}>
					<RobotIcon />
					{t("byModel")}
				</div>
				<div className={styles.words}>{post.why}</div>
			</div>
		</article>
	);
}
