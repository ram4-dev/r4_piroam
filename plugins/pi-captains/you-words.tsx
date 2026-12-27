// What is said of the piece in front, on the glass: what it is to its owner, its words, its buttons, and the last they
// said about it.

import { Button } from "@earendil-works/elanor-react";
import { ChevronRightIcon, HistoryIcon, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { ReactNode } from "react";
import styles from "./you.module.css";
import type { Exchange, PieceRow } from "./you-contract.ts";
import { countOf, type Deck, END } from "./you-deck.ts";
import { STEPS, type Stage, sheepOfWork, stepOf } from "./you-field.tsx";
import { goesOn, MOST_WORKS, type Work, waitingIn } from "./you-flock.ts";
import { youMessages } from "./you-messages.ts";
import { choicesOf, groupOf } from "./you-pieces.ts";
import { Picture, SheepFace, Sign } from "./you-stage.tsx";
import type { Voice } from "./you-voice.ts";

export type Acts = {
	readonly turnTo: (id: string) => void;
	readonly choose: (row: PieceRow, choice: string) => void;
	readonly pick: (id: string, at: number) => void;
	readonly later: () => void;
	readonly detail: (row: PieceRow) => void;
	readonly back: () => void;
};

/** The letters that press them, for who has a keyboard; hidden from a screen reader, that has the buttons. */
const Key = ({ children }: { readonly children: ReactNode }) => (
	<span aria-hidden="true" className={styles.key}>
		{children}
	</span>
);

/** One mark a piece, as many as there are to go through, and the one in front. */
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
	return (
		<nav aria-label={t("pieces")} className={styles.marks}>
			{deck.ids.map((id, at) => {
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
	busy,
	may,
	alone,
	acts,
}: {
	readonly row: PieceRow;
	readonly deck: Deck;
	readonly rows: ReadonlyMap<string, PieceRow>;
	readonly at: number;
	readonly voice: Voice;
	readonly talk: Exchange | undefined;
	readonly busy: boolean;
	/** Whether whoever looks may answer. */
	readonly may: boolean;
	/** Shown by itself, from among the old ones: when it is from. */
	readonly alone: string | undefined;
	readonly acts: Acts;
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
			{piece.kind === "audio" ? (
				<p className={styles.sentence} data-you-sentence="">
					{voice.sentences[voice.at] ?? ""}
				</p>
			) : more === undefined ? null : (
				<p>{more}</p>
			)}
			<Buttons acts={acts} at={at} may={may} row={row} />
			{talk === undefined ? null : (
				<button className={styles.pair} data-you-pair="" onClick={() => acts.detail(row)} type="button">
					<Pair busy={busy} said={talk} />
				</button>
			)}
		</>
	);
}

/** What one said and what the other answered, or where that is. */
export function Pair({ said, busy }: { readonly said: Exchange; readonly busy: boolean }) {
	const { t } = useMessages(youMessages);
	const reply = said.reply?.piece;
	const answer =
		reply === undefined
			? t(!said.sent ? "sending" : busy ? "busy" : "willRead")
			: [reply.title, reply.text].filter(Boolean).join(". ");
	return (
		<>
			<span>
				<b>{t("me")}</b> {said.text === "" ? t("told", "") : said.text}
			</span>
			<span data-waits={reply === undefined ? "" : undefined}>
				<Sign d="M6 5v7h11M13 8l4 4-4 4" /> {answer}
			</span>
		</>
	);
}

function Buttons({
	row,
	at,
	may,
	acts,
}: {
	readonly row: PieceRow;
	readonly at: number;
	readonly may: boolean;
	readonly acts: Acts;
}) {
	const { t } = useMessages(youMessages);
	const { piece, answer } = row;
	const { kind, files = [], actions = [], url } = piece;
	if (answer !== null)
		return (
			<p className={styles.stamp} data-you-answer={answer.what}>
				<Sign d="M5 12.5 10 17.5 19.5 7" />
				{t("told", answer.what)}
			</p>
		);
	const thumbs =
		(kind === "images" && files.length > 1) || kind === "choice" ? (
			<div className={styles.thumbs}>
				{files.map((file, nth) => {
					const name = file.label ?? t("picture", nth + 1, files.length);
					return (
						<button
							aria-label={piece.pick === nth + 1 ? `${name}. ${t("mine")}` : name}
							aria-pressed={nth === at}
							data-you-thumb={nth}
							// biome-ignore lint/suspicious/noArrayIndexKey: a picture is its place among them.
							key={nth}
							onClick={() => acts.pick(piece.id, nth)}
							type="button"
						>
							<span className={styles.thumb}>
								<Picture file={file} name="" />
							</span>
							{file.label === undefined ? null : <span>{file.label}</span>}
						</button>
					);
				})}
			</div>
		) : null;
	if (kind === "choice") {
		const name = files[at]?.label ?? "";
		return (
			<>
				{thumbs}
				{may ? (
					<div className={styles.buttons}>
						<Button data-you-choice={name} hierarchy="primary" onClick={() => acts.choose(row, name)}>
							{t("pickIt", name)}
							<Key>1</Key>
						</Button>
					</div>
				) : null}
			</>
		);
	}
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
	const choices = choicesOf(piece);
	if (choices.length === 0 || !may) return thumbs;
	return (
		<div className={styles.buttons}>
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
		</div>
	);
}

/** Nothing left to go through: how everything goes. */
export function Calm({
	waiting,
	works,
	ever,
	onSee,
	onWork,
}: {
	readonly waiting: number;
	readonly works: readonly Work[];
	/** Whether it ever showed something. */
	readonly ever: boolean;
	readonly onSee: () => void;
	readonly onWork: (work: Work) => void;
}) {
	const { t } = useMessages(youMessages);
	const going = works.filter(goesOn).length;
	// A session may wait for them with nothing shown of it: it is never said that nothing does.
	const asking = waitingIn(works);
	return (
		<>
			<div className={styles.title} data-you-calm={waiting + asking}>
				<h2>{waiting > 0 ? t("left", waiting) : asking > 0 ? t("flockWaits", asking) : t("nothing")}</h2>
			</div>
			{waiting > 0 ? (
				<div className={styles.buttons}>
					<Button data-you-choice="see" hierarchy="primary" onClick={onSee}>
						{t("seeThem", waiting)}
						<Key>1</Key>
					</Button>
				</div>
			) : asking > 0 ? null : (
				<p>{going > 0 ? t("goesOn", going) : ever ? t("quiet") : t("firstTime")}</p>
			)}
			{works.length === 0 ? null : (
				<div className={styles.works}>
					{works.slice(0, MOST_WORKS).map((work) => (
						<WorkItem key={work.id} onPress={() => onWork(work)} work={work} />
					))}
				</div>
			)}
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
			<span>{work.doing?.says ?? (stage === undefined ? "" : t("stage", stage))}</span>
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
