// All a collie showed its owner and all they said to each other, newest first and by day, with one search for both; and
// the detail of one piece: what was said of it, and what is behind it.

import { Button } from "@earendil-works/elanor-react";
import { type Context, formatTime, sessionOf, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { ErrorLine, SearchField, SheetFrame, useAction, useLinks, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, use, useEffect, useMemo, useState } from "react";
import { Prose } from "./issue-parts.tsx";
import { plainOrCode } from "./plain.ts";
import { useLogbook } from "./use-logbook.ts";
import styles from "./you.module.css";
import { ALSO_MAX, type Exchange, type Piece, type PieceRow } from "./you-contract.ts";
import { emsOf } from "./you-fit.ts";
import { type Doing, Doings, doingOf, lookOf } from "./you-flock.ts";
import { youMessages } from "./you-messages.ts";
import { CHAT, groupOf } from "./you-pieces.ts";
import { Picture, SheepFace, toneOf } from "./you-stage.tsx";
import { Collie, type Mood, Pair, Steps, standsAs } from "./you-words.tsx";

export type Page<T> = { readonly rows: readonly T[]; readonly before?: string | undefined };
type Past = { readonly before?: string; readonly words?: string };
type Read<T> = (past: Past, ctx: Context) => Promise<Page<T>>;
export type Reads = { readonly pieces: Read<PieceRow>; readonly talk: Read<Exchange> };
export type Tab = "pieces" | "talk";

/** Typing rests this long before it is searched. */
const REST_MS = 220;

/** The rows of `read` with `words`, a page at a time. */
function usePast<T>(read: Read<T>, words: string) {
	const action = useAction();
	const [known, setKnown] = useState<{ words: string; rows: readonly T[]; before: string | undefined }>();
	// biome-ignore lint/correctness/useExhaustiveDependencies: another search is another list; the rest is stable.
	useEffect(() => {
		let old = false;
		const timer = setTimeout(
			() => {
				void action
					.overlap((ctx) => read(words === "" ? {} : { words }, ctx))
					.then((got) => {
						if (!old && got.kind === "done") setKnown({ words, rows: got.value.rows, before: got.value.before });
					});
			},
			known === undefined ? 0 : REST_MS,
		);
		return () => {
			old = true;
			clearTimeout(timer);
		};
	}, [words]);
	const more = async () => {
		if (known?.before === undefined) return;
		const { before } = known;
		const got = await action.run((ctx) =>
			read({ before, ...(known.words === "" ? {} : { words: known.words }) }, ctx),
		);
		if (got.kind !== "done") return;
		setKnown((now) =>
			now?.before === before ? { ...now, rows: [...now.rows, ...got.value.rows], before: got.value.before } : now,
		);
	};
	return { rows: known?.rows, more: known?.before === undefined ? undefined : more, error: action.error };
}

const dayOf = (at: number) => new Date(at).toDateString();

export function Everything({
	tab: first,
	reads,
	face,
	onSee,
	onClose,
}: {
	readonly tab: Tab;
	readonly reads: Reads;
	/** The collie's, for what is about no piece. */
	readonly face: ReactNode;
	readonly onSee: (row: PieceRow) => void;
	readonly onClose: () => void;
}) {
	const { t } = useMessages(youMessages);
	const [tab, setTab] = useState(first);
	const [words, setWords] = useState("");
	const sought = words.trim();
	return (
		<SheetFrame onClose={onClose} title={t(tab === "pieces" ? "shown" : "talked")}>
			<div className={styles.book} data-you-book={tab}>
				<SearchField onChange={setWords} placeholder={t("search")} value={words} />
				<div className={styles.tabs} role="tablist">
					{(["pieces", "talk"] as const).map((each) => (
						<button
							aria-selected={each === tab}
							data-you-tab={each}
							key={each}
							onClick={() => setTab(each)}
							role="tab"
							type="button"
						>
							{t(each === "pieces" ? "shown" : "talked")}
						</button>
					))}
				</div>
				{tab === "pieces" ? (
					<Pieces key="pieces" onSee={onSee} read={reads.pieces} words={sought} />
				) : (
					<Talk face={face} key="talk" onSee={onSee} reads={reads} words={sought} />
				)}
			</div>
		</SheetFrame>
	);
}

function Days<T>({
	rows,
	at,
	children,
}: {
	readonly rows: readonly T[];
	readonly at: (row: T) => number;
	readonly children: (row: T) => ReactNode;
}) {
	const { t } = useMessages(youMessages);
	const days = [...new Set(rows.map((row) => dayOf(at(row))))];
	const [today, yesterday] = [dayOf(Date.now()), dayOf(Date.now() - 86_400_000)];
	return days.map((day) => {
		const own = rows.filter((row) => dayOf(at(row)) === day);
		const name =
			day === today
				? t("today")
				: day === yesterday
					? t("yesterday")
					: formatTime(at(own[0]!), { weekday: "long", day: "numeric", month: "long" });
		return (
			<section key={day}>
				<h3 className={styles.day}>{name}</h3>
				<ul className={styles.list}>{own.map(children)}</ul>
			</section>
		);
	});
}

function Pieces({
	read,
	words,
	onSee,
}: {
	readonly read: Reads["pieces"];
	readonly words: string;
	readonly onSee: (row: PieceRow) => void;
}) {
	const { t } = useMessages(youMessages);
	const { rows, more, error } = usePast(read, words);
	const waiting = rows?.filter((row) => groupOf(row) === "waits") ?? [];
	const rest = rows?.filter((row) => groupOf(row) !== "waits") ?? [];
	const line = (row: PieceRow) => <PieceLine key={row.piece.id} onPress={() => onSee(row)} row={row} />;
	return (
		<>
			<ErrorLine text={error} />
			{waiting.length === 0 ? null : (
				<section>
					<h3 className={styles.day}>{t("waiting")}</h3>
					<ul className={styles.list}>{waiting.map(line)}</ul>
				</section>
			)}
			<Days at={(row) => row.changedAt} rows={rest}>
				{line}
			</Days>
			<Foot empty={rows?.length === 0 ? t(words === "" ? "noneShown" : "noneFound") : undefined} more={more} />
		</>
	);
}

function Foot({ empty, more }: { readonly empty: string | undefined; readonly more: (() => void) | undefined }) {
	const { t } = useMessages(youMessages);
	if (empty !== undefined) return <p className={styles.none}>{empty}</p>;
	return more === undefined ? null : (
		<Button data-you-more="" hierarchy="tertiary" onClick={more}>
			{t("more")}
		</Button>
	);
}

function PieceLine({ row, onPress }: { readonly row: PieceRow; readonly onPress: () => void }) {
	const { t } = useMessages(youMessages);
	const { piece, answer, changedAt } = row;
	const says = answer !== null ? t("told", answer.what) : piece.title === undefined ? undefined : piece.text;
	return (
		<li>
			<button data-you-line={piece.id} onClick={onPress} type="button">
				<Mini piece={piece} />
				<b>{piece.title ?? piece.text}</b>
				{says === undefined ? null : <span>{says}</span>}
				<time>{formatTime(changedAt)}</time>
			</button>
		</li>
	);
}

/** The longest number a thumb has room for; of a longer one, a sign of it. */
const MINI_EMS = 3.5;
/** A piece as large as a thumb. */
function Mini({ piece }: { readonly piece: Piece }) {
	const doing = doingOf(piece.session, use(Doings));
	const file = piece.files?.at(piece.kind === "compare" ? 1 : (piece.pick ?? 1) - 1);
	return (
		<span aria-hidden="true" className={styles.mini} data-tone={toneOf(piece, 0)}>
			{file !== undefined && piece.kind !== "video" ? (
				<Picture file={file} name="" />
			) : piece.kind === "number" && emsOf(piece.value ?? "") <= MINI_EMS ? (
				piece.value
			) : piece.kind === "job" ? (
				<SheepFace look={doing?.sheep ?? lookOf(piece.stage ?? "idea")} />
			) : piece.kind === "trouble" ? (
				<SheepFace look="negra" />
			) : (
				<svg aria-hidden="true" fill="currentColor" height="22" viewBox="0 0 24 24" width="22">
					<path
						d={
							piece.kind === "video" || piece.kind === "audio"
								? "M8 5.5 18.5 12 8 18.5Z"
								: piece.kind === "number"
									? "M5 13h3.5v6H5zM10.3 9h3.5v10h-3.5zM15.5 5H19v14h-3.5z"
									: "M4.5 6.5h15v10h-8L7 20v-3.5H4.5Z"
						}
					/>
				</svg>
			)}
		</span>
	);
}

function Talk({
	reads,
	words,
	face,
	onSee,
}: {
	readonly reads: Reads;
	readonly words: string;
	readonly face: ReactNode;
	readonly onSee: (row: PieceRow) => void;
}) {
	const { t } = useMessages(youMessages);
	const { rows, more, error } = usePast(reads.talk, words);
	return (
		<>
			<ErrorLine text={error} />
			<Days at={(said) => said.at} rows={rows ?? []}>
				{(said) => <TalkLine face={face} key={said.id} onSee={onSee} reads={reads} said={said} />}
			</Days>
			<Foot empty={rows?.length === 0 ? t(words === "" ? "noneSaid" : "noneFound") : undefined} more={more} />
		</>
	);
}

function TalkLine({
	said,
	reads,
	face,
	onSee,
}: {
	readonly said: Exchange;
	readonly reads: Reads;
	readonly face: ReactNode;
	readonly onSee: (row: PieceRow) => void;
}) {
	const { t } = useMessages(youMessages);
	const action = useAction();
	const collie = use(Collie);
	const answer = said.reply?.piece;
	// The piece as it is now, wherever it is by now: by its title, which the exchange keeps.
	const see = async () => {
		const got = await action.run(async (ctx) => {
			for (let past: Past = { words: said.title }; ; ) {
				const page = await reads.pieces(past, ctx);
				const found = page.rows.find(({ piece }) => piece.id === said.piece);
				if (found !== undefined || page.before === undefined) return found;
				past = { words: said.title, before: page.before };
			}
		});
		if (got.kind === "done" && got.value !== undefined) onSee(got.value);
	};
	const general = said.piece === CHAT;
	return (
		<li data-you-said={said.id}>
			<button disabled={general} onClick={see} type="button">
				<span className={styles.mini} data-tone="lilac">
					{face}
				</span>
				{general ? null : <small>{said.title}</small>}
				{said.how === "also" ? (
					<b data-you-also-said="">
						{/* With no piece to open, it is whole here. */}
						{t("also")} {general ? plainOrCode(said.text, ALSO_MAX) : plainOrCode(said.text)}
					</b>
				) : (
					<>
						<b>{said.how === "answer" ? t("told", said.text) : said.text}</b>
						<span>
							{answer === undefined
								? t(standsAs(said, collie))
								: [answer.title, answer.text].filter(Boolean).join(". ")}
						</span>
					</>
				)}
				<time>{formatTime(said.at)}</time>
			</button>
		</li>
	);
}

const REPORTS = ["book"] as const;
/** The session a piece is of: what it does now, its newest report, and the way to it. */
function Maker({ doing, workspace }: { readonly doing: Doing; readonly workspace: WorkspaceId }) {
	const { t } = useMessages(youMessages);
	const links = useLinks();
	const logbook = useLogbook(workspace, REPORTS);
	const reports = logbook.kind === "ready" ? logbook.held.data.book.reports : [];
	const text = reports.findLast((each) => each.session === sessionOf(doing.place))?.text ?? "";
	return (
		<div className={styles.sheet} data-you-report="">
			<b>
				{doing.name} · {doing.says}
			</b>
			{text === "" ? null : <Prose text={text} />}
			<Button
				data-you-session=""
				hierarchy="secondary"
				onClick={() => links.open({ kind: "workspace", workspace: doing.place })}
			>
				{t("openSession")}
			</Button>
		</div>
	);
}

/** What is behind a piece: its words whole, what they said of it, and the newest report of the session that made it. */
export function Detail({
	row,
	talk,
	workspace,
	collie,
	onFlock,
	onClose,
}: {
	readonly row: PieceRow;
	/** The newest first. */
	readonly talk: readonly Exchange[];
	readonly workspace: WorkspaceId;
	readonly collie: Mood;
	readonly onFlock: () => void;
	readonly onClose: () => void;
}) {
	const { t } = useMessages(youMessages);
	const { piece, answer } = row;
	const doing = doingOf(piece.session, use(Doings));
	const said = useMemo(
		() => talk.filter((each) => each.piece === piece.id && each.how === "say").toReversed(),
		[talk, piece.id],
	);
	const older = talk.filter(
		({ piece: about, how, text }) => about === piece.id && how === "also" && !piece.also?.includes(text),
	);
	const besides = [...(piece.also === undefined ? [] : [piece.also]), ...older.map(({ text }) => text)];
	const nothing =
		besides.length === 0 && said.length === 0 && doing === undefined && piece.report === undefined && answer === null;
	return (
		<SheetFrame onClose={onClose} title={piece.title ?? t("you")}>
			<div className={styles.book} data-you-detail-of={piece.id}>
				{piece.text === undefined ? null : <p>{piece.text}</p>}
				{piece.stage === undefined ? null : (
					<p className={styles.stage}>
						{t("stage", piece.stage)}
						<Steps stage={piece.stage} />
					</p>
				)}
				{answer === null ? null : <p className={styles.stamp}>{t("told", answer.what)}</p>}
				{besides.map((text) => (
					<div className={styles.sheet} data-you-besides="" key={text}>
						<b>{t("also")}</b>
						<Prose text={text} />
					</div>
				))}
				{said.map((each) => (
					<div className={`${styles.sheet} ${styles.pair}`} key={each.id}>
						<Pair collie={collie} said={each} />
					</div>
				))}
				{piece.report === undefined ? null : (
					<div className={styles.sheet}>
						<b>{t("where")}</b>
						<p>{piece.report}</p>
					</div>
				)}
				{doing === undefined ? null : <Maker doing={doing} workspace={workspace} />}
				{nothing ? <p>{t("noDetail")}</p> : null}
				<Button data-you-to-flock="" hierarchy="tertiary" onClick={onFlock}>
					{t("inFlock")}
				</Button>
			</div>
		</SheetFrame>
	);
}

/** A session of the flock, pressed in the field: what it does, its newest report, and the way to it. */
export function SheepSheet({
	doing,
	workspace,
	onClose,
}: {
	readonly doing: Doing;
	readonly workspace: WorkspaceId;
	readonly onClose: () => void;
}) {
	return (
		<SheetFrame onClose={onClose} title={doing.name}>
			<div className={styles.book} data-you-sheep={doing.place}>
				<SheepFace look={doing.sheep} />
				{doing.why === undefined ? null : <p>{doing.why}</p>}
				<Maker doing={doing} workspace={workspace} />
			</div>
		</SheetFrame>
	);
}

/** What each key does. */
export function KeysSheet({ onClose }: { readonly onClose: () => void }) {
	const { t } = useMessages(youMessages);
	const all = [
		["← →", "keyTurn"],
		["1 2 3", "keyChoice"],
		["D", "keyLater"],
		["↑", "keyDetail"],
		["↓ ↑", "keyScroll"],
		[t("space"), "keyPlay"],
		["E", "keyWrite"],
		["B", "keyFind"],
	] as const;
	return (
		<SheetFrame onClose={onClose} title={t("keys")}>
			<dl className={styles.keys} data-you-keys="">
				{all.map(([key, what]) => (
					<div key={what}>
						<dt>
							<kbd>{key}</kbd>
						</dt>
						<dd>{t(what)}</dd>
					</div>
				))}
			</dl>
		</SheetFrame>
	);
}

/** A few words, whole. */
export function WordsSheet({
	title,
	words,
	onClose,
}: {
	readonly title: string;
	readonly words: string;
	readonly onClose: () => void;
}) {
	return (
		<SheetFrame onClose={onClose} title={title}>
			<p className={styles.sheet} data-you-words-whole="">
				{words}
			</p>
		</SheetFrame>
	);
}
