// The owner's own chat with their collie ("You"): one piece at a time, as large as the screen lets it, and over it, on
// glass that stays where it is, what is said of it, its buttons and where to write. What waits for them goes first.
// Nothing the flock does shows here but what the collie put in it (`show`), and nothing that comes takes the place of
// what they look at.

import { Button } from "@earendil-works/elanor-react";
import { bool, type EpochMs, formatTime, type SessionId, uuidv7, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { ReadAt } from "@earendil-works/pi-roam/v1/sessions";
import {
	ErrorLine,
	NotAvailable,
	PageConnection,
	plugin,
	useAction,
	useErrorText,
	useHeld,
	useLinks,
	useMessages,
	usePageSlot,
	useRegistry,
	useSheet,
} from "@earendil-works/pi-roam/v1/web";
import { markOf, useSessionAgent } from "@earendil-works/pi-roam/v1/web/sessions";
import { useMarkRead } from "@earendil-works/pi-roam/v1/web/transcript";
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
import type { LogbookId } from "./contract.ts";
import { CaptainOwnIcon } from "./icon.tsx";
import { plainOrCode } from "./plain.ts";
import { captainsPlugin } from "./plugin.ts";
import { useLogbook, useLogbookId } from "./use-logbook.ts";
import styles from "./you.module.css";
import { answeredBy, askedId, askedPiece, type Question, requestOf } from "./you-asked.ts";
import { givesCanvas, useLowBattery, YouBack } from "./you-back.ts";
import { Detail, Everything, KeysSheet, type Reads, SheepSheet, type Tab, WordsSheet } from "./you-book.tsx";
import { type Exchange, type Piece, type PieceRow, You } from "./you-contract.ts";
import { useCovers } from "./you-covers.tsx";
import { type Deck, dealt, deckOf, END, placeOf, putBack, putOff } from "./you-deck.ts";
import { Field } from "./you-field.tsx";
import { Addresses, YouFiles } from "./you-file.ts";
import { type Doing, Doings, goesOn, MOST_WORKS, useDoings, type Work, worksOf } from "./you-flock.ts";
import { useKeys, useMoves } from "./you-gestures.ts";
import { Ground, type GroundHandle } from "./you-ground.tsx";
import { useHeard } from "./you-heard.ts";
import { useHold } from "./you-hold.ts";
import { youMessages } from "./you-messages.ts";
import { type Out, useOutbox } from "./you-outbox.ts";
import { CHAT, groupOf, inOrder } from "./you-pieces.ts";
import { scrollOn, useShares } from "./you-room.tsx";
import { isSeen, Picture, Stage } from "./you-stage.tsx";
import { Top, Turn } from "./you-top.tsx";
import { useViewer } from "./you-viewer.tsx";
import { useVoice } from "./you-voice.ts";
import { type Acts, Calm, Collie, Marks, Words } from "./you-words.tsx";
import { useDrafts, Write } from "./you-write.tsx";

const READ = ["pieces", "talk", "told"] as const;
const PIECES = ["pieces"] as const;
const BOOK = ["icon", "captain"] as const;
const NO_TICKS = [] as const;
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
/** By then the reel is where it was turned to. */
const TURNS_MS = 800;
const STEADY_MS = 1_500;
/** After the last of a slide the field goes on. */
const SLIDES_MS = 180;
/** What has a press of its own over the field. */
const PRESSED = "button, a, input, video, [data-you-compare], [data-you-solid]";
/** Away for so long, they come back: what waits is first again. */
const AWAY_MS = 10 * 60_000;
/** What they said; of an answer, to what too. */
const wordsOfRefused = ({ how, title, text }: Out) => (how === "say" || title === "" ? text : `«${title}» ${text}`);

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
		<div className={styles.screen} data-captain-screen={workspace}>
			<section aria-label={t("view")} className={styles.whole} data-you={ready ? "ready" : "loading"}>
				{ready ? (
					<Chat
						book={thing}
						key={thing}
						name={name}
						onFlock={onFlock}
						rows={hold.held.data.pieces}
						talk={hold.held.data.talk}
						told={hold.held.data.told}
						workspace={workspace}
						you={hold.held.plain}
					/>
				) : null}
			</section>
		</div>
	);
}

/** From the chat with the flock to the owner's, and whether something waits there. */
export function ToYou({ workspace, onPress }: { readonly workspace: WorkspaceId; readonly onPress: () => void }) {
	const { t } = useMessages(youMessages);
	const thing = useLogbookId(workspace);
	const params = useMemo(() => (thing === undefined ? undefined : { workspace, thing }), [workspace, thing]);
	const hold = useHeld(You, params, PIECES);
	const rows = hold.kind === "ready" ? hold.held.data.pieces : [];
	const waiting = rows.filter((row) => groupOf(row) === "waits").length;
	return (
		<Button
			aria-label={waiting === 0 ? t("you") : `${t("you")}. ${t("left", waiting)}`}
			className={styles.toYou}
			data-captain-you={waiting}
			hierarchy="tertiary"
			onClick={onPress}
		>
			{t("you")}
			{waiting === 0 ? null : <i aria-hidden="true" />}
		</Button>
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
	rows: shownRows,
	talk: known,
	told,
	you,
	onFlock,
}: {
	readonly workspace: WorkspaceId;
	readonly book: LogbookId;
	readonly name: string;
	readonly rows: readonly PieceRow[];
	/** The newest first. */
	readonly talk: readonly Exchange[];
	/** What the collie said to its flock's chat that is here too. */
	readonly told: Ready["held"]["data"]["told"];
	readonly you: Plain;
	readonly onFlock: () => void;
}) {
	const { t } = useMessages(youMessages);
	const still = useStill();
	const lowBattery = useLowBattery();
	const [back, setBack] = usePageSlot(YouBack);
	const onField = back !== "color";
	/** Whether the field can be drawn here. */
	const [draws, setDraws] = useState(givesCanvas);
	const behind = useRef<GroundHandle>(null);
	const logbook = useLogbook(workspace, BOOK);
	const kept = logbook.kind === "ready" ? logbook.held.data : undefined;
	const { own: self, doings, asked, known: isAskedKnown, changedAt } = useDoings(workspace);
	const mark = self === undefined ? "idle" : markOf(self);
	const collie = mark === "working" ? "busy" : mark === "failed" ? "failed" : "idle";
	const answeredAt = Number(self?.summary?.answeredAt ?? 0);
	const readAt = Number(self?.marks[ReadAt.name] ?? 0);
	// Said there alone before something that is here: until they read it there.
	const isAlone = told.alone > readAt;
	const flockUnread = useSteady(isAlone || answeredAt > Math.max(told.at, readAt));
	const links = useLinks();
	const [may, setMay] = useState(false);
	const addresses = useRequests(you);
	const call = useAction();
	const connection = useRegistry(PageConnection);
	const connected = connection === undefined || connection === "connected";

	// ── The pieces, with what was just said of them, before the server has it ──
	const [given, setGiven] = useState<ReadonlyMap<string, string>>(new Map());
	const giveBack = useDrafts();
	const errorText = useErrorText();
	const outbox = useOutbox({ workspace, thing: book }, (out, ended) => {
		const again = () => {
			const about = byId.get(out.piece);
			if (about !== undefined) latest.current.see(about);
		};
		if (ended.kind === "refused") {
			forget(out.piece);
			tell({ text: t("notSent", errorText(ended.why)) });
		} else if (ended.answered !== undefined && ended.answered.kind !== "taken") {
			const { answered } = ended;
			forget(out.piece);
			const what = answered.kind === "already" ? answered.answer.what : undefined;
			// Taken away by the collie, or by whoever said that it doesn't matter.
			const isOver = what === "" && requestOf(out.piece) !== undefined;
			tell({
				text: isOver ? t("noLonger") : what === undefined ? t("changed") : t("already", what),
				onPress: again,
			});
		} else if (out.piece === CHAT) tell({ text: t("sentGeneral"), picture: face });
	});
	const talk = useMemo(() => [...outbox.said, ...known], [outbox.said, known]);
	const served = useServed(shownRows, asked);
	const rows = useMemo(
		() =>
			served.map((row) => {
				const { id } = row.piece;
				const what = given.get(id) ?? outbox.going.find((out) => out.how !== "say" && out.piece === id)?.text;
				return what === undefined || row.answer !== null ? row : { ...row, answer: asGiven(what) };
			}),
		[served, given, outbox.going],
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
	const [sheep, setSheep] = useState<Doing>();
	// What waits for the window over the page to be gone: the page doesn't turn under one.
	const next = useRef<() => void>(undefined);
	const over = {
		open: (id: "book" | "detail" | "keys" | "sheep" | "refused") =>
			sheet.open(id, {
				ended: () => {
					const run = next.current;
					next.current = undefined;
					run?.();
				},
			}),
		isOpen: () => ["book", "detail", "keys", "sheep", "refused"].some((id) => sheet.isOpen(id)),
	};

	const reel = useRef<HTMLDivElement>(null);
	const glass = useRef<HTMLElement>(null);
	const foot = useRef<HTMLDivElement>(null);
	const isTight = useShares(foot, front);
	const field = useRef<HTMLTextAreaElement>(null);
	const turned = useRef(0);

	// What came or went while they look.
	const before = useRef(served);
	const wasAskedKnown = useRef(isAskedKnown);
	/** Whether they went to any since they came. */
	const moved = useRef(false);
	useEffect(() => {
		// What Pi has comes a little after the rest: until they go through any, it is as if it had been there.
		const isFirst = isAskedKnown && !wasAskedKnown.current && !moved.current;
		wasAskedKnown.current ||= isAskedKnown;
		if (before.current === served) return;
		if (isFirst) {
			before.current = served;
			setDeck(deckOf(served));
			return;
		}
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
	/** Where it is being turned to, until it is there: what is laid out on the way may take the reel back. */
	const heading = useRef<string>(undefined);
	const headed = useRef(0);
	/** It was turned, and it isn't known yet whether it got there. */
	const settles = useRef(false);
	const order = strip.join("\n");
	/** Puts the one in front there, at once: as others come and go around it, and when it was named and not scrolled to. */
	const align = () => {
		const at = reel.current;
		const going = heading.current;
		const to = strip.indexOf(going !== undefined && strip.includes(going) ? going : front);
		if (at !== null && Math.round(at.scrollLeft / at.clientWidth) !== to)
			at.scrollTo({ left: to * at.clientWidth, behavior: "instant" });
	};
	/** Goes up as one is named. As they are scrolled through, the reel is ahead of what is drawn, and nothing holds it. */
	const [named, setNamed] = useState(0);
	// biome-ignore lint/correctness/useExhaustiveDependencies: only then may it be elsewhere.
	useLayoutEffect(align, [order, named]);
	const aligned = useRef(align);
	aligned.current = align;
	// The page puts every scroller back where it was as a window over it closes. Here the one in front says where.
	useEffect(() => {
		const at = reel.current;
		if (at === null) return;
		const watch = new MutationObserver(() => at.dataset.restoring === undefined && aligned.current());
		watch.observe(at, { attributeFilter: ["data-restoring"] });
		return () => watch.disconnect();
	}, []);
	const turnTo = (id: string) => {
		const at = reel.current;
		const to = deck.ids.indexOf(id);
		if (at === null || to < 0 || alone !== undefined) return;
		moved.current = true;
		heading.current = id === front ? undefined : id;
		headed.current = performance.now();
		settles.current = true;
		at.scrollTo({ left: to * at.clientWidth, behavior: still ? "instant" : "smooth" });
	};
	useEffect(() => {
		// Not there after a while, it is put there. A finger or a wheel takes it from where it is.
		const late = setInterval(() => {
			if (!settles.current || performance.now() - headed.current < TURNS_MS) return;
			settles.current = false;
			const to = heading.current;
			heading.current = undefined;
			const { ids, front: now, goTo: jump } = latest.current;
			if (to !== undefined) return ids.includes(to) ? jump(to) : undefined;
			// There, others that came or went as it was on its way may have left it between two.
			const [at, place] = [reel.current, ids.indexOf(now)];
			if (at !== null && place >= 0 && Math.abs(at.scrollLeft - place * at.clientWidth) > 1)
				at.scrollTo({ left: place * at.clientWidth, behavior: "instant" });
		}, TURNS_MS / 2);
		const taken = () => {
			heading.current = undefined;
			settles.current = false;
		};
		addEventListener("pointerdown", taken);
		addEventListener("wheel", taken, { passive: true });
		return () => {
			clearInterval(late);
			removeEventListener("pointerdown", taken);
			removeEventListener("wheel", taken);
		};
	}, []);
	const turn = (by: number) => turnTo(deck.ids[Math.min(deck.ids.length - 1, Math.max(0, place + by))] ?? END);
	const arrive = (id: string) => {
		if (id === heading.current) heading.current = undefined;
		if (id === deck.front || alone !== undefined) return;
		const last = byId.get(deck.front);
		// Gone past, it was seen: it doesn't come again unless it changes.
		if (last !== undefined && may && !last.seen && groupOf(last) !== "waits")
			void call.overlap((ctx) => you.seen({ id: last.piece.id, rev: last.rev }, ctx));
		if (id === fresh) setFresh(undefined);
		turned.current = performance.now();
		moved.current = true;
		setElsewhere(false);
		setDeck((now) => ({ ...now, front: id }));
	};
	const goTo = (id: string) => {
		arrive(id);
		setNamed((now) => now + 1);
	};
	/** `atOnce`: named and not scrolled to, as from a window that closes. */
	const see = (one: PieceRow, atOnce = false) => {
		const { id } = one.piece;
		if (deck.ids.includes(id)) {
			if (alone === undefined) return atOnce ? goTo(id) : turnTo(id);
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
	/** `choice`: "" where it doesn't matter any more. */
	const choose = (one: PieceRow, choice: string) => {
		if (performance.now() - turned.current < SETTLES_MS) return;
		const { id, spends } = one.piece;
		setGiven((now) => new Map(now).set(id, choice));
		const again = () => {
			forget(id);
			latest.current.see(one);
		};
		hold({
			says: choice === "" ? t("dismissing") : t("saying", choice),
			ms: spends === true ? SPENDS_MS : UNDO_MS,
			undo: again,
			done: () => {
				const { rev, piece: about } = one;
				outbox.send({
					...{ requestId: uuidv7(), piece: id, title: about.title ?? "", text: choice, rev },
					how: choice === "" ? "dismiss" : "answer",
				});
			},
		});
		if (alone !== undefined) return;
		const after = deck.ids[deck.ids.indexOf(id) + 1] ?? END;
		const go = (atOnce: boolean) => {
			const { front: now, given: all, goTo: jump, turnTo: turnOn } = latest.current;
			if (now === id && all.has(id)) (atOnce ? jump : turnOn)(after);
		};
		setTimeout(() => {
			if (over.isOpen()) next.current ??= () => go(true);
			else go(false);
		}, NEXT_MS);
	};
	const leave = () => {
		if (row === undefined || alone !== undefined || !may || groupOf(row) !== "waits") return;
		const { id } = row.piece;
		const from = deck.ids.indexOf(id);
		setDeck((now) => putOff(now, id));
		// What Pi has is put off while they are here.
		const say = (later: boolean) => {
			if (requestOf(id) === undefined) void call.overlap((ctx) => you.later({ id, later }, ctx));
		};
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
	const latest = useRef({ front, ids: deck.ids, given, turnTo, goTo, see });
	latest.current = { front, ids: deck.ids, given, turnTo, goTo, see };

	// ── Talking ──
	const [elsewhere, setElsewhere] = useState(false);
	const [writing, setWriting] = useState(false);
	const say = (text: string, id: string | undefined) => {
		setElsewhere(false);
		const about = id === undefined ? undefined : byId.get(id);
		const title = about?.piece.title ?? "";
		// To what Pi asks, their words are the answer.
		const isAnswer = about !== undefined && about.answer === null && answeredBy(about.piece) === "words";
		const how = isAnswer ? "answer" : "say";
		outbox.send({ requestId: uuidv7(), how, piece: id ?? CHAT, title, text, rev: isAnswer ? about.rev : "" });
	};
	/** One that was not taken is theirs again: about its piece while that is there, else about nothing in particular. */
	const [refused] = outbox.refused;
	const rewrite = (out: Out) => {
		const about = byId.get(out.piece);
		if (out.how === "say") {
			giveBack(book, about === undefined ? CHAT : out.piece, out.text);
			setElsewhere(about === undefined);
			field.current?.focus();
		}
		if (about !== undefined) see(about);
		outbox.drop(out.requestId);
	};
	const open = !over.isOpen();
	const [heard, unread] = useHeard(book, talk, open ? front : undefined, (said) => {
		const { reply } = said;
		tell({
			text:
				said.how === "also"
					? `${t("also")} ${plainOrCode(said.text, 120)}`
					: [reply?.piece.title, reply?.piece.text].filter(Boolean).join(". "),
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
	/** What their words are about: of what Pi asks, only where they are its answer, as it takes nothing else. */
	const aboutOf = (one: PieceRow | undefined) => {
		if (one === undefined) return undefined;
		const by = answeredBy(one.piece);
		if (by !== undefined && (by !== "words" || one.answer !== null)) return undefined;
		return { id: one.piece.id, called: calledOf(one.piece, t("thisOne")), isAnswer: by === "words" };
	};
	const at = (one: Piece) => picked.get(one.id) ?? (one.pick ?? 1) - 1;
	const pick = (id: string, nth: number) => setPicked((now) => new Map(now).set(id, nth));
	const waiting = rows.filter((each) => groupOf(each) === "waits");
	const works = worksOf(rows, doings, Date.now());
	const seeWork = ({ row: one, doing }: Work) => {
		if (one !== undefined) detail(one);
		else if (doing !== undefined) links.open({ kind: "workspace", workspace: doing.place });
	};
	const acts: Acts = {
		turnTo,
		choose,
		pick,
		later: leave,
		detail,
		back: () => setAlone(undefined),
		flock: onFlock,
	};
	const seeWaiting = () => {
		const first = deck.ids.find((id) => waiting.some(({ piece: { id: each } }) => each === id));
		if (first !== undefined) turnTo(first);
		else setDeck(deckOf(rows));
	};
	const stageOf = (of: Piece, isOnField: boolean, away: boolean) => (
		<Stage
			at={at(of)}
			away={away}
			face={face}
			front={of.id === front && open}
			onEnlarge={(nthFile) => viewer.show(of, nthFile)}
			onField={isOnField}
			piece={of}
			voice={voice}
		/>
	);
	/** `isCopy`: only to know how tall they are. */
	const wordsOf = (id: string, isCopy = true): ReactNode => {
		const one = id === front ? row : byId.get(id);
		if (one === undefined)
			return (
				<Calm
					ever={rows.length > 0}
					back={back}
					draws={draws}
					flockUnread={flockUnread}
					onBack={setBack}
					onFlock={onFlock}
					onSee={seeWaiting}
					onWork={seeWork}
					waiting={waiting.length}
					works={works}
				/>
			);
		return (
			<Words
				acts={acts}
				alone={alone === undefined ? undefined : dayOf(alone.changedAt)}
				at={at(one.piece)}
				collie={collie}
				deck={deck}
				may={may}
				row={one}
				rows={byId}
				seen={!isCopy && isTight && isSeen(one.piece) ? stageOf(one.piece, true, false) : undefined}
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
			scroll: (by, page) =>
				scrollOn([glass.current, reel.current?.querySelector(`[data-you-slide="${CSS.escape(front)}"]`)], by, {
					page,
					still,
				}),
			later: leave,
			play: () =>
				pressIn(reel.current, `[data-you-slide="${CSS.escape(front)}"] [data-you-play]`) ||
				pressIn(glass.current, "[data-you-play]"),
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
	return (
		<Collie value={collie}>
			<Doings value={doings}>
				<YouFiles value={addresses}>
					{kept?.captain == null ? null : (
						<May captain={kept.captain} onMay={setMay} shown={isAlone ? 0 : Math.min(answeredAt, told.at)} />
					)}
					{onField ? (
						<Ground
							collie={(collieIn(kept?.icon?.name ?? "") ?? collieOf(workspace)).collie}
							doings={doings}
							facts={{ asks: waiting.length > 0, status: self === undefined ? undefined : mark, changedAt }}
							// What they do goes first: it stops while they write, or have a window over it.
							paused={back === "still" || lowBattery || writing || !open}
							onBroke={() => setDraws(false)}
							ref={behind}
							still={still}
							workspace={workspace}
						/>
					) : null}
					<div
						className={styles.reel}
						data-writing={writing ? "" : undefined}
						onScroll={({ currentTarget: { scrollLeft, clientWidth, dataset } }) => {
							// As the pieces go by, the page's time is theirs.
							behind.current?.hold(SLIDES_MS);
							if (clientWidth > 0 && dataset.restoring === undefined)
								arrive(strip[Math.round(scrollLeft / clientWidth)] ?? front);
						}}
						ref={reel}
					>
						{strip.map((id, nth) => {
							const one = id === front ? row : byId.get(id);
							const near = Math.abs(nth - Math.max(0, strip.indexOf(front))) <= 1;
							return (
								// biome-ignore lint/a11y/useKeyWithClickEvents: with the keyboard, its session is among the works and in the Flock tab.
								<article
									aria-label={id === END ? t("going") : (one?.piece.title ?? one?.piece.text)}
									className={styles.slide}
									data-seen={one !== undefined && isSeen(one.piece) ? "" : undefined}
									data-you-slide={id}
									inert={id !== front}
									// A sheep that is seen is opened by a press: a finger that slides makes none.
									onClick={(event) => {
										if (!(event.target instanceof Element) || event.target.closest(PRESSED) !== null) return;
										const found = behind.current?.at(event.clientX, event.clientY);
										const doing = doings.find(({ place }) => place === found?.id);
										if (doing === undefined) return;
										setSheep(doing);
										over.open("sheep");
									}}
									key={id}
									// Of the one in front it is known how tall its words are now (`useShares`).
									style={id === front ? undefined : covers.get(id)}
								>
									{one === undefined ? (
										onField ? null : (
											<Field
												awake={waiting.length > 0 || works.some(goesOn)}
												collie={(collieIn(kept?.icon?.name ?? "") ?? collieOf(workspace)).collie}
												works={works.slice(0, MOST_WORKS)}
											/>
										)
									) : near ? (
										stageOf(one.piece, onField, id === front && isTight)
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
						flockUnread={flockUnread}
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
					<div
						className={styles.foot}
						data-seen={piece !== undefined && isSeen(piece) ? "" : undefined}
						data-writing={writing ? "" : undefined}
						ref={foot}
					>
						{refused === undefined ? null : (
							<div
								className={`${styles.glass} ${styles.refused}`}
								data-glass-tint="field"
								data-you-refused=""
								role="alert"
							>
								{/* Its first lines: a press tells it whole. */}
								<button data-you-refused-detail="" onClick={() => over.open("refused")} type="button">
									<b>{t(refused.how === "say" ? "refused" : "answerRefused")}</b>
									<span>{wordsOfRefused(refused)}</span>
								</button>
								<div className={styles.buttons}>
									<Button data-you-rewrite="" hierarchy="primary" onClick={() => rewrite(refused)}>
										{refused.how === "say" ? t("writeAgain") : t("seeIt")}
									</Button>
									<Button
										data-you-discard=""
										hierarchy="secondary"
										onClick={() => outbox.drop(refused.requestId)}
									>
										{t("discard")}
									</Button>
								</div>
							</div>
						)}
						{/* They pass by: over what is seen, and none of it moves for them. */}
						<div className={styles.passing}>
							{outbox.going.length === 0 ? null : (
								<output
									className={`${styles.glass} ${styles.outbox}`}
									data-glass-tint="field"
									data-you-outbox=""
								>
									{connected ? t("sendingIt", outbox.going.at(-1)!.text || t("noNeed")) : t("sendsLater")}
								</output>
							)}
							{held === undefined ? null : (
								<output className={styles.held} data-you-held="" key={held.says}>
									<i aria-hidden="true" style={{ animationDuration: `${held.ms}ms` }} />
									{held.says}
									<button data-you-undo="" onClick={undo} type="button">
										{t("undo")}
									</button>
								</output>
							)}
						</div>
						<section
							aria-label={piece?.title ?? piece?.text ?? t("going")}
							className={`${styles.glass} ${styles.pane}`}
							data-glass-tint="field"
							data-you-pane={front}
							ref={glass}
						>
							{alone === undefined ? <Marks deck={deck} fresh={fresh} onTurn={turnTo} rows={byId} /> : null}
							<div className={styles.words} data-you-words="" key={front}>
								{wordsOf(front, false)}
							</div>
						</section>
						{may ? (
							<Write
								about={aboutOf(row)}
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
								next.current = () => latest.current.see(one, true);
								sheet.close();
							}}
							reads={reads}
							tab={tab}
						/>
					) : null}
					{sheet.isOpen("detail") && shown !== undefined ? (
						<Detail
							collie={collie}
							onClose={sheet.close}
							onFlock={() => {
								next.current = onFlock;
								sheet.close();
							}}
							workspace={workspace}
							row={byId.get(shown.piece.id) ?? shown}
							talk={talk}
						/>
					) : null}
					{sheet.isOpen("sheep") && sheep !== undefined ? (
						<SheepSheet
							doing={doings.find(({ place }) => place === sheep.place) ?? sheep}
							onClose={sheet.close}
							workspace={workspace}
						/>
					) : null}
					{sheet.isOpen("keys") ? <KeysSheet onClose={sheet.close} /> : null}
					{sheet.isOpen("refused") && refused !== undefined ? (
						<WordsSheet
							onClose={sheet.close}
							title={t(refused.how === "say" ? "refused" : "answerRefused")}
							words={wordsOfRefused(refused)}
						/>
					) : null}
				</YouFiles>
			</Doings>
		</Collie>
	);
}

/**
 * The pieces of the collie's and what it asks by itself, in one order. What is asked no more stays for as long as they are
 * here, answered: it may be the one in front of them.
 */
function useServed(pieces: readonly PieceRow[], asked: readonly Question[]): readonly PieceRow[] {
	const met = useRef<ReadonlyMap<string, PieceRow>>(new Map());
	return useMemo(() => {
		const now = new Map(asked.map((each) => [askedId(each.request), askedPiece(each)]));
		met.current = new Map([...met.current, ...now]);
		if (met.current.size === 0) return pieces;
		const its = [...met.current].map(([id, row]) => (now.has(id) ? row : { ...row, answer: asGiven("") }));
		return inOrder([...its, ...pieces]);
	}, [pieces, asked]);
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

/**
 * A part of its own, as the collie's session is known later: whether whoever looks may write to it. And what it said in
 * the chat with its flock up to `shown` is here too: it is no news to who looks at this one.
 */
function May({
	captain,
	shown,
	onMay,
}: {
	readonly captain: SessionId;
	readonly shown: number;
	readonly onMay: (may: boolean) => void;
}) {
	const agent = useSessionAgent(captain, NO_TICKS);
	const may = agent.kind === "ready" && agent.held.can.send !== undefined;
	useEffect(() => onMay(may), [may, onMay]);
	const { onShown } = useMarkRead(captain);
	useEffect(() => {
		const mark = () => {
			if (shown > 0 && document.visibilityState === "visible") onShown(shown as EpochMs);
		};
		mark();
		document.addEventListener("visibilitychange", mark);
		return () => document.removeEventListener("visibilitychange", mark);
	}, [shown, onShown]);
	return null;
}

/** `is` once it has been so for a moment: what the collie said comes a little before whether it is here. */
function useSteady(is: boolean): boolean {
	const [steady, setSteady] = useState(false);
	useEffect(() => {
		if (!is) return setSteady(false);
		const timer = setTimeout(() => setSteady(true), STEADY_MS);
		return () => clearTimeout(timer);
	}, [is]);
	return is && steady;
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

const LESS_MOTION = "(prefers-reduced-motion: reduce)";
function watchMotion(changed: () => void): () => void {
	const asked = matchMedia(LESS_MOTION);
	asked.addEventListener("change", changed);
	return () => asked.removeEventListener("change", changed);
}
const useStill = (): boolean => useSyncExternalStore(watchMotion, () => matchMedia(LESS_MOTION).matches);
