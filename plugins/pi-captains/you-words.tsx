// What is said of the piece in front, on the glass: what it is to its owner, its words, its buttons, and the last they
// said about it.

import { Button, SegmentedControl } from "@earendil-works/elanor-react";
import { ChevronRightIcon, HistoryIcon, useMessages } from "@earendil-works/pi-roam/v1/web";
import { createContext, type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { plainOrCode } from "./plain.ts";
import styles from "./you.module.css";
import { answeredBy } from "./you-asked.ts";
import { BACKS, type Back } from "./you-back.ts";
import type { Exchange, Piece, PieceRow } from "./you-contract.ts";
import { countOf, type Deck, END } from "./you-deck.ts";
import { STEPS, type Stage, sheepOfWork, stepOf } from "./you-field.tsx";
import { goesOn, MOST_WORKS, type Work, waitingIn } from "./you-flock.ts";
import { youMessages } from "./you-messages.ts";
import { choicesOf, groupOf } from "./you-pieces.ts";
import { Scroll } from "./you-room.tsx";
import { haveShortNames, Picture, SheepFace, Sign } from "./you-stage.tsx";
import type { Voice } from "./you-voice.ts";

export type Acts = {
	readonly turnTo: (id: string) => void;
	readonly choose: (row: PieceRow, choice: string) => void;
	readonly pick: (id: string, at: number) => void;
	readonly later: () => void;
	readonly detail: (row: PieceRow) => void;
	readonly back: () => void;
	/** To the chat with its flock. */
	readonly flock: () => void;
};

/** The letters that press them, for who has a keyboard; hidden from a screen reader, that has the buttons. */
const Key = ({ children }: { readonly children: ReactNode }) => (
	<span aria-hidden="true" className={styles.key}>
		{children}
	</span>
);

/** As many as fit a phone, each wide enough to be seen and pressed. */
const MOST_MARKS = 16;
/** One mark a piece, those around the one in front where there are many. */
export function Marks({
	deck,
	rows,
	fresh,
	onTurn,
}: {
	readonly deck: Deck;
	readonly rows: ReadonlyMap<string, PieceRow>;
	/** The one that just came. */
	readonly fresh: string | undefined;
	readonly onTurn: (id: string) => void;
}) {
	const { t } = useMessages(youMessages);
	const front = deck.ids.indexOf(deck.front);
	const from = Math.max(0, Math.min(front - Math.floor(MOST_MARKS / 2), deck.ids.length - MOST_MARKS));
	return (
		<nav aria-label={t("pieces")} className={styles.marks}>
			{deck.ids.slice(from, from + MOST_MARKS).map((id, nth) => {
				const at = from + nth;
				const row = rows.get(id);
				return (
					<button
						aria-current={at === front}
						aria-label={id === END ? t("going") : (row?.piece.title ?? row?.piece.text ?? "")}
						data-asks={row !== undefined && groupOf(row) === "waits" ? "" : undefined}
						data-fresh={id === fresh ? "" : undefined}
						data-past={at < front ? "" : undefined}
						data-you-mark={id}
						key={id}
						onClick={() => onTurn(id)}
						type="button"
					>
						<i />
					</button>
				);
			})}
		</nav>
	);
}

export function Words({
	row,
	deck,
	rows,
	at,
	voice,
	talk,
	collie,
	may,
	alone,
	acts,
	seen,
}: {
	readonly row: PieceRow;
	readonly deck: Deck;
	readonly rows: ReadonlyMap<string, PieceRow>;
	readonly at: number;
	readonly voice: Voice;
	readonly talk: Exchange | undefined;
	readonly collie: Mood;
	/** Whether whoever looks may answer. */
	readonly may: boolean;
	/** Shown by itself, from among the old ones: when it is from. */
	readonly alone: string | undefined;
	readonly acts: Acts;
	/** What is seen of the piece, where there is no room for it over its words. */
	readonly seen: ReactNode;
}) {
	const { t } = useMessages(youMessages);
	const { piece, answer } = row;
	const group = groupOf(row);
	const count = countOf(deck, rows, piece.id);
	const what =
		alone ??
		(answer !== null
			? t("answered")
			: `${row.later && group === "waits" ? t("laterOn") : group === "waits" ? t("waits") : group === "trouble" ? t("trouble") : t("look")}${count.of > 1 ? ` · ${t("of", count.at, count.of)}` : ""}`);
	const title = piece.title ?? piece.text ?? "";
	const last = title.lastIndexOf(" ") + 1;
	const more = piece.title === undefined ? undefined : piece.text;
	const choices = <Choices acts={acts} at={at} may={may} row={row} />;
	// Of pictures one is picked, with one button.
	const answers = piece.kind === "choice" ? [] : choicesOf(piece);
	const isStanding = answers.length <= 3 && answers.every((choice) => choice.length <= LONGEST);
	const pair = useRef<HTMLButtonElement>(null);
	const said = talk === undefined ? undefined : `${talk.id} ${talk.reply === null ? "" : talk.reply.at}`;
	const wasSaid = useRef(said);
	// What was just said, or answered, is what they wait to see: it may be further down than there is room for.
	useLayoutEffect(() => {
		if (said === wasSaid.current) return;
		wasSaid.current = said;
		const room = pair.current?.closest("[data-you-scroll]");
		const from = pair.current?.querySelector<HTMLElement>("[data-you-reply]") ?? pair.current;
		if (room != null && from != null) room.scrollTop = from.offsetTop;
	}, [said]);
	return (
		<>
			<div className={styles.kind}>
				<span data-asks={alone === undefined && (group === "waits" || group === "trouble") ? "" : undefined}>
					{what}
				</span>
				{alone !== undefined ? (
					<Button data-you-back="" hierarchy="tertiary" onClick={acts.back}>
						{t("back")}
					</Button>
				) : group === "waits" && may ? (
					<Button data-you-later="" hierarchy="tertiary" onClick={acts.later}>
						<HistoryIcon />
						{t("later")}
						<Key>D</Key>
					</Button>
				) : null}
			</div>
			<Scroll className={styles.says}>
				<button
					aria-label={t("see", title)}
					className={styles.title}
					data-long={title.length > 60 ? "" : undefined}
					data-you-detail=""
					onClick={() => acts.detail(row)}
					type="button"
				>
					<h2>
						{title.slice(0, last)}
						{/* Its sign never stands in a line alone. */}
						<span>
							{title.slice(last)}
							<ChevronRightIcon />
						</span>
					</h2>
				</button>
				{seen === undefined ? null : (
					<div className={styles.within} data-kind={piece.kind} data-you-within="">
						{seen}
					</div>
				)}
				{piece.kind === "audio" ? (
					<p className={styles.sentence} data-you-sentence="">
						{voice.sentences[voice.at] ?? ""}
					</p>
				) : more === undefined ? null : (
					<p data-asked={answeredBy(piece) === undefined ? undefined : ""}>{more}</p>
				)}
				{/* Its picture has the place where it would stand. */}
				{piece.value === undefined || piece.files === undefined ? null : (
					<p className={styles.value} data-you-value="">
						<b>{piece.value}</b>
					</p>
				)}
				{piece.kind === "compare" && !haveShortNames(piece) ? (
					<p>
						<b>{t("before")}</b> {piece.files?.[0]?.label ?? ""}
						<br />
						<b>{t("now")}</b> {piece.files?.[1]?.label ?? ""}
					</p>
				) : null}
				<Pictures acts={acts} at={at} may={may} row={row} />
				{isStanding ? null : choices}
				<Stamp row={row} />
				{piece.also === undefined ? null : (
					<button className={styles.pair} data-you-also="" onClick={() => acts.detail(row)} type="button">
						<span>
							<b>{t("also")}</b> {plainOrCode(piece.also)}
						</span>
					</button>
				)}
				{talk === undefined ? null : (
					<button
						className={styles.pair}
						data-you-pair=""
						onClick={() => acts.detail(row)}
						ref={pair}
						type="button"
					>
						<Pair collie={collie} said={talk} />
					</button>
				)}
			</Scroll>
			{isStanding ? choices : null}
		</>
	);
}

/** What the collie does now: `failed`, its last run did, so it answers nothing until it is written to again. */
export type Mood = "busy" | "failed" | "idle";
/** For what is drawn deep in a window. */
export const Collie = createContext<Mood>("idle");
/** Where something said with no answer yet is. */
export const standsAs = ({ sent }: Exchange, collie: Mood) =>
	!sent ? "sending" : collie === "failed" ? "couldNot" : collie === "busy" ? "busy" : "willRead";

/** What one said and what the other answered, or where that is. */
export function Pair({ said, collie }: { readonly said: Exchange; readonly collie: Mood }) {
	const { t } = useMessages(youMessages);
	const reply = said.reply?.piece;
	const answer =
		reply === undefined ? t(standsAs(said, collie)) : [reply.title, reply.text].filter(Boolean).join(". ");
	return (
		<>
			<span>
				<b>{t("me")}</b> {said.text === "" ? t("told", "") : said.text}
			</span>
			<span data-waits={reply === undefined ? "" : undefined} data-you-reply={reply === undefined ? undefined : ""}>
				<Sign d="M6 5v7h11M13 8l4 4-4 4" /> {answer}
			</span>
		</>
	);
}

type Of = { readonly row: PieceRow; readonly at: number; readonly may: boolean; readonly acts: Acts };

/** What it was answered. */
function Stamp({ row: { piece, answer } }: Pick<Of, "row">) {
	const { t } = useMessages(youMessages);
	if (answer === null) return null;
	return answeredBy(piece) !== undefined && answer.what === "" ? (
		<p className={styles.stamp} data-you-answer="">
			{t("noLonger")}
		</p>
	) : (
		<p className={styles.stamp} data-you-answer={answer.what}>
			<Sign d="M5 12.5 10 17.5 19.5 7" />
			<span>{t("told", answer.what)}</span>
		</p>
	);
}

/** Its pictures, where there are some to go through. */
function Pictures({ row: { piece, answer }, at, may, acts }: Of) {
	const isChoice = piece.kind === "choice";
	if (answer !== null || !(isChoice || (piece.kind === "images" && (piece.files?.length ?? 0) > 1))) return null;
	return <Thumbs at={at} isSaid={isChoice && may} onPick={(nth) => acts.pick(piece.id, nth)} piece={piece} />;
}

/** The longest answer that has a place of its own on the card: more than any a collie writes. Pi's may be of any length. */
const LONGEST = 48;

/** What can be done about it. */
function Choices({ row, at, may, acts }: Of) {
	const { t } = useMessages(youMessages);
	const { piece, answer } = row;
	const { kind, files = [], actions = [], url } = piece;
	const by = answeredBy(piece);
	if (answer !== null) return null;
	if (url !== undefined)
		return (
			<div className={styles.buttons}>
				<Button
					data-you-choice="open"
					hierarchy="primary"
					// Another's page: it is told nothing of this one, nor can it reach it.
					onClick={() => window.open(url, "_blank", "noopener,noreferrer")}
				>
					{actions[0] ?? t("open")}
					<Key>1</Key>
				</Button>
			</div>
		);
	if (!may) return null;
	if (kind === "choice") {
		const name = files[at]?.label ?? "";
		return (
			<div className={styles.buttons}>
				<Button data-you-choice={name} hierarchy="primary" onClick={() => acts.choose(row, name)}>
					{t("pickIt", name)}
					<Key>1</Key>
				</Button>
			</div>
		);
	}
	const choices = choicesOf(piece);
	if (choices.length === 0 && by === undefined) return null;
	return (
		<div className={styles.buttons} data-many={choices.length > 3 ? "" : undefined}>
			{by === "flock" ? (
				<Button data-you-choice="flock" hierarchy="primary" onClick={acts.flock}>
					{t("answerInFlock")}
					<Key>1</Key>
				</Button>
			) : null}
			{choices.map((choice, nth) => (
				<Button
					data-you-choice={choice}
					hierarchy={nth === 0 ? "primary" : "secondary"}
					key={choice}
					onClick={() => acts.choose(row, choice)}
				>
					{choice}
					<Key>{nth + 1}</Key>
				</Button>
			))}
			{by === undefined ? null : (
				<Button data-you-dismiss="" hierarchy="tertiary" onClick={() => acts.choose(row, "")}>
					{t("noNeed")}
				</Button>
			)}
		</div>
	);
}

/** Whether each name has room under its picture: in two lines, with no word broken. */
const haveRoom = (row: HTMLElement) =>
	[...row.querySelectorAll<HTMLElement>("[data-you-name]")].every(
		(name) =>
			name.scrollWidth <= name.clientWidth &&
			name.offsetHeight < Number.parseFloat(getComputedStyle(name).lineHeight) * 2.5,
	);

/** The pictures to go through, each with its name; where one has no room for its own, only that of the one looked at. */
function Thumbs({
	piece: { files = [], pick },
	at,
	isSaid,
	onPick,
}: {
	readonly piece: Piece;
	readonly at: number;
	/** The name of the one looked at is in the button under them. */
	readonly isSaid: boolean;
	readonly onPick: (nth: number) => void;
}) {
	const { t } = useMessages(youMessages);
	const row = useRef<HTMLDivElement>(null);
	const [named, setNamed] = useState(true);
	const names = files.map(({ label }) => label).join("\n");
	// biome-ignore lint/correctness/useExhaustiveDependencies: `names`: others have another room.
	useLayoutEffect(() => {
		const box = row.current;
		if (box === null) return;
		const measure = () => setNamed(haveRoom(box));
		measure();
		const sized = new ResizeObserver(measure);
		sized.observe(box);
		return () => sized.disconnect();
	}, [names]);
	const label = files[at]?.label;
	return (
		<>
			<div className={styles.thumbs} data-you-named={named ? "" : undefined} ref={row}>
				{files.map((file, nth) => {
					const name = file.label ?? t("picture", nth + 1, files.length);
					return (
						<button
							aria-label={pick === nth + 1 ? `${name}. ${t("mine")}` : name}
							aria-pressed={nth === at}
							data-you-thumb={nth}
							// biome-ignore lint/suspicious/noArrayIndexKey: a picture is its place among them.
							key={nth}
							onClick={() => onPick(nth)}
							type="button"
						>
							<span className={styles.thumb}>
								<Picture file={file} name="" />
							</span>
							{file.label === undefined ? null : <span data-you-name="">{file.label}</span>}
						</button>
					);
				})}
			</div>
			{named || isSaid || label === undefined ? null : <p className={styles.name}>{label}</p>}
		</>
	);
}

/** Nothing left to go through: how everything goes. */
export function Calm({
	waiting,
	works,
	ever,
	flockUnread,
	onSee,
	onWork,
	onFlock,
	back,
	draws,
	onBack,
}: {
	readonly waiting: number;
	readonly works: readonly Work[];
	/** Whether it ever showed something. */
	readonly ever: boolean;
	/** The collie said something in the chat with its flock that they didn't read. */
	readonly flockUnread: boolean;
	readonly onSee: () => void;
	readonly onFlock: () => void;
	/** What is behind it all. What moves by itself has to have a way to be stopped. */
	readonly back: Back;
	/** Whether the field can be drawn: where it can't, what is left of it is its grass, still. */
	readonly draws: boolean;
	readonly onBack: (back: Back) => void;
	readonly onWork: (work: Work) => void;
}) {
	const { t } = useMessages(youMessages);
	const going = works.filter(goesOn).length;
	// A session may wait for them with nothing shown of it: it is never said that nothing does.
	const asking = waitingIn(works);
	const isQuiet = waiting === 0 && asking.all === 0 && !flockUnread;
	return (
		<>
			<div className={styles.title} data-you-calm={waiting + asking.all}>
				<h2>
					{waiting > 0
						? t("left", waiting)
						: asking.asks > 0
							? t("flockWaits", asking.asks)
							: asking.all > 0
								? t("flockLeft")
								: flockUnread
									? t("flockUnread")
									: t("nothing")}
				</h2>
			</div>
			{waiting > 0 ? (
				<div className={styles.buttons}>
					<Button data-you-choice="see" hierarchy="primary" onClick={onSee}>
						{t("seeThem", waiting)}
						<Key>1</Key>
					</Button>
				</div>
			) : flockUnread && asking.all === 0 ? (
				<div className={styles.buttons}>
					<Button data-you-choice="flock" hierarchy="primary" onClick={onFlock}>
						{t("seeFlock")}
						<Key>1</Key>
					</Button>
				</div>
			) : null}
			{works.length === 0 && !isQuiet ? null : (
				<Scroll className={styles.says}>
					{isQuiet ? <p>{going > 0 ? t("goesOn", going) : ever ? t("quiet") : t("firstTime")}</p> : null}
					{works.length === 0 ? null : (
						<div className={styles.works}>
							{works.slice(0, MOST_WORKS).map((work) => (
								<WorkItem key={work.id} onPress={() => onWork(work)} work={work} />
							))}
						</div>
					)}
				</Scroll>
			)}
			<div className={styles.backs}>
				<span>{t("back_")}</span>
				<SegmentedControl.Root<Back>
					aria-label={t("back_")}
					density="compact"
					onValueChange={([next]) => next !== undefined && onBack(next)}
					value={[!draws && back === "live" ? "still" : back]}
				>
					{BACKS.filter((each) => draws || each !== "live").map((each) => (
						<SegmentedControl.Item data-you-back-is={each} key={each} value={each}>
							{t(`back_${each}`)}
						</SegmentedControl.Item>
					))}
				</SegmentedControl.Root>
			</div>
		</>
	);
}

function WorkItem({ work, onPress }: { readonly work: Work; readonly onPress: () => void }) {
	const { t } = useMessages(youMessages);
	const stage = work.row?.piece.stage;
	const sheep = sheepOfWork(work);
	return (
		<button data-sheep-of={sheep} data-you-work={work.id} onClick={onPress} type="button">
			<SheepFace look={sheep} />
			<b>{work.name}</b>
			<span>
				{work.doing === undefined
					? stage === undefined
						? ""
						: t("stage", stage)
					: [work.doing.says, work.doing.why].filter(Boolean).join(": ")}
			</span>
			{stage === undefined ? null : <Steps stage={stage} />}
		</button>
	);
}

export function Steps({ stage }: { readonly stage: Stage }) {
	return (
		<span aria-hidden="true" className={styles.steps} data-stuck={stage === "stuck" ? "" : undefined}>
			{STEPS.map((step, at) => (
				<i data-on={at <= stepOf(stage) ? "" : undefined} key={step} />
			))}
		</span>
	);
}
