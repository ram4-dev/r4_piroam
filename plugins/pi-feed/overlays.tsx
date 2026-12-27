// What opens over the section: a post's menu, sending it to an agent, its pictures, and the drawer of a phone. Each is
// the browser's own modal window, so Escape, the focus and what is behind are its work.
import { uuidv7, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useAction, useLinks, useMessages, useSelection } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Places, type Post } from "./contract.ts";
import styles from "./feed.module.css";
import {
	BackIcon,
	CloseIcon,
	DogIcon,
	FollowIcon,
	GearIcon,
	LikeIcon,
	LinkIcon,
	NoIcon,
	PersonIcon,
	SaveIcon,
	SendIcon,
	TalkIcon,
} from "./icons.tsx";
import { messages } from "./messages.ts";
import { Acts } from "./post.tsx";
import type { FeedRoute } from "./route.ts";
import { media, type Overlay, useFeed } from "./use-feed.ts";

function Modal({
	look,
	at,
	label,
	children,
}: {
	readonly look: string;
	readonly at?: DOMRect;
	readonly label: string;
	readonly children: ReactNode;
}) {
	const { over } = useFeed();
	const ref = useRef<HTMLDialogElement>(null);
	useLayoutEffect(() => {
		const dialog = ref.current!;
		dialog.showModal();
		if (at !== undefined) {
			const { offsetWidth: width, offsetHeight: height } = dialog;
			dialog.style.left = `${Math.max(8, Math.min(at.right - width, innerWidth - width - 8))}px`;
			dialog.style.top = `${Math.max(8, Math.min(at.top, innerHeight - height - 8))}px`;
		}
		return () => dialog.close();
	}, [at]);
	return (
		// biome-ignore lint/a11y/useKeyWithClickEvents: Escape closes it.
		<dialog
			aria-label={label}
			className={`${styles.modal} ${look}`}
			data-feed-modal=""
			onCancel={(event) => {
				event.preventDefault();
				over(undefined);
			}}
			onClick={(event) => {
				if (event.target === ref.current) over(undefined);
			}}
			ref={ref}
		>
			{children}
		</dialog>
	);
}

type Item = {
	readonly key: string;
	readonly icon: ReactNode;
	readonly text: string;
	readonly small?: string;
	readonly go: () => void;
};
function Menu({ overlay }: { readonly overlay: Extract<Overlay, { kind: "menu" }> }) {
	const { t } = useMessages(messages);
	const { over, mark, follows, follow, open, wide } = useFeed();
	const { post, what, at } = overlay;
	const who = `${post.kind}:${post.author.handle}`.toLowerCase();
	const mine = follows.has(who);
	const out = (url: string) => window.open(url, "_blank", "noopener,noreferrer");
	const original: Item = { key: "original", icon: <LinkIcon />, text: t("seeOriginal"), go: () => out(post.url) };
	const send: Item = { key: "send", icon: <SendIcon />, text: t("send"), go: () => over({ kind: "send", post }) };
	const items: Item[] =
		what === "why"
			? [
					{
						...{ key: "why", icon: <PersonIcon />, go: () => open(post.id) },
						text: post.project === "" ? t("noProject") : t("forProject", post.project),
						small: post.why || t("noWhy"),
					},
					{ ...send, icon: <DogIcon />, text: t("askAgent") },
				]
			: what === "repost"
				? [
						{ ...send, small: t("sendWithWords") },
						{
							...{ key: "bluesky", icon: <LinkIcon />, text: t("shareBluesky") },
							go: () => out(`https://bsky.app/intent/compose?${new URLSearchParams({ text: post.url })}`),
						},
						{
							key: "copy",
							icon: <LinkIcon />,
							text: t("copyLink"),
							go: () => void navigator.clipboard?.writeText(post.url),
						},
					]
				: [
						{ key: "hide", icon: <NoIcon />, text: t("notInterested"), go: () => mark(post, "hide", true) },
						...(mine || post.kind === "bluesky"
							? [
									{
										...{ key: "follow", icon: <FollowIcon />, go: () => follow(who, !mine) },
										text: t(mine ? "unfollowWho" : "followWho", post.author.handle),
									},
								]
							: []),
						send,
						original,
					];
	return (
		<Modal at={wide ? at : undefined} label={t("more")} look={wide ? styles.popup! : styles.sheet!}>
			{items.map(({ key, icon, text, small, go }) => (
				<button
					className={styles.item}
					data-feed-item={key}
					key={key}
					onClick={() => {
						over(undefined);
						go();
					}}
					type="button"
				>
					{icon}
					<span>
						{text}
						{small === undefined ? null : <small>{small}</small>}
					</span>
				</button>
			))}
		</Modal>
	);
}

const HUES = ["#1d6fb8", "#7856ff", "#b8246e", "#b45a00", "#00795a", "#536471"];
function Send({
	post,
	words: first = "",
	workspace,
}: {
	readonly post: Post | undefined;
	readonly words?: string;
	readonly workspace: WorkspaceId;
}) {
	const { t } = useMessages(messages);
	const { call, over, say } = useFeed();
	const links = useLinks();
	const action = useAction();
	const list = useSelection(Places, { workspace });
	const [words, setWords] = useState(first);
	const [picked, setPicked] = useState<WorkspaceId>();
	const [request] = useState(() => uuidv7());
	const [sent, setSent] = useState<WorkspaceId>();
	const rows =
		list.kind === "ready" ? list.rows.map(({ row, name }) => ({ place: row as string as WorkspaceId, name })) : [];
	const near =
		post === undefined ? undefined : rows.find(({ name }) => name.toLowerCase() === post.project.toLowerCase());
	const all = [
		...(near === undefined ? [] : [near]),
		{ place: workspace, name: t("here") },
		...rows.filter((row) => row !== near && row.place !== workspace),
	];
	const place = picked ?? all[0]!.place;
	const go = () =>
		action.run(async () => {
			const { session } = await call((read, ctx) =>
				read.send({ id: post?.id ?? "", words: words.trim() || t("sendAsks"), place, request }, ctx),
			);
			setSent(session);
			say(t("sent"));
		});
	return (
		<Modal label={t("send")} look={styles.sheet!}>
			<h2>{t("send")}</h2>
			<p className={styles.quiet}>{t(post === undefined ? "sendWhatWords" : "sendWhat")}</p>
			{sent === undefined ? (
				<>
					<div className={styles.places}>
						{all.map(({ place: each, name }, at) => (
							<button
								aria-pressed={each === place}
								data-feed-place={name}
								key={each}
								onClick={() => setPicked(each)}
								type="button"
							>
								<i style={{ background: HUES[at % HUES.length] }}>{[...name][0]?.toUpperCase()}</i>
								{name}
							</button>
						))}
					</div>
					<form
						className={styles.write}
						onSubmit={(event) => {
							event.preventDefault();
							void go();
						}}
					>
						<textarea
							aria-label={t("sendWords")}
							data-feed-words=""
							maxLength={4_000}
							onChange={(event) => setWords(event.target.value)}
							placeholder={t(post === undefined ? "sendWords" : "sendAsks")}
							rows={2}
							value={words}
						/>
						<button
							className={styles.button}
							data-feed-send=""
							disabled={action.pending || (post === undefined && words.trim() === "")}
							type="submit"
						>
							{t(action.pending ? "sending" : "sendGo")}
						</button>
					</form>
					{action.error === undefined ? null : (
						<p className={styles.wrong} role="alert">
							{action.error}
						</p>
					)}
				</>
			) : (
				<div className={styles.write}>
					<a
						className={styles.button}
						data-feed-session=""
						href={links.href({ kind: "workspace", workspace: sent })}
					>
						{t("openSession")}
					</a>
					<button className={`${styles.button} ${styles.line}`} onClick={() => over(undefined)} type="button">
						{t("stay")}
					</button>
				</div>
			)}
		</Modal>
	);
}

function Photo({ post, index }: { readonly post: Post; readonly index: number }) {
	const { t } = useMessages(messages);
	const { over, posts } = useFeed();
	const [at, setAt] = useState(index);
	const [pull, setPull] = useState(0);
	const from = useRef<{ x: number; y: number }>(undefined);
	const { pictures, video } = posts.get(post.id) ?? post;
	const film = pictures.length === 0 && video !== null && video.media !== "";
	const shown = pictures[at];
	const move = (by: number) => setAt((before) => Math.min(Math.max(before + by, 0), pictures.length - 1));
	useEffect(() => {
		const press = (event: KeyboardEvent) => {
			if (event.key === "ArrowRight" || event.key === "ArrowLeft") move(event.key === "ArrowRight" ? 1 : -1);
		};
		window.addEventListener("keydown", press);
		return () => window.removeEventListener("keydown", press);
	});
	return (
		<Modal label={t(film ? "seeVideo" : "seePicture", at + 1)} look={styles.photo!}>
			<button
				aria-label={t("close")}
				className={styles.close}
				data-feed-close=""
				onClick={() => over(undefined)}
				type="button"
			>
				<CloseIcon />
			</button>
			<div
				className={styles.whole}
				onPointerDown={(event) => {
					if (!film && event.pointerType !== "mouse") from.current = { x: event.clientX, y: event.clientY };
				}}
				onPointerMove={(event) => {
					if (from.current !== undefined) setPull(event.clientY - from.current.y);
				}}
				onPointerUp={(event) => {
					const start = from.current;
					from.current = undefined;
					setPull(0);
					if (start === undefined) return;
					const [x, y] = [event.clientX - start.x, event.clientY - start.y];
					if (Math.abs(y) > 90 && Math.abs(y) > Math.abs(x)) over(undefined);
					else if (Math.abs(x) > 50) move(x < 0 ? 1 : -1);
				}}
				style={pull === 0 ? undefined : { transform: `translateY(${pull}px)` }}
			>
				{film ? (
					// biome-ignore lint/a11y/useMediaCaption: its source gives none.
					<video
						autoPlay
						controls
						loop
						playsInline
						poster={video.poster === "" ? undefined : media(video.poster)}
						src={media(video.media)}
					/>
				) : shown === undefined ? null : (
					<img alt={shown.alt} draggable={false} src={media(shown.media)} />
				)}
			</div>
			{at > 0 ? (
				<button aria-label={t("before")} className={styles.turn} onClick={() => move(-1)} type="button">
					<BackIcon />
				</button>
			) : null}
			{at < pictures.length - 1 ? (
				<button
					aria-label={t("after")}
					className={`${styles.turn} ${styles.after}`}
					onClick={() => move(1)}
					type="button"
				>
					<BackIcon />
				</button>
			) : null}
			<div className={styles.under}>
				<Acts post={posts.get(post.id) ?? post} />
			</div>
		</Modal>
	);
}

function Drawer({ go }: { readonly go: (route: FeedRoute) => void }) {
	const { t } = useMessages(messages);
	const { over } = useFeed();
	const items = [
		{ kind: "liked", icon: <LikeIcon />, text: t("liked") },
		{ kind: "saved", icon: <SaveIcon />, text: t("savedPosts") },
		{ kind: "sent", icon: <TalkIcon />, text: t("sentPosts") },
		{ kind: "settings", icon: <GearIcon />, text: t("settings") },
	] as const;
	return (
		<Modal label={t("menu")} look={styles.drawer!}>
			{items.map(({ kind, icon, text }) => (
				<button
					className={styles.item}
					data-feed-item={kind}
					key={kind}
					onClick={() => {
						over(undefined);
						go({ kind });
					}}
					type="button"
				>
					{icon}
					<span>{text}</span>
				</button>
			))}
		</Modal>
	);
}

export function Over({
	overlay,
	workspace,
	go,
}: {
	readonly overlay: Overlay;
	readonly workspace: WorkspaceId;
	readonly go: (route: FeedRoute) => void;
}) {
	if (overlay.kind === "menu") return <Menu overlay={overlay} />;
	if (overlay.kind === "send") return <Send post={overlay.post} words={overlay.words} workspace={workspace} />;
	return overlay.kind === "photo" ? <Photo index={overlay.index} post={overlay.post} /> : <Drawer go={go} />;
}
