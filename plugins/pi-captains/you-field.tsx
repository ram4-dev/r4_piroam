// How everything goes, when there is nothing else to look at: the flock on a hill, each sheep as far up as its work is.

import type { CSSProperties } from "react";
import type { CollieName } from "./avatar.ts";
import { cellOf } from "./lobby-draw.ts";
import type { Sheep } from "./sheep.ts";
import styles from "./you.module.css";
import type { Piece, PieceRow } from "./you-contract.ts";
import { SheepFace } from "./you-stage.tsx";

export type Stage = NonNullable<Piece["stage"]>;
export const STEPS: readonly Stage[] = ["idea", "doing", "testing", "ready", "live"];
const LOOKS: Readonly<Record<Stage, Sheep>> = {
	...{ idea: "dormida", doing: "casco", testing: "lentes", ready: "pastando", live: "esquilada", stuck: "negra" },
};
export const lookOf = (stage: Stage): Sheep => LOOKS[stage];
/** How far a work got, 0 to 4; one that is stuck, where it is done. */
export const stepOf = (stage: Stage): number => (stage === "stuck" ? 1 : STEPS.indexOf(stage));

/** The works to tell of: what moves first, and of what is out, the newest. */
export const MOST_WORKS = 4;
const FRESH_MS = 86_400_000;
export function worksOf(rows: readonly PieceRow[], now: number): readonly PieceRow[] {
	const works = rows.filter(({ piece }) => piece.kind === "job" && piece.stage !== undefined);
	const isOut = ({ piece }: PieceRow) => piece.stage === "live";
	return works
		.filter((row) => !isOut(row) || now - row.changedAt < FRESH_MS)
		.sort((a, b) => Number(isOut(a)) - Number(isOut(b)) || b.changedAt - a.changedAt)
		.slice(0, MOST_WORKS);
}
export const goesOn = ({ piece: { stage } }: PieceRow): boolean => stage === "doing" || stage === "testing";

/** Where each step is on the hill, in hundredths of the field. */
const PLACES = [
	[9, 92],
	[31, 86],
	[50, 77],
	[69, 72],
	[87, 68],
] as const;

export function Field({
	works,
	collie,
	awake,
}: {
	readonly works: readonly PieceRow[];
	readonly collie: CollieName;
	readonly awake: boolean;
}) {
	const taken = new Map<number, number>();
	const sheep = works.map(({ piece: { id, stage = "idea" } }) => {
		const step = stepOf(stage);
		const nth = taken.get(step) ?? 0;
		taken.set(step, nth + 1);
		const [x, y] = PLACES[step] ?? PLACES[0];
		// Those at the same step stand around it, clear of the window's edge.
		const aside = (step > 2 ? [0, -13, -26, -7] : [0, 11, -11, -5])[nth] ?? 0;
		return { id, look: lookOf(stage), x: x + aside, y: y + (nth % 2) * 6, step, nth };
	});
	const below = sheep.reduce((sum, { step }) => sum + step, 0) < 2 * sheep.length;
	const cell = Math.max(0, cellOf({ kind: "collie", look: collie }));
	return (
		<div aria-hidden="true" className={styles.field} data-you-field="">
			<i className={styles.light} />
			<svg aria-hidden="true" preserveAspectRatio="none" viewBox="0 0 400 300">
				<path d="M0 150C70 90 130 96 200 130S330 60 400 74V300H0Z" />
				<path d="M0 236C90 200 150 196 220 172S340 120 400 128V300H0Z" />
				<path d="M0 272C120 262 240 262 400 238V300H0Z" />
			</svg>
			<div className={styles.flock}>
				{sheep.map(({ id, look, x, y, step, nth }) => (
					<span
						className={styles.stands}
						key={id}
						style={{ insetInlineStart: `${x}%`, insetBlockStart: `${y}%`, zIndex: nth + 1 }}
					>
						<SheepFace look={look} style={{ animationDelay: `${step * -0.7}s` }} />
					</span>
				))}
				<i
					className={styles.dog}
					data-does={awake ? "walks" : "lies"}
					style={
						{
							"--cell-x": cell % 4,
							"--cell-y": Math.floor(cell / 4),
							insetInlineStart: sheep.length === 0 ? "50%" : below ? "76%" : "24%",
						} as CSSProperties
					}
				/>
			</div>
		</div>
	);
}
