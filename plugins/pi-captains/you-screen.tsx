// The owner's own chat with their collie ("You"): one piece at a time, as large as the screen lets it, and over it, on
// glass that stays where it is, what is said of it, its buttons and where to write. What waits for them goes first.
// Nothing the flock does shows here but what the collie put in it (`show`), and nothing that comes takes the place of
// what they look at.

import { ImageViewer, type ImageViewerItem } from "@earendil-works/elanor-react";
import { bool, formatTime, num, type SessionId, sessionOf, uuidv7, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	ChatBubbleIcon,
	ChevronLeftIcon,
	ChevronRightIcon,
	ErrorLine,
	NotAvailable,
	plugin,
	SearchIcon,
	useAction,
	useHeld,
	useMessages,
	usePageSlot,
	useSelection,
	useSheet,
} from "@earendil-works/pi-roam/v1/web";
import { useSessionAgent } from "@earendil-works/pi-roam/v1/web/sessions";
import {
	type ReactNode,
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
import { collieIn, collieOf } from "./avatar.ts";
import { CaptainSessions, type LogbookId } from "./contract.ts";
import { CaptainOwnIcon } from "./icon.tsx";
import { captainsPlugin } from "./plugin.ts";
import { useRowRoom } from "./row-room.ts";
import { useLogbook, useLogbookId } from "./use-logbook.ts";
import styles from "./you.module.css";
import { Detail, Everything, KeysSheet, type Reads, type Tab } from "./you-book.tsx";
import { type Exchange, type Piece, type PieceRow, You } from "./you-contract.ts";
import { type Deck, dealt, deckOf, END, placeOf, putBack, putOff } from "./you-deck.ts";
import { Field, worksOf } from "./you-field.tsx";
import { Addresses, YouFiles } from "./you-file.ts";
import { useKeys, useMoves } from "./you-gestures.ts";
import { useHold } from "./you-hold.ts";
import { youMessages } from "./you-messages.ts";
import { groupOf } from "./you-pieces.ts";
import { Picture, Stage } from "./you-stage.tsx";
import { useVoice } from "./you-voice.ts";
import { type Acts, Calm, Marks, Words } from "./you-words.tsx";
import { Write } from "./you-write.tsx";

const READ = ["pieces", "talk"] as const;
const BOOK = ["icon", "captain", "book"] as const;
const NO_TICKS = [] as const;
/** The answers up to here, by when they came, were seen on this device; 0: it was never opened here. */
const Heard = plugin(captainsPlugin.name).pageSlot<number>("you-heard", {
	initial: 0,
	stored: { version: 1, schema: num() },
});

/** Whether a collie shows its owner's chat, and not the one with its flock: as it was left on this device. */
export const YouOpen = plugin(captainsPlugin.name).pageSlot<boolean>("you-open", {
	initial: true,
	stored: { version: 1, schema: bool() },
});

/** To take back an answer; one that spends or can't be undone waits longer. */
const UNDO_MS = 3_500;
const SPENDS_MS = 5_000;
/** An answer is seen as given before the next piece comes. */
const NEXT_MS = 900;
const NOTICE_MS = 7_000;
/** Away for so long, they come back: what waits is first again. */
const AWAY_MS = 10 * 60_000;
/** A press this soon after another piece came in front was meant for the one before. */
const SETTLES_MS = 250;

/** `name`: the collie's. `onFlock`: to the chat with its flock. */
export function YouScreen({
	workspace,
	name,
	onFlock,
}: {
	readonly workspace: WorkspaceId;
	readonly name: string;
	readonly onFlock: () => void;
}) {
	const { t } = useMessages(youMessages);
	const thing = useLogbookId(workspace);
	const params = useMemo(() => (thing === undefined ? undefined : { workspace, thing }), [workspace, thing]);
	const hold = useHeld(You, params, READ);
	if (hold.kind === "unavailable") return <NotAvailable />;
	if (hold.kind === "failed") return <ErrorLine text={hold.error} />;
	const ready = hold.kind === "ready" && thing !== undefined;
	return (
		<section aria-label={t("view")} className={styles.screen} data-you={ready ? "ready" : "loading"}>
			{ready ? (
				<Chat
					book={thing}
					key={thing}
					name={name}
					onFlock={onFlock}
					rows={hold.held.data.pieces}
					talk={hold.held.data.talk}
					workspace={workspace}
					you={hold.held.plain}
				/>
			) : null}
		</section>
	);
}

type Ready = Extract<ReturnType<typeof useHeld<typeof You, typeof READ>>, { kind: "ready" }>;
type Plain = Ready["held"]["plain"];
type Notice = {
	readonly text: string;
	readonly picture?: ReactNode;
	/** What a press on it shows. */
	readonly onPress?: (() => void) | undefined;
};

function Chat({
	workspace,
	book,
	name,
	rows: served,
	talk,
	you,
	onFlock,
}: {
	readonly workspace: WorkspaceId;
	readonly book: LogbookId;
	readonly name: string;
	readonly rows: readonly PieceRow[];
	/** The newest first. */
	readonly talk: readonly Exchange[];
	readonly you: Plain;
	readonly onFlock: () => void;
}) {
	const { t } = useMessages(youMessages);
	const still = useStill();
	const logbook = useLogbook(workspace, BOOK);
	const kept = logbook.kind === "ready" ? logbook.held.data : undefined;
	const flock = useSelection(CaptainSessions, { workspace, screen: captainsPlugin.id("you") });
	const sessions = flock.kind === "ready" ? flock.rows : [];
	const busy = sessions.some(({ row, attention }) => sessionOf(row) === kept?.captain && attention === "working");
	const [may, setMay] = useState(false);
	const addresses = useRequests(you);
	const call = useAction();

	// ── The pieces, with what was just said of them, before the server has it ──
	const [given, setGiven] = useState<ReadonlyMap<string, string>>(new Map());
	const rows = useMemo(
		() =>
			served.map((row) => {
				const what = given.get(row.piece.id);
				return what === undefined || row.answer !== null ? row : { ...row, answer: asGiven(what) };
			}),
		[served, given],
	);
	const byId = useMemo(() => new Map(rows.map((row) => [row.piece.id, row])), [rows]);
	const [deck, setDeck] = useState<Deck>(() => deckOf(served));
	const [picked, setPicked] = useState<ReadonlyMap<string, number>>(new Map());
	const [alone, setAlone] = useState<PieceRow>();
	const [fresh, setFresh] = useState<string>();
	const front = alone?.piece.id ?? deck.front;
	const row = alone === undefined ? byId.get(front) : (byId.get(front) ?? alone);
	const [notice, tell] = useNotice();
	const { held, hold, undo } = useHold();
	const sheet = useSheet();
	const [tab, setTab] = useState<Tab>("pieces");
	const [shown, setShown] = useState<PieceRow>();
	// What waits for the window over the page to be gone: the page doesn't turn under one.
	const next = useRef<() => void>(undefined);
	const over = {
		open: (id: "book" | "detail" | "keys") =>
			sheet.open(id, {
				ended: () => {
					const run = next.current;
					next.current = undefined;
					run?.();
				},
			}),
		isOpen: () => sheet.isOpen("book") || sheet.isOpen("detail") || sheet.isOpen("keys"),
	};

	const reel = useRef<HTMLDivElement>(null);
	const glass = useRef<HTMLElement>(null);
	const field = useRef<HTMLTextAreaElement>(null);
	const turned = useRef(0);

	// What came or went while they look.
	const before = useRef(served);
	useEffect(() => {
		if (before.current === served) return;
		const next = dealt(deck, before.current, served);
		before.current = served;
		if (next.deck.ids.join() !== deck.ids.join()) setDeck(next.deck);
		const [first] = next.came;
		const came = first === undefined ? undefined : served.find(({ piece }) => piece.id === first);
		if (came === undefined) return;
		setFresh(first);
		tell({
			text: t("came", came.piece.title ?? came.piece.text ?? ""),
			picture: came.piece.files?.[0] === undefined ? undefined : <Picture file={came.piece.files[0]} name="" />,
			onPress: () => latest.current.see(came),
		});
	});
	// They come back after a while: it starts over.
	useEffect(() => {
		let left = 0;
		const change = () => {
			if (document.visibilityState === "hidden") left = Date.now();
			else if (left > 0 && Date.now() - left > AWAY_MS) {
				setAlone(undefined);
				setDeck(deckOf(before.current));
			}
		};
		document.addEventListener("visibilitychange", change);
		return () => document.removeEventListener("visibilitychange", change);
	}, []);

	// ── Going through them ──
	const place = placeOf(deck);
	const strip = alone === undefined ? deck.ids : [front];
	// The one in front stays in front as others come and go around it.
	const order = strip.join("\n");
	// biome-ignore lint/correctness/useExhaustiveDependencies: `order`: only then may it have moved.
	useLayoutEffect(() => {
		const at = reel.current;
		if (at !== null) at.scrollTo({ left: strip.indexOf(front) * at.clientWidth, behavior: "instant" });
	}, [order]);
	const turnTo = (id: string, smooth = true) => {
		const at = reel.current;
		const to = deck.ids.indexOf(id);
		if (at === null || to < 0 || alone !== undefined) return;
		at.scrollTo({ left: to * at.clientWidth, behavior: smooth && !still ? "smooth" : "instant" });
	};
	const turn = (by: number) => turnTo(deck.ids[Math.min(deck.ids.length - 1, Math.max(0, place + by))] ?? END);
	const arrive = (id: string) => {
		if (id === deck.front || alone !== undefined) return;
		const last = byId.get(deck.front);
		// Gone past, it was seen: it doesn't come again unless it changes.
		if (last !== undefined && may && !last.seen && groupOf(last) !== "waits")
			void call.overlap((ctx) => you.seen({ id: last.piece.id, rev: last.rev }, ctx));
		if (id === fresh) setFresh(undefined);
		turned.current = performance.now();
		setElsewhere(false);
		setDeck((now) => ({ ...now, front: id }));
	};
	const see = (one: PieceRow, smooth = true) => {
		const { id } = one.piece;
		if (deck.ids.includes(id)) {
			if (alone === undefined) return turnTo(id, smooth);
			setDeck((now) => ({ ...now, front: id }));
			return setAlone(undefined);
		}
		setElsewhere(false);
		setAlone(one);
	};

	// ── Answering ──
	const forget = (id: string) =>
		setGiven((now) => {
			const next = new Map(now);
			next.delete(id);
			return next;
		});
	const choose = (one: PieceRow, choice: string) => {
		if (performance.now() - turned.current < SETTLES_MS) return;
		const { id, spends } = one.piece;
		setGiven((now) => new Map(now).set(id, choice));
		const again = () => {
			forget(id);
			latest.current.see(one);
		};
		hold({
			says: t("saying", choice),
			ms: spends === true ? SPENDS_MS : UNDO_MS,
			undo: again,
			done: () => {
				const { rev } = one;
				void call
					.overlap((ctx) => you.answer({ id, rev, choice, requestId: uuidv7() }, ctx))
					.then((sent) => {
						if (sent.kind === "failed") {
							tell({ text: t("notSent", sent.error), onPress: again });
							return forget(id);
						}
						if (sent.value.kind === "taken") return;
						forget(id);
						const { value } = sent;
						tell({
							text: value.kind === "already" ? t("already", value.answer.what) : t("changed"),
							onPress: () => latest.current.see(one),
						});
					});
			},
		});
		if (alone !== undefined) return;
		const go = () => {
			const { front: now, given: all, turn: onward } = latest.current;
			if (now === id && all.has(id)) onward(1);
		};
		setTimeout(() => {
			if (over.isOpen()) next.current ??= go;
			else go();
		}, NEXT_MS);
	};
	const leave = () => {
		if (row === undefined || alone !== undefined || !may || groupOf(row) !== "waits") return;
		const { id } = row.piece;
		const from = deck.ids.indexOf(id);
		setDeck((now) => putOff(now, id));
		const say = (later: boolean) => void call.overlap((ctx) => you.later({ id, later }, ctx));
		say(true);
		hold({
			says: t("putOff"),
			ms: UNDO_MS,
			done: () => undefined,
			undo: () => {
				say(false);
				setAlone(undefined);
				setDeck((now) => putBack(now, id, from));
			},
		});
	};
	// For what is pressed or comes later than it was drawn.
	const latest = useRef({ front, given, turn, see });
	latest.current = { front, given, turn, see };

	// ── Talking ──
	const [elsewhere, setElsewhere] = useState(false);
	const [writing, setWriting] = useState(false);
	const say = async (text: string, id: string | undefined) => {
		setElsewhere(false);
		const sent = await call.overlap((ctx) =>
			you.say({ text, requestId: uuidv7(), ...(id === undefined ? {} : { id }) }, ctx),
		);
		if (sent.kind === "failed") tell({ text: t("notSent", sent.error) });
		else if (id === undefined) tell({ text: t("sentGeneral"), picture: face });
		return sent.kind === "done";
	};
	const open = !over.isOpen();
	const [heard, unread] = useHeard(book, talk, open ? front : undefined, (said) => {
		const { reply } = said;
		tell({
			text: [reply?.piece.title, reply?.piece.text].filter(Boolean).join(". "),
			picture: face,
			onPress: () => {
				const about = byId.get(said.piece);
				if (about === undefined) openBook("talk");
				else latest.current.see(about);
			},
		});
	});
	const openBook = (first: Tab) => {
		setTab(first);
		over.open("book");
		if (first === "talk") heard();
	};
	const detail = (one: PieceRow) => {
		setShown(one);
		over.open("detail");
	};

	// ── What it draws ──
	const face = <CaptainOwnIcon workspace={workspace} />;
	const piece = row?.piece;
	const voice = useVoice(piece?.kind === "audio" ? piece.text : undefined, languageOf());
	const at = (one: Piece) => picked.get(one.id) ?? (one.pick ?? 1) - 1;
	const pick = (id: string, nth: number) => setPicked((now) => new Map(now).set(id, nth));
	const waiting = rows.filter((each) => groupOf(each) === "waits");
	const works = worksOf(rows, Date.now());
	const acts: Acts = {
		turnTo,
		choose,
		pick,
		later: leave,
		detail,
		back: () => setAlone(undefined),
	};
	const seeWaiting = () => {
		const first = deck.ids.find((id) => waiting.some(({ piece: { id: each } }) => each === id));
		if (first !== undefined) turnTo(first);
		else setDeck(deckOf(rows));
	};
	const wordsOf = (id: string): ReactNode => {
		const one = id === front ? row : byId.get(id);
		if (one === undefined)
			return (
				<Calm ever={rows.length > 0} onSee={seeWaiting} onWork={detail} waiting={waiting.length} works={works} />
			);
		return (
			<Words
				acts={acts}
				alone={alone === undefined ? undefined : dayOf(alone.changedAt)}
				at={at(one.piece)}
				busy={busy}
				deck={deck}
				may={may}
				row={one}
				rows={byId}
				talk={talk.find((said) => said.piece === one.piece.id && said.how === "say")}
				voice={voice}
			/>
		);
	};
	const [covers, copies] = useCovers(strip, place, wordsOf);
	const viewer = useViewer(addresses);

	useMoves(
		{ glass, reel },
		{
			turn: (by) => {
				turn(by);
				// Its own snapping comes back once it is there.
				setTimeout(() => reel.current?.style.removeProperty("scroll-snap-type"), still ? 0 : 420);
			},
			up: () => row !== undefined && detail(row),
			down: leave,
		},
		still,
	);
	useKeys(
		{
			turn,
			detail: () => row !== undefined && detail(row),
			later: leave,
			play: () => pressIn(reel.current, `[data-you-slide="${CSS.escape(front)}"] [data-you-play]`),
			write: () => field.current?.focus(),
			find: () => openBook("pieces"),
			help: () => over.open("keys"),
			leave: () => setAlone(undefined),
			choose: (nth) => pressIn(glass.current, "[data-you-choice]", nth - 1),
		},
		open,
	);

	const reads: Reads = {
		pieces: (past, ctx) => you.pastPieces(past, ctx),
		talk: (past, ctx) => you.pastTalk(past, ctx),
	};
	const own = (shownPiece: Piece) => {
		const { session } = shownPiece;
		const found = sessions.find((each) => each.row === session || each.name === session);
		if (session === undefined || found === undefined) return undefined;
		const id = sessionOf(found.row);
		return { name: found.name, place: found.row, last: kept?.book.reports.find((each) => each.session === id) };
	};
	return (
		<YouFiles value={addresses}>
			{kept?.captain == null ? null : <May captain={kept.captain} onMay={setMay} />}
			<div
				className={styles.reel}
				data-writing={writing ? "" : undefined}
				onScroll={({ currentTarget: { scrollLeft, clientWidth } }) => {
					if (clientWidth > 0) arrive(strip[Math.round(scrollLeft / clientWidth)] ?? front);
				}}
				ref={reel}
			>
				{strip.map((id, nth) => {
					const one = id === front ? row : byId.get(id);
					const near = Math.abs(nth - Math.max(0, strip.indexOf(front))) <= 1;
					return (
						<article
							aria-label={id === END ? t("going") : (one?.piece.title ?? one?.piece.text)}
							className={styles.slide}
							data-you-slide={id}
							inert={id !== front}
							key={id}
							style={covers.get(id)}
						>
							{one === undefined ? (
								<Field
									awake={waiting.length > 0 || works.some(({ piece: { stage } }) => stage === "doing")}
									collie={(collieIn(kept?.icon?.name ?? "") ?? collieOf(workspace)).collie}
									works={works}
								/>
							) : near ? (
								<Stage
									at={at(one.piece)}
									face={face}
									front={id === front && open}
									onEnlarge={(nthFile) => viewer.show(one.piece, nthFile)}
									piece={one.piece}
									voice={voice}
								/>
							) : null}
						</article>
					);
				})}
			</div>
			<Top
				onBook={openBook}
				onFlock={onFlock}
				onHome={() => {
					setAlone(undefined);
					turnTo(END);
				}}
				face={face}
				name={name}
				unread={unread}
			/>
			<output className={styles.notices}>
				{notice === undefined ? null : (
					<button
						className={`${styles.glass} ${styles.notice}`}
						data-glass-tint="field"
						data-you-notice=""
						key={notice.text}
						onClick={() => {
							tell(undefined);
							notice.onPress?.();
						}}
						type="button"
					>
						{notice.picture === undefined ? null : <span aria-hidden="true">{notice.picture}</span>}
						<b>{notice.text}</b>
					</button>
				)}
			</output>
			{alone === undefined ? (
				<>
					<Turn at="start" disabled={place === 0} name={t("previous")} onPress={() => turn(-1)} />
					<Turn at="end" disabled={place === deck.ids.length - 1} name={t("next")} onPress={() => turn(1)} />
				</>
			) : null}
			<div className={styles.foot} data-writing={writing ? "" : undefined}>
				{held === undefined ? null : (
					<output className={styles.held} data-you-held="" key={held.says}>
						<i aria-hidden="true" style={{ animationDuration: `${held.ms}ms` }} />
						{held.says}
						<button data-you-undo="" onClick={undo} type="button">
							{t("undo")}
						</button>
					</output>
				)}
				<section
					aria-label={piece?.title ?? piece?.text ?? t("going")}
					className={`${styles.glass} ${styles.pane}`}
					data-glass-tint="field"
					data-you-pane={front}
					ref={glass}
				>
					{alone === undefined ? <Marks deck={deck} fresh={fresh} onTurn={turnTo} rows={byId} /> : null}
					<div className={styles.words} key={front}>
						{wordsOf(front)}
					</div>
				</section>
				{may ? (
					<Write
						about={piece === undefined ? undefined : { id: piece.id, called: calledOf(piece, t("thisOne")) }}
						book={book}
						elsewhere={elsewhere}
						field={field}
						name={name}
						onElsewhere={setElsewhere}
						onSay={say}
						onWriting={setWriting}
					/>
				) : kept === undefined ? null : (
					<p className={`${styles.glass} ${styles.only}`} data-glass-tint="field">
						{t("readOnly")}
					</p>
				)}
			</div>
			{copies}
			{viewer.element}
			{sheet.isOpen("book") ? (
				<Everything
					face={face}
					onClose={sheet.close}
					onSee={(one) => {
						next.current = () => latest.current.see(one, false);
						sheet.close();
					}}
					reads={reads}
					tab={tab}
				/>
			) : null}
			{sheet.isOpen("detail") && shown !== undefined ? (
				<Detail
					busy={busy}
					onClose={sheet.close}
					onFlock={() => {
						next.current = onFlock;
						sheet.close();
					}}
					report={own(shown.piece)}
					row={byId.get(shown.piece.id) ?? shown}
					talk={talk}
				/>
			) : null}
			{sheet.isOpen("keys") ? <KeysSheet onClose={sheet.close} /> : null}
		</YouFiles>
	);
}

/** An answer as it shows until the server has it. */
const asGiven = (what: string) => ({ what, person: "" as never, name: "", at: Date.now() as never });
const calledOf = ({ short, title }: Piece, otherwise: string) =>
	short ?? (title !== undefined && title.length <= 24 ? title : otherwise);
const languageOf = () => document.documentElement.lang || navigator.language;
const dayOf = (at: number) => formatTime(at, { weekday: "long", day: "numeric", month: "long" });

/** Presses the `nth` of `selector` in `root`, as a finger would; whether there is one. */
function pressIn(root: HTMLElement | null, selector: string, nth = 0): boolean {
	const found = root?.querySelectorAll<HTMLElement>(selector)[nth];
	found?.click();
	return found !== undefined;
}

/** Tells whether whoever looks may write to the collie: a part of its own, as its session is known later. */
function May({ captain, onMay }: { readonly captain: SessionId; readonly onMay: (may: boolean) => void }) {
	const agent = useSessionAgent(captain, NO_TICKS);
	const may = agent.kind === "ready" && agent.held.can.send !== undefined;
	useEffect(() => onMay(may), [may, onMay]);
	return null;
}

/** The top of the window: the collie, the two chats, what was said and the search. */
function Top({
	face,
	name,
	unread,
	onHome,
	onFlock,
	onBook,
}: {
	readonly face: ReactNode;
	readonly name: string;
	readonly unread: boolean;
	readonly onHome: () => void;
	readonly onFlock: () => void;
	readonly onBook: (tab: Tab) => void;
}) {
	const { t } = useMessages(youMessages);
	const [bar, room] = useRowRoom();
	const round = { className: `${styles.glass} ${styles.round}`, "data-glass-tint": "field" } as const;
	return (
		<header className={styles.top} ref={bar} style={{ paddingInlineStart: room.start, paddingInlineEnd: room.end }}>
			<button aria-label={`${name}. ${t("going")}`} {...round} data-you-home="" onClick={onHome} type="button">
				{face}
			</button>
			<div className={`${styles.glass} ${styles.both}`} data-glass-tint="field" role="tablist">
				<button aria-selected="true" role="tab" type="button">
					{t("you")}
				</button>
				<button aria-selected="false" data-you-flock="" onClick={onFlock} role="tab" type="button">
					{t("flock")}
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

function Turn({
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

/** What just happened, in one line that goes away by itself. */
function useNotice() {
	const [notice, setNotice] = useState<Notice>();
	const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
	const tell = useCallback((next: Notice | undefined) => {
		clearTimeout(timer.current);
		setNotice(next);
		if (next !== undefined) timer.current = setTimeout(() => setNotice(undefined), NOTICE_MS);
	}, []);
	useEffect(() => () => clearTimeout(timer.current), []);
	return [notice, tell] as const;
}

/** Whether there are answers they didn't see. One about the piece in front is seen there; any other is told as it comes. */
function useHeard(
	book: LogbookId,
	talk: readonly Exchange[],
	front: string | undefined,
	onReply: (said: Exchange) => void,
): readonly [() => void, boolean] {
	const [heard, setHeard] = usePageSlot(Heard, book);
	const [seen, setSeen] = useState<ReadonlySet<string>>(new Set());
	const before = useRef<ReadonlySet<string>>(undefined);
	const replied = talk.filter(({ reply, how }) => reply !== null && how === "say");
	const told = talk.filter(({ reply }) => reply !== null);
	// biome-ignore lint/correctness/useExhaustiveDependencies: only what came, and what is in front.
	useEffect(() => {
		const known = before.current;
		before.current = new Set(told.map(({ id }) => id));
		// Nothing said before this device was here is news to it.
		if (heard === 0) setHeard(Date.now());
		const here = replied.filter(({ id, piece }) => piece === front && !seen.has(id)).map(({ id }) => id);
		if (here.length > 0) setSeen(new Set([...seen, ...here]));
		const came = known === undefined ? undefined : told.find(({ id, piece }) => !known.has(id) && piece !== front);
		if (came !== undefined) onReply(came);
	}, [talk, front]);
	const unread = heard > 0 && replied.some(({ id, reply }) => (reply?.at ?? 0) > heard && !seen.has(id));
	return [useCallback(() => setHeard(Date.now()), [setHeard]), unread];
}

/**
 * How much of each piece the glass covers, so what matters of it stays in sight: known before it comes, from copies of
 * the words of the two beside the one in front, drawn where nobody sees them. `short`: while they write.
 */
function useCovers(strip: readonly string[], place: number, wordsOf: (id: string) => ReactNode) {
	const [sizes, setSizes] = useState<ReadonlyMap<string, number>>(new Map());
	const near = strip.length === 1 ? strip : strip.slice(Math.max(0, place - 1), place + 2);
	const measure = useCallback((id: string, height: number) => {
		setSizes((now) => (now.get(id) === height ? now : new Map(now).set(id, height)));
	}, []);
	const covers = new Map(
		strip.flatMap((id) => {
			const height = sizes.get(id);
			return height === undefined ? [] : [[id, { "--covered": `${height}px` } as Record<string, string>] as const];
		}),
	);
	const copies = (
		<div aria-hidden="true" className={styles.copies} inert>
			{near.map((id) => (
				<Copy id={id} key={id} onSize={measure}>
					{wordsOf(id)}
				</Copy>
			))}
		</div>
	);
	return [covers, copies] as const;
}

function Copy({
	id,
	onSize,
	children,
}: {
	readonly id: string;
	readonly onSize: (id: string, height: number) => void;
	readonly children: ReactNode;
}) {
	const box = useRef<HTMLDivElement>(null);
	useLayoutEffect(() => {
		const element = box.current;
		if (element === null) return;
		const measure = () => element.offsetHeight > 0 && onSize(id, element.offsetHeight);
		measure();
		const sized = new ResizeObserver(measure);
		sized.observe(element);
		return () => sized.disconnect();
	}, [id, onSize]);
	return (
		<div className={styles.words} ref={box}>
			{children}
		</div>
	);
}

/** The addresses of the files, asked of the chat as it is held now. */
function useRequests(you: Plain): Addresses {
	const call = useAction();
	const now = useRef({ you, call });
	now.current = { you, call };
	return useMemo(
		() =>
			new Addresses(async (kept) => {
				const got = await now.current.call.overlap((ctx) => now.current.you.address({ kept }, ctx));
				if (got.kind === "failed") throw new Error(got.error);
				return got.value.url;
			}),
		[],
	);
}

/** The pictures of a piece as large as the window, over everything; Back closes it. */
function useViewer(addresses: Addresses) {
	const sheet = useSheet();
	const handle = useMemo(() => ImageViewer.createHandle<ImageViewerItem>(), []);
	const show = (piece: Piece, at: number) => {
		const files = piece.files ?? [];
		void Promise.all(
			files.map(async ({ kept, label }): Promise<ImageViewerItem | undefined> => {
				if (kept === undefined) return undefined;
				const image = new Image();
				image.src = await addresses.of(kept);
				await image.decode();
				return {
					src: image.src,
					alt: label ?? piece.title ?? "",
					width: image.naturalWidth,
					height: image.naturalHeight,
				};
			}),
		).then(
			(all) => {
				const pictures = all.filter((each) => each !== undefined);
				const chosen = all[at];
				if (chosen !== undefined)
					handle.open({ pictures, index: pictures.indexOf(chosen) }, document.activeElement);
			},
			// One that can't be read says so where it stands.
			() => undefined,
		);
	};
	const element = (
		<ImageViewer.Root
			handle={handle}
			onOpenChange={(open) => (open ? sheet.open("viewer") : sheet.close())}
			open={sheet.isOpen("viewer")}
		>
			<ImageViewer.Popup>
				<ImageViewer.Picture />
				<ImageViewer.Count />
				<ImageViewer.Close />
				<ImageViewer.Previous />
				<ImageViewer.Next />
			</ImageViewer.Popup>
		</ImageViewer.Root>
	);
	return { show, element };
}

const LESS_MOTION = "(prefers-reduced-motion: reduce)";
function watchMotion(changed: () => void): () => void {
	const asked = matchMedia(LESS_MOTION);
	asked.addEventListener("change", changed);
	return () => asked.removeEventListener("change", changed);
}
const useStill = (): boolean => useSyncExternalStore(watchMotion, () => matchMedia(LESS_MOTION).matches);
