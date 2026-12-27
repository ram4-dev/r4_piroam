// Talking with an agent about what one is looking at, without leaving it: a box that floats at its foot, and what is said
// in a panel over it. Pi's own transcript and composers. What is written here goes to an agent and to nobody else: the
// box that answers a person is another one, its service's own, and looks nothing like this.

import { Button, IconButton, Input, Switch } from "@earendil-works/elanor-react";
import { type Context, PI_WORKSPACE, type SessionId, uuidv7, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { AgentConversation, type SendPart } from "@earendil-works/pi-roam/v1/sessions";
import {
	CloseIcon,
	ErrorLine,
	ExpandMoreIcon,
	SmartToyIcon,
	useErrorText,
	useHeld,
	useLinks,
	useMessages,
	useMessageText,
	useNarrowViewport,
	useSelection,
} from "@earendil-works/pi-roam/v1/web";
import { MainConversationOf, type MainConversationTold, NOT_TOLD } from "@earendil-works/pi-roam/v1/web/sessions";
import {
	Composer,
	type ComposerHandle,
	type EntryRendererProps,
	SessionComposer,
	type SessionComposerHandle,
	Transcript,
	TranscriptDock,
} from "@earendil-works/pi-roam/v1/web/transcript";
import { createContext, type KeyboardEvent, useContext, useEffect, useId, useMemo, useRef, useState } from "react";
import type { AskerProps } from "./asker.web.ts";
import styles from "./chat.module.css";
import { Askable } from "./contract.ts";
import { EnginePlace } from "./engine.ts";
import type { Errand, ErrandData, Whom } from "./errand-contract.ts";
import type { Row } from "./merge.ts";
import { messages } from "./messages.ts";
import { inboxPlugin } from "./plugin.ts";
import { isPrivate } from "./private.ts";
import type { Given, Idea, Source } from "./source.web.ts";
import { type ErrandsHere, useErrands } from "./use-errands.ts";

const NEW: Whom = { to: "new", id: "", name: "" };
const MOST_IDEAS = 3;
const NO_READ = [] as const;
const NO_SLOTS = [] as const;
const IDEAS: Readonly<Record<"tells" | "failed", readonly Idea[]>> = {
	tells: [
		{ id: "sum", says: messages.message("idea_sum") },
		{ id: "see", says: messages.message("idea_see") },
	],
	failed: [
		{ id: "why", says: messages.message("idea_why") },
		{ id: "see", says: messages.message("idea_see") },
	],
};
const TELLS_FAILURES = new Set(["automations", "sessions"]);
/** Three at most: what this one is about first. */
export const ideasOf = ({ id, ideas }: Source, row: Row): readonly Idea[] => {
	const all = [...(row.ideas ?? []), ...(ideas ?? IDEAS[TELLS_FAILURES.has(id) ? "failed" : "tells"])];
	return all.filter((each, at) => all.findIndex((other) => other.id === each.id) === at).slice(0, MOST_IDEAS);
};
/** Of one that says nothing more of itself: what the person sees in its row. */
export const rowGiven = ({ who, subject = "", start, reason = "", href }: Row): Given => ({
	text: [...new Set([who, subject, start, reason])].filter((each) => each !== "").join("\n"),
	...(href === undefined ? {} : { link: new URL(href, location.origin).href }),
});

/** The places where a plugin asks a model. */
const OWN: ReadonlySet<string> = new Set([EnginePlace.name, "ram4.feed.engine"]);
function useWhom(): readonly Whom[] {
	const list = useSelection(Askable, { workspace: PI_WORKSPACE, screen: inboxPlugin.id("askable") });
	return useMemo(() => {
		if (list.kind !== "ready") return [];
		const places = new Map(list.rows.map((row) => [row.row as string, row]));
		return list.rows.flatMap((row): Whom[] => {
			if (OWN.has(row.kind)) return [];
			const place = places.get(row.parent);
			if (row.kind === "ram4.captains.captain") return [{ to: "collie", id: row.row, name: row.name }];
			// The Inbox's own and the Feed's are nobody's; a collie's goes by its place.
			if (place !== undefined && (OWN.has(place.kind) || place.name === row.name)) return [];
			return [{ to: "session", id: row.row, name: row.name }];
		});
	}, [list]);
}
const textOf = (parts: readonly SendPart[]): string =>
	parts
		.map((part) => (typeof part === "string" ? part : `@${part.label}`))
		.join("")
		.trim();

/** Where the Inbox shows something it already has the box for it: what a service would put in one of its own is handed up. */
const Hand = createContext<((props: AskerProps) => void) | undefined>(undefined);
export const Handed = Hand.Provider;
export function AskerChat(props: AskerProps) {
	const hand = useContext(Hand);
	const latest = useRef(props);
	latest.current = props;
	const { call = 0 } = props;
	useEffect(() => {
		if (call > 0) hand?.({ ...latest.current, call: call + HANDED });
	}, [hand, call]);
	return hand === undefined ? <AgentChat {...props} /> : null;
}
/** Over any count of the Inbox's own, so that it is heard as another. */
const HANDED = 1_000_000;

export function AgentChat(props: AskerProps) {
	const { about, onDraft, call = 0, fresh = false } = props;
	const { t } = useMessages(messages);
	const why = useErrorText();
	const errands = useErrands();
	const errand = errands.of(about.source, about.id);
	const [open, setOpen] = useState(false);
	/** The person wants to begin another one, with somebody else. */
	const [again, setAgain] = useState(false);
	const [error, setError] = useState<string>();
	const root = useRef<HTMLElement>(null);
	/** The last call for a new one that was heard. */
	const begun = useRef(0);
	const talking = errand !== undefined && errand.state !== "starting" && !again;
	// Asked for from its row, or by its key: ready to write in.
	useEffect(() => {
		if (call === 0 || begun.current === call) return;
		if (fresh) {
			begun.current = call;
			setAgain(true);
		} else if (talking) setOpen(true);
		const at = setTimeout(() => root.current?.querySelector<HTMLElement>("[contenteditable]")?.focus(), 60);
		return () => clearTimeout(at);
	}, [call, talking, fresh]);
	// Seen as it is said, if one is looking.
	const { see, take } = errands;
	const [id, ended, seen] = [errand?.id ?? "", errand?.ended ?? 0, errand?.seen ?? true];
	useEffect(() => {
		if (open && talking && ended > 0 && !seen) void see(id, true).catch(() => undefined);
	}, [open, talking, id, ended, seen, see]);
	const written = errand?.written ?? "";
	const put = useRef(onDraft);
	put.current = onDraft;
	const [drafted, setDrafted] = useState(false);
	useEffect(() => {
		if (written === "" || put.current === undefined) return;
		take(id)
			.then(async (text) => {
				if (text === "") return;
				await put.current?.(text);
				setDrafted(true);
				// What there is to look at now is in the other box.
				setOpen(false);
			})
			.catch((failed) => setError(why(failed)));
	}, [written, id, take, why]);
	const keys = (event: KeyboardEvent) => {
		if (event.key !== "Escape" || !open) return;
		// A list that is open over it is closed first; before Pi's composer, which would stop the agent.
		if (document.querySelector("[role=listbox], [role=menu]") !== null) return;
		event.preventDefault();
		event.stopPropagation();
		setOpen(false);
		root.current?.querySelector<HTMLElement>("[data-inbox-chat-open]")?.focus();
	};
	return (
		<section
			aria-label={t("chat")}
			className={styles.chat}
			data-inbox-chat={talking ? (open ? "open" : "small") : "new"}
			onKeyDownCapture={keys}
			ref={root}
		>
			{drafted && !open ? (
				<output className={styles.told} data-inbox-chat-drafted="">
					{t("chatDrafted")}
					<IconButton
						aria-label={t("close")}
						density="compact"
						hierarchy="tertiary"
						onClick={() => setDrafted(false)}
					>
						<CloseIcon />
					</IconButton>
				</output>
			) : null}
			<ErrorLine text={error} />
			{talking ? (
				<Talk
					errand={errand}
					errands={errands}
					key={errand.id}
					onAgain={() => {
						setOpen(false);
						setAgain(true);
					}}
					onOpen={setOpen}
					open={open}
				/>
			) : (
				<Start
					{...props}
					errands={errands}
					key={errand?.id ?? "first"}
					onBack={again ? () => setAgain(false) : undefined}
					onTalk={() => {
						setAgain(false);
						setDrafted(false);
						setOpen(true);
					}}
				/>
			)}
		</section>
	);
}

/** Before there is anybody: what it gets, who it is, and the box. Nothing is made until it is sent. */
function Start({
	about,
	ideas,
	give,
	whole: more = false,
	reads = false,
	call = 0,
	errands,
	onBack,
	onTalk,
}: AskerProps & {
	readonly errands: ErrandsHere;
	readonly onBack: (() => void) | undefined;
	readonly onTalk: () => void;
}) {
	const { t } = useMessages(messages);
	const say = useMessageText();
	const why = useErrorText();
	/** On a phone it is a line until one writes in it. */
	const narrow = useNarrowViewport();
	const [writing, setWriting] = useState(call > 0);
	const small = narrow && !writing;
	const field = useRef<HTMLDivElement>(null);
	const names = useId();
	const whom = useWhom();
	/** Always a new one unless it is chosen for this very one: one that is there has all its tools, and what it reads is of others. */
	const [who, setPicked] = useState<Whom>(NEW);
	const [shows, setShows] = useState<"" | "who" | "what">("");
	const [sought, setSought] = useState("");
	const [whole, setWhole] = useState(true);
	const [reading, setReading] = useState(true);
	const [given, setGiven] = useState<Given | "late">();
	const [sending, setSending] = useState(false);
	const [error, setError] = useState<string>();
	useEffect(() => {
		if (call > 0) setWriting(true);
	}, [call]);
	/** The same until it is sent: pressed twice, it is one. */
	const [once] = useState(() => uuidv7());
	const latest = useRef(give);
	latest.current = give;
	const all = more && whole;
	useEffect(() => {
		let old = false;
		setGiven(undefined);
		latest.current(all).then(
			(now) => old || setGiven(now),
			() => old || setGiven("late"),
		);
		return () => {
			old = true;
		};
	}, [all]);
	const what = given === "late" ? { text: [about.who, about.subject].filter(Boolean).join("\n") } : given;
	const again = reads && reading;
	const nameOf = (one: Whom) =>
		one.to === "new" ? t("askNew") : one.to === "collie" ? t("collie", one.name) : one.name;
	const words = sought.trim().toLowerCase();
	const found = [NEW, ...whom].filter((one) => nameOf(one).toLowerCase().includes(words)).slice(0, 30);
	const busy = useRef(false);
	const send = async (wants: string) => {
		if (wants === "" || busy.current) return;
		busy.current = true;
		setSending(true);
		setError(undefined);
		try {
			if (errands.give === undefined) throw new Error(t("askGone"));
			// Sent before it was read: what it is about goes whole, or it doesn't go.
			const now =
				what ?? (await latest.current(all).catch(() => ({ text: `${about.who}\n${about.subject}` }) as Given));
			const { text, link, files = [] } = now;
			const { source, id, who: from, subject } = about;
			await errands.give({
				...{ id: once, source, conversation: id, whom: who, who: from, subject, wants, reads: again },
				given: { text, files: [...files], ...(link === undefined ? {} : { link }) },
			});
			onTalk();
		} finally {
			busy.current = false;
			setSending(false);
		}
	};
	const idea = (one: Idea) => void send(say(one.says)).catch((failed) => setError(why(failed)));
	const [count, files] = [what?.count ?? 1, what?.files?.length ?? 0];
	const secret = what !== undefined && isPrivate(what.text);
	return (
		<div className={styles.start}>
			<div className={styles.ideas}>
				<span className={styles.to} data-inbox-chat-to="">
					<SmartToyIcon />
					{t("chatTo")}
				</span>
				{ideas.map((one) => (
					<button
						className={styles.idea}
						data-inbox-idea={one.id}
						disabled={sending}
						key={one.id}
						onClick={() => idea(one)}
						type="button"
					>
						{say(one.says)}
					</button>
				))}
				{onBack === undefined ? null : (
					<button className={styles.plain} data-inbox-chat-back="" onClick={onBack} type="button">
						{t("chatBack")}
					</button>
				)}
			</div>
			{small ? (
				<button
					className={styles.write}
					data-inbox-chat-write=""
					onClick={() => {
						// Now, and not after: a phone raises its keyboard only for what is done in the press itself.
						if (field.current !== null) field.current.hidden = false;
						field.current?.querySelector<HTMLElement>("[contenteditable]")?.focus();
						setWriting(true);
					}}
					type="button"
				>
					{t(reads ? "chatAskThis" : "chatAsk")}
				</button>
			) : null}
			<div className={styles.field} hidden={small} ref={field}>
				<Composer
					draft={`${inboxPlugin.name}/${about.source}/${about.id}`}
					placeholder={t(reads ? "chatAskThis" : "chatAsk")}
					send={(parts: readonly SendPart[], _how: unknown, _context: Context) => send(textOf(parts))}
					slots={NO_SLOTS}
					where={{ workspace: PI_WORKSPACE }}
				/>
			</div>
			<ErrorLine text={error} />
			{secret && !small ? (
				<output className={styles.warns} data-inbox-secret="">
					{t("askSecret")}
				</output>
			) : null}
			{who.to === "new" ? null : (
				<p className={styles.quiet} data-inbox-chat-able="">
					{t("chatAble", nameOf(who))}
				</p>
			)}
			<div className={styles.line} hidden={small}>
				<button
					aria-controls={names}
					aria-expanded={shows === "who"}
					className={styles.plain}
					data-inbox-who={who.id === "" ? "new" : who.name}
					onClick={() => setShows(shows === "who" ? "" : "who")}
					type="button"
				>
					{nameOf(who)}
					<ExpandMoreIcon />
				</button>
				<button
					aria-controls={names}
					aria-expanded={shows === "what"}
					className={styles.plain}
					data-inbox-gives=""
					onClick={() => setShows(shows === "what" ? "" : "what")}
					type="button"
				>
					{given === undefined
						? "…"
						: t(again ? "chatReads" : "chatGets", all ? count : Math.min(count, 1), files)}
					<ExpandMoreIcon />
				</button>
			</div>
			<div className={styles.more} hidden={shows === ""} id={names}>
				{shows === "who" ? (
					<>
						<Input
							aria-label={t("askFind")}
							data-inbox-who-find=""
							onValueChange={setSought}
							placeholder={t("askFind")}
							value={sought}
						/>
						<ul className={styles.found}>
							{found.map((one) => (
								<li key={one.id}>
									<button
										aria-pressed={one.id === who.id}
										className={styles.one}
										data-inbox-who-one={one.id === "" ? "new" : one.name}
										onClick={() => {
											setPicked(one);
											setShows("");
										}}
										type="button"
									>
										{nameOf(one)}
									</button>
								</li>
							))}
							{found.length === 0 ? <li className={styles.quiet}>{t("askNone")}</li> : null}
						</ul>
					</>
				) : null}
				{shows === "what" ? (
					<>
						{more ? (
							// biome-ignore lint/a11y/noLabelWithoutControl: the switch is in it.
							<label className={styles.switch}>
								{t("askWhole")}
								<Switch.Root checked={whole} data-inbox-whole="" onCheckedChange={setWhole}>
									<Switch.Thumb />
								</Switch.Root>
							</label>
						) : null}
						{reads ? (
							// biome-ignore lint/a11y/noLabelWithoutControl: the switch is in it.
							<label className={styles.switch}>
								{t("chatMayRead")}
								<Switch.Root checked={reading} data-inbox-reads="" onCheckedChange={setReading}>
									<Switch.Thumb />
								</Switch.Root>
							</label>
						) : null}
						<div
							className={styles.given}
							data-inbox-given="" // biome-ignore lint/a11y/noNoninteractiveTabindex: it scrolls.
							tabIndex={0}
						>
							{what === undefined ? "…" : what.text}
							{what?.link === undefined ? null : <span className={styles.link}>{what.link}</span>}
						</div>
						{given === "late" ? <p className={styles.quiet}>{t("askLate")}</p> : null}
						{what?.cut === true ? <p className={styles.quiet}>{t("askCut")}</p> : null}
						{files === 0 ? null : (
							<p className={styles.quiet}>
								{t(again ? "chatFiles" : "askFiles", (what?.files ?? []).join(", "))}
							</p>
						)}
						<p className={styles.quiet}>{t("askNever")}</p>
					</>
				) : null}
			</div>
		</div>
	);
}

/** Once somebody has it: a line that says how it goes, and what was said over what it is about. */
function Talk({
	errand: { id, session, name, state, reading, locked },
	errands,
	open,
	onOpen,
	onAgain,
}: {
	readonly errand: Errand;
	readonly errands: ErrandsHere;
	readonly open: boolean;
	readonly onOpen: (open: boolean) => void;
	readonly onAgain: () => void;
}) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const why = useErrorText();
	const [error, setError] = useState<string>();
	/** Asked whether it is to work on the machine: said what it means before. */
	const [letting, setLetting] = useState(false);
	const does = (what: Promise<void>) =>
		void what.then(
			() => setLetting(false),
			(failed) => setError(why(failed)),
		);
	return (
		<>
			{!open ? null : (
				<div aria-label={t("chat")} className={styles.panel} role="dialog">
					<header className={styles.head}>
						<span className={styles.to} data-inbox-chat-to="">
							<SmartToyIcon />
							{name === "" ? t("chatTo") : name}
						</span>
						<a
							className={styles.go}
							data-inbox-chat-session=""
							href={links.href({ kind: "workspace", workspace: session as WorkspaceId })}
						>
							{t("chatWhole")}
						</a>
						<button className={styles.plain} data-inbox-chat-again="" onClick={onAgain} type="button">
							{t("chatOther")}
						</button>
						<IconButton
							aria-label={t("chatSmall")}
							data-inbox-chat-small=""
							density="compact"
							hierarchy="tertiary"
							onClick={() => onOpen(false)}
							title={t("chatSmall")}
						>
							<ExpandMoreIcon />
						</IconButton>
					</header>
					{letting && locked ? (
						<div className={styles.letting} data-inbox-chat-letting="">
							<p>{t("chatWorkWarns")}</p>
							<Button
								data-inbox-chat-work-yes=""
								density="compact"
								hierarchy="primary"
								onClick={() => does(errands.work(id))}
							>
								{t("chatWorkYes")}
							</Button>
							<Button density="compact" hierarchy="secondary" onClick={() => setLetting(false)}>
								{t("chatWorkNo")}
							</Button>
						</div>
					) : reading === "" && !locked ? null : (
						<p className={styles.access} data-inbox-chat-access="">
							{t(locked ? (reading === "" ? "chatLocked" : "chatOnlyReads") : "chatReading")}{" "}
							{reading === "" ? null : (
								<button
									className={styles.plain}
									data-inbox-chat-cut=""
									onClick={() => does(errands.cut(id))}
									type="button"
								>
									{t("chatCut")}
								</button>
							)}
							{!locked ? null : (
								<button
									className={styles.plain}
									data-inbox-chat-work=""
									onClick={() => setLetting(true)}
									type="button"
								>
									{t("chatWork")}
								</button>
							)}
						</p>
					)}
					<ErrorLine text={error} />
					<Said session={session as SessionId} />
				</div>
			)}
			<button
				aria-expanded={open}
				className={styles.small}
				data-inbox-chat-open=""
				data-inbox-errand-state={state}
				hidden={open}
				onClick={() => onOpen(true)}
				type="button"
			>
				<SmartToyIcon />
				<b>{t(`errand_${state}` as "errand_working", name)}</b>
				<span className={styles.rest}>{t("chatOpen")}</span>
			</button>
		</>
	);
}

/** Pi's own transcript and composer, for that session's main conversation. */
function Said({ session }: { readonly session: SessionId }) {
	const composer = useRef<SessionComposerHandle>(null);
	const [{ main, agent }, setTold] = useState<MainConversationTold>(NOT_TOLD);
	const feed = useHeld(AgentConversation, main === undefined ? undefined : { session, conversation: main }, NO_READ);
	const writes = feed.kind === "ready" && feed.held.can.send !== undefined;
	const { t } = useMessages(messages);
	return (
		<div className={styles.said} data-inbox-chat-said={session}>
			<MainConversationOf onTold={setTold} session={session} />
			{agent?.kind === "failed" ? <ErrorLine text={agent.error} /> : null}
			{agent?.kind === "unavailable" ? <p className={styles.quiet}>{t("askGone")}</p> : null}
			<Transcript
				conversation={main}
				session={session}
				{...(writes
					? {
							onQuote: (quote: Parameters<ComposerHandle["quote"]>[0]) => composer.current?.quote(quote),
							onPickModel: () => composer.current?.pickModel(),
						}
					: {})}
			/>
			<TranscriptDock>
				{writes && main !== undefined ? (
					<SessionComposer conversation={main} key={main} ref={composer} session={session} />
				) : null}
			</TranscriptDock>
		</div>
	);
}

/** In the session, what its person gave it: what they want in sight, and the copy folded. */
export function ErrandBody({ entry }: EntryRendererProps<ErrandData>) {
	const { t } = useMessages(messages);
	const { about, wants, given } = entry.data;
	return (
		<div className={styles.entry} data-inbox-errand-entry={entry.data.id}>
			<p className={styles.wants}>{wants}</p>
			<details>
				<summary>
					{t("errandGiven")}: {about}
				</summary>
				<p className={styles.wants}>{given}</p>
			</details>
		</div>
	);
}
