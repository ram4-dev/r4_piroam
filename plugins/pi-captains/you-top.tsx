// What stands over the pieces besides the words: the top of the window, and the two buttons that turn them.

import {
	ChatBubbleIcon,
	ChevronLeftIcon,
	ChevronRightIcon,
	SearchIcon,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import type { CSSProperties, ReactNode } from "react";
import { useRowRoom } from "./row-room.ts";
import styles from "./you.module.css";
import type { Tab } from "./you-book.tsx";
import { youMessages } from "./you-messages.ts";

/** Its face, the two chats and its two buttons, in pixels. */
const HEADER_PX = 300;

/** The top of the window: the collie, the two chats, what was said and the search. */
export function Top({
	face,
	name,
	unread,
	flockUnread,
	onHome,
	onFlock,
	onBook,
}: {
	readonly face: ReactNode;
	readonly name: string;
	readonly unread: boolean;
	/** The collie said something in the chat with its flock that isn't here, and they didn't read it. */
	readonly flockUnread: boolean;
	readonly onHome: () => void;
	readonly onFlock: () => void;
	readonly onBook: (tab: Tab) => void;
}) {
	const { t } = useMessages(youMessages);
	const [bar, room] = useRowRoom(HEADER_PX, true);
	const round = { className: `${styles.glass} ${styles.round}`, "data-glass-tint": "field" } as const;
	return (
		<header
			className={styles.top}
			data-you-top=""
			data-under={room.under ? "" : undefined}
			ref={bar}
			style={{ "--room-start": `${room.start}px`, "--room-end": `${room.end}px` } as CSSProperties}
		>
			<button aria-label={`${name}. ${t("going")}`} {...round} data-you-home="" onClick={onHome} type="button">
				{face}
			</button>
			<div className={`${styles.glass} ${styles.both}`} data-glass-tint="field" role="tablist">
				<button aria-selected="true" role="tab" type="button">
					{t("you")}
				</button>
				<button
					aria-label={flockUnread ? `${t("flock")}. ${t("flockUnread")}` : undefined}
					aria-selected="false"
					data-you-flock=""
					onClick={onFlock}
					role="tab"
					type="button"
				>
					{t("flock")}
					{flockUnread ? <i aria-hidden="true" data-you-flock-unread="" /> : null}
				</button>
			</div>
			<span className={styles.gap} />
			<button aria-label={t("talked")} {...round} data-you-talk="" onClick={() => onBook("talk")} type="button">
				<ChatBubbleIcon />
				{unread ? <i data-you-unread="" /> : null}
			</button>
			<button aria-label={t("find")} {...round} data-you-find="" onClick={() => onBook("pieces")} type="button">
				<SearchIcon />
			</button>
		</header>
	);
}

export function Turn({
	at,
	name,
	disabled,
	onPress,
}: {
	readonly at: "start" | "end";
	readonly name: string;
	readonly disabled: boolean;
	readonly onPress: () => void;
}) {
	return (
		<button
			aria-label={name}
			className={`${styles.glass} ${styles.round} ${styles.turn}`}
			data-glass-tint="field"
			data-at={at}
			data-you-turn={at}
			disabled={disabled}
			onClick={onPress}
			type="button"
		>
			{at === "start" ? <ChevronLeftIcon /> : <ChevronRightIcon />}
		</button>
	);
}
