// Where the owner writes to their collie, always there. It says what it is about: the piece in front, or something else
// if they say so. What they are writing stays with the piece it is about.

import { str } from "@earendil-works/pi-roam/v1";
import { ArrowUpwardIcon, plugin, slotOf, useHost, useMessages, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { type RefObject, useLayoutEffect } from "react";
import { captainsPlugin } from "./plugin.ts";
import styles from "./you.module.css";
import { SAID_MAX } from "./you-contract.ts";
import { youMessages } from "./you-messages.ts";
import { CHAT } from "./you-pieces.ts";

/** What is being written, by collie and piece, on this device. */
const Draft = plugin(captainsPlugin.name).pageSlot<string>("you-draft", {
	initial: "",
	stored: { version: 1, schema: str(), evict: "last" },
});
/** Gives back what the server refused, after what they wrote since. */
export const useDrafts = () => {
	const host = useHost();
	return (book: string, piece: string, text: string) =>
		slotOf(host, Draft, `${book}/${piece}`).set((now) => (now === "" ? text : `${now}\n${text}`));
};
/** As tall as it grows before it scrolls (px). */
const TALLEST = 120;

export function Write({
	book,
	name,
	about,
	elsewhere,
	onElsewhere,
	onSay,
	onWriting,
	field,
}: {
	/** Whose collie, and its name. */
	readonly book: string;
	readonly name: string;
	/** The piece in front, and how it is called; none where there is no piece. */
	readonly about: { readonly id: string; readonly called: string; readonly isAnswer: boolean } | undefined;
	/** They said it is about something else. */
	readonly elsewhere: boolean;
	readonly onElsewhere: (elsewhere: boolean) => void;
	/** Kept from then on, whatever happens (`you-outbox.ts`). */
	readonly onSay: (text: string, piece: string | undefined) => void;
	readonly onWriting: (writing: boolean) => void;
	readonly field: RefObject<HTMLTextAreaElement | null>;
}) {
	const { t } = useMessages(youMessages);
	const on = about === undefined || elsewhere ? undefined : about;
	const [here, setHere] = usePageSlot(Draft, `${book}/${about?.id ?? CHAT}`);
	const [general, setGeneral] = usePageSlot(Draft, `${book}/${CHAT}`);
	const text = on === undefined ? general : here;
	const set = on === undefined ? setGeneral : setHere;
	// biome-ignore lint/correctness/useExhaustiveDependencies: `text`: it grows with it.
	useLayoutEffect(() => {
		const box = field.current;
		if (box === null) return;
		box.style.blockSize = "";
		if (box.scrollHeight > box.clientHeight) box.style.blockSize = `${Math.min(TALLEST, box.scrollHeight)}px`;
	}, [text, field]);
	const move = (next: boolean) => {
		if (next === elsewhere) return field.current?.focus();
		// What is written goes along: only what it is about changes.
		if (text !== "") {
			set("");
			(next ? setGeneral : setHere)(text);
		}
		onElsewhere(next);
		field.current?.focus();
	};
	const send = () => {
		const said = text.trim();
		if (said === "") return field.current?.focus();
		onSay(said, on?.id);
		set("");
		field.current?.blur();
	};
	return (
		<div
			className={`${styles.glass} ${styles.write}`}
			data-glass-tint="field"
			data-full={text.trim() === "" ? undefined : ""}
			data-you-write=""
		>
			{about === undefined ? null : (
				// The keyboard stays up under a press.
				<fieldset aria-label={t("aboutWhat")} onPointerDown={(event) => event.preventDefault()}>
					<button aria-pressed={!elsewhere} data-you-about="piece" onClick={() => move(false)} type="button">
						{t("about", about.called)}
					</button>
					<button aria-pressed={elsewhere} data-you-about="chat" onClick={() => move(true)} type="button">
						{t("elsewhere")}
					</button>
				</fieldset>
			)}
			<textarea
				aria-label={on === undefined ? t("writeTo", name) : t("writeAbout", on.called)}
				data-you-text=""
				enterKeyHint="send"
				maxLength={SAID_MAX}
				onBlur={() => onWriting(false)}
				onChange={(event) => set(event.target.value)}
				onFocus={() => onWriting(true)}
				onKeyDown={(event) => {
					if (event.nativeEvent.isComposing) return;
					if (event.key === "Enter" && !event.shiftKey) {
						event.preventDefault();
						send();
					}
					if (event.key === "Escape") event.currentTarget.blur();
				}}
				placeholder={
					on === undefined ? t("writeTo", name) : on.isAnswer ? t("yourAnswer") : t("writeAbout", on.called)
				}
				ref={field}
				rows={1}
				value={text}
			/>
			<button
				aria-label={t("send")}
				className={styles.send}
				data-you-send=""
				onClick={send}
				onPointerDown={(event) => event.preventDefault()}
				type="button"
			>
				<ArrowUpwardIcon />
			</button>
		</div>
	);
}
