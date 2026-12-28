// What a piece shows, as large as the screen lets it: it goes by under the glass, over a color of its own.

import { formatNumber } from "@earendil-works/pi-roam/v1";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { type CSSProperties, type PointerEvent, type ReactNode, use, useEffect, useRef, useState } from "react";
import sheepStyles from "./sheep.module.css";
import type { Sheep } from "./sheep.ts";
import styles from "./you.module.css";
import type { Piece } from "./you-contract.ts";
import { type PieceFile, useAddress } from "./you-file.ts";
import { Doings, doingOf, lookOf } from "./you-flock.ts";
import { youMessages } from "./you-messages.ts";
import type { Voice } from "./you-voice.ts";

const TONES = ["sky", "leaf", "dusk", "plum"] as const;
export type Tone = (typeof TONES)[number] | "blue" | "berry" | "ember" | "night" | "lilac";

/** The color behind a piece: what kind it is says it; of pictures, its name, so two in a row are rarely alike. */
export function toneOf(piece: Piece, at: number): Tone {
	switch (piece.kind) {
		case "decision":
			return "blue";
		case "number":
			return "berry";
		case "trouble":
			return "ember";
		case "job":
			return piece.stage === "stuck" ? "ember" : "leaf";
		case "audio":
			return "night";
		case "text":
			return "lilac";
		case "choice":
			return TONES[at % TONES.length] ?? "sky";
		default: {
			let sum = 0;
			for (const letter of piece.id) sum = (sum * 31 + (letter.codePointAt(0) ?? 0)) % 9973;
			return TONES[sum % TONES.length] ?? "sky";
		}
	}
}

export type StageProps = {
	readonly piece: Piece;
	/** Which of its files is looked at, from 0. */
	readonly at: number;
	/** Whether it is the one in front: only then does it play. */
	readonly front: boolean;
	readonly voice: Voice;
	readonly onEnlarge: (at: number) => void;
	/** The collie's face, for what it only says. */
	readonly face: ReactNode;
};

/** `onField`: the field is behind, and not the color of the piece. */
export function Stage({ onField, ...props }: StageProps & { readonly onField: boolean }) {
	const { piece, at } = props;
	const { kind, files = [], value } = piece;
	const isWritten = kind === "audio" || kind === "number";
	const isPicture = files.length > 0 && !isWritten;
	const medium = <Medium {...props} />;
	if (!onField)
		return (
			<>
				<div aria-hidden="true" className={styles.ground} data-tone={toneOf(piece, at)} />
				<div className={styles.medium}>{medium}</div>
			</>
		);
	// With nothing of its own to look at, what is seen is the field, and its words say the rest.
	if (!isPicture && !isWritten && value === undefined) return null;
	return (
		<div className={styles.medium}>
			{/* A picture is a card by itself; what is drawn or written stands on one of its color. */}
			{isPicture ? (
				medium
			) : (
				<div className={styles.plate} data-tone={toneOf(piece, at)} data-you-solid="">
					{medium}
				</div>
			)}
		</div>
	);
}

function Medium({ piece, at, front, voice, onEnlarge, face }: StageProps) {
	const { kind, title = "", files = [] } = piece;
	const file = files[Math.min(at, files.length - 1)];
	// A job is here for what was said besides too, and not only once it is stuck.
	const doing = doingOf(piece.session, use(Doings));
	const of = piece.stage === "stuck" ? "negra" : (doing?.sheep ?? lookOf(piece.stage ?? "idea"));
	if (kind === "compare" && files[0] !== undefined && files[1] !== undefined)
		return <Compare after={files[1]} before={files[0]} />;
	if (kind === "video" && file !== undefined) return <Film file={file} front={front} title={title} />;
	if (kind === "audio") return <Said voice={voice} words={piece.text ?? ""} />;
	if (kind === "number") return <Figure piece={piece} />;
	if (kind === "choice" && file !== undefined)
		return (
			<div className={styles.emblem} data-you-solid="">
				<Picture file={file} name={file.label ?? title} />
			</div>
		);
	if (file !== undefined)
		return <Card file={file} name={file.label ?? title} onPress={() => onEnlarge(Math.min(at, files.length - 1))} />;
	if (kind === "text") return <div className={styles.speaker}>{face}</div>;
	return (
		<div className={styles.told}>
			<SheepFace look={kind === "job" ? of : kind === "trouble" ? "negra" : "campana"} />
			{piece.value === undefined ? null : <b className={styles.figure}>{piece.value}</b>}
		</div>
	);
}

/** What tells a box how its picture is. */
const shaped = (ratio: number | undefined) =>
	ratio === undefined || !Number.isFinite(ratio) || ratio <= 0
		? {}
		: { "data-wide": ratio > 0.8 ? "" : undefined, style: { "--ratio": ratio } as CSSProperties };

function Card({
	file,
	name,
	onPress,
}: {
	readonly file: PieceFile;
	readonly name: string;
	readonly onPress: () => void;
}) {
	const { t } = useMessages(youMessages);
	const [ratio, setRatio] = useState<number>();
	return (
		<button
			aria-label={t("enlarge", name)}
			className={styles.card}
			data-you-picture=""
			onClick={onPress}
			type="button"
			{...shaped(ratio)}
		>
			<Picture file={file} name="" onRatio={setRatio} />
		</button>
	);
}

export const SheepFace = ({ look, style }: { readonly look: Sheep; readonly style?: CSSProperties }) => (
	<span aria-hidden="true" className={`${sheepStyles.sheep} ${styles.sheep}`} data-sheep={look} style={style} />
);

/** A picture filling its box from the top, or what became of it. `name`: "" where what is around it says it. */
export function Picture({
	file,
	name,
	onRatio,
}: {
	readonly file: PieceFile;
	readonly name: string;
	/** Told its width by its height once it is in. */
	readonly onRatio?: (ratio: number) => void;
}) {
	const { t } = useMessages(youMessages);
	const [address, failed] = useAddress(file);
	if (address === "loading") return <span aria-hidden="true" className={styles.coming} />;
	if (address === "none") return <span className={styles.missing}>{t("noFile")}</span>;
	return (
		<img
			alt={name}
			className={styles.image}
			draggable={false}
			onError={failed}
			onLoad={({ currentTarget: { naturalWidth, naturalHeight } }) => onRatio?.(naturalWidth / naturalHeight)}
			src={address}
		/>
	);
}

/** Two pictures and a line between: dragged, pressed anywhere, or moved with the arrows. */
function Compare({ before, after }: { readonly before: PieceFile; readonly after: PieceFile }) {
	const { t } = useMessages(youMessages);
	const [share, setShare] = useState(50);
	const [ratio, setRatio] = useState<number>();
	const box = useRef<HTMLDivElement>(null);
	const put = (x: number) => {
		const { left, width } = box.current?.getBoundingClientRect() ?? { left: 0, width: 1 };
		setShare(Math.round(Math.min(100, Math.max(0, ((x - left) / width) * 100))));
	};
	const drag = (event: PointerEvent<HTMLSpanElement>) => {
		if (event.currentTarget.hasPointerCapture(event.pointerId)) put(event.clientX);
	};
	return (
		// biome-ignore lint/a11y/useKeyWithClickEvents lint/a11y/noStaticElementInteractions: the range inside is its keyboard.
		<div
			className={styles.compare}
			data-you-compare={share}
			onClick={(event) => put(event.clientX)}
			ref={box}
			style={{ ...shaped(ratio).style, "--share": `${share}%` } as CSSProperties}
		>
			<Picture file={before} name={before.label ?? t("before")} />
			<div className={styles.after}>
				<Picture file={after} name={after.label ?? t("now")} onRatio={setRatio} />
			</div>
			<input
				aria-label={t("compare")}
				max={100}
				min={0}
				onChange={(event) => setShare(Number(event.target.value))}
				onClick={(event) => event.stopPropagation()}
				type="range"
				value={share}
			/>
			<span
				className={styles.line}
				data-you-drag=""
				onPointerDown={(event) => {
					event.preventDefault();
					event.currentTarget.setPointerCapture(event.pointerId);
				}}
				onPointerMove={drag}
			/>
			<span aria-hidden="true" className={`${styles.glass} ${styles.knob}`} data-glass-tint="field">
				<Sign d="M9 6.5 3.5 12 9 17.5M15 6.5 20.5 12 15 17.5" />
			</span>
			<span aria-hidden="true" className={styles.tag}>
				{before.label ?? t("before")}
			</span>
			<span aria-hidden="true" className={styles.tag} data-end="">
				{after.label ?? t("now")}
			</span>
		</div>
	);
}

/** A film with no sound, that plays when pressed, over and over. */
function Film({ file, front, title }: { readonly file: PieceFile; readonly front: boolean; readonly title: string }) {
	const { t } = useMessages(youMessages);
	const [address, failed] = useAddress(file);
	const film = useRef<HTMLVideoElement>(null);
	const [plays, setPlays] = useState(false);
	const [done, setDone] = useState(0);
	const [ratio, setRatio] = useState<number>();
	useEffect(() => {
		if (!front) film.current?.pause();
	}, [front]);
	if (address === "none") return <span className={styles.missing}>{t("noFile")}</span>;
	const toggle = () => {
		const now = film.current;
		if (now === null) return;
		// Refused where the page was left meanwhile: it stays as it is.
		if (now.paused) now.play().catch(() => undefined);
		else now.pause();
	};
	return (
		<div className={styles.card} data-plays={plays ? "" : undefined} {...shaped(ratio)}>
			{address === "loading" ? (
				<span aria-hidden="true" className={styles.coming} />
			) : (
				<video
					aria-label={title}
					className={styles.image}
					loop
					muted
					onError={failed}
					onLoadedMetadata={({ currentTarget: { videoWidth, videoHeight } }) => setRatio(videoWidth / videoHeight)}
					onPause={() => setPlays(false)}
					onPlay={() => setPlays(true)}
					onTimeUpdate={({ currentTarget: { currentTime, duration } }) =>
						setDone(duration > 0 ? currentTime / duration : 0)
					}
					playsInline
					preload="metadata"
					ref={film}
					// The first picture of it shows at once, on an iPhone too.
					src={`${address}#t=0.01`}
				/>
			)}
			<span aria-hidden="true" className={styles.done} style={{ inlineSize: `${done * 100}%` }} />
			<PlayButton name={t(plays ? "pause" : "watch")} onPress={toggle} plays={plays} />
		</div>
	);
}

/** The words of an audio, as a wave drawn from them, and the button that has them said. */
function Said({ words, voice }: { readonly words: string; readonly voice: Voice }) {
	const { t } = useMessages(youMessages);
	const { sentences, at, speaks, mute, toggle } = voice;
	const total = sentences.reduce((sum, each) => sum + each.length, 0);
	const before = sentences.slice(0, at).reduce((sum, each) => sum + each.length, 0);
	const [from, to] = total === 0 ? [0, 0] : [before / total, (before + (sentences[at]?.length ?? 0)) / total];
	return (
		<div className={styles.said}>
			<div aria-hidden="true" className={styles.wave}>
				{waveOf(words).map((height, bar) => (
					<i
						data-said={
							speaks && bar / BARS >= from && bar / BARS < to ? "now" : bar / BARS < from ? "" : undefined
						}
						// biome-ignore lint/suspicious/noArrayIndexKey: a bar is its place.
						key={bar}
						style={{ blockSize: `${height}%` }}
					/>
				))}
			</div>
			<PlayButton name={t(speaks ? "pause" : "listen")} onPress={toggle} plays={speaks} />
			{mute ? <output>{t("noVoice")}</output> : null}
		</div>
	);
}
const BARS = 48;
function waveOf(words: string): readonly number[] {
	return Array.from({ length: BARS }, (_, bar) => {
		const at = Math.floor((bar / BARS) * words.length);
		const letter = words.codePointAt(at) ?? 0;
		return /[\s.,;:!?¡¿]/u.test(words[at] ?? " ") ? 10 : 26 + ((letter * 37 + bar * 13) % 70);
	});
}

function PlayButton({
	name,
	plays,
	onPress,
}: {
	readonly name: string;
	readonly plays: boolean;
	readonly onPress: () => void;
}) {
	return (
		<button
			aria-label={name}
			className={`${styles.glass} ${styles.play}`}
			data-glass-tint="field"
			data-you-play={plays ? "on" : ""}
			onClick={onPress}
			type="button"
		>
			<svg aria-hidden="true" fill="currentColor" height="40" viewBox="0 0 24 24" width="40">
				<path d={plays ? "M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" : "M8 5.5 18.5 12 8 18.5Z"} />
			</svg>
		</button>
	);
}

/** A number as large as fits, and how it went. */
function Figure({ piece: { value, series = [] } }: { readonly piece: Piece }) {
	const most = Math.max(...series.map((each) => Math.abs(each.value)), Number.MIN_VALUE);
	return (
		<div className={styles.chart}>
			<b className={styles.figure}>{value}</b>
			<ol className={styles.bars}>
				{series.map((each) => (
					<li key={each.label}>
						<span>{formatNumber(each.value)}</span>
						<i aria-hidden="true" style={{ blockSize: `${(Math.abs(each.value) / most) * 76}%` }} />
						<small>{each.label}</small>
					</li>
				))}
			</ol>
		</div>
	);
}

/** A sign of a few strokes, as Pi's own are. */
export function Sign({ d }: { readonly d: string }) {
	return (
		<svg
			aria-hidden="true"
			fill="none"
			height="22"
			stroke="currentColor"
			strokeLinecap="round"
			strokeLinejoin="round"
			strokeWidth="2"
			viewBox="0 0 24 24"
			width="22"
		>
			<path d={d} />
		</svg>
	);
}
