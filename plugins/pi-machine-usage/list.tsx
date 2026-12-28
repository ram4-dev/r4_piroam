// The machines as the title bar's list has them: a row for each, with its figures, its last 10 minutes and what it is
// short of; pressed, its detail opens in the list's place. A figure that changes draws its own row again and nothing else.
import { ErrorIcon, Popover } from "@earendil-works/pi-roam/v1/web";
import { memo, useMemo } from "react";
import type { MachineUsage } from "./contract.ts";
import { figuresOf, pathsOf } from "./line.ts";
import type { Words } from "./messages.ts";
import styles from "./usage.module.css";

export type Name = Pick<MachineUsage, "machine" | "name">;
export const waiting = ({ machine, name }: Name): MachineUsage => ({
	...{ machine, name, state: "waiting", since: 0, now: null, short: [], recent: [] },
});

/** Every machine, under a head that says which figure is which. */
export function List({
	rows,
	label,
	onOpen,
	t,
}: {
	readonly rows: readonly MachineUsage[];
	/** The head's id: the name of what holds the list. */
	readonly label: string;
	readonly onOpen: (machine: string) => void;
	readonly t: Words;
}) {
	return (
		<div className={styles.section} data-machine-usage="">
			<div className={styles.head}>
				<span id={label}>{t("machines")}</span>
				<span aria-hidden="true" className={styles.columns}>
					<span>{t("cpu")}</span>
					<span>{t("memoryShort")}</span>
				</span>
			</div>
			<ul aria-labelledby={label} className={styles.rows}>
				{rows.map((row) => (
					<Row key={row.machine} onOpen={onOpen} row={row} t={t} />
				))}
			</ul>
		</div>
	);
}

const Row = memo(function Row({
	row,
	onOpen,
	t,
}: {
	readonly row: MachineUsage;
	readonly onOpen: (machine: string) => void;
	readonly t: Words;
}) {
	const { machine, name, state, now, short } = row;
	const words = stateWords(row, t);
	const low = lowWords(row, t);
	const cpu = now?.cpu == null ? undefined : t("percent", now.cpu);
	const memory = now === null ? undefined : t("percent", inUse(now.memoryTotal, now.memoryLeft));
	const recent = figuresOf(row.recent);
	const said = [
		rowWords(row, t),
		...(state === "on" && recent !== undefined
			? [t("recent", t("percent", recent.least), t("percent", recent.most))]
			: []),
	];
	return (
		<li>
			<Popover.Close
				aria-haspopup="dialog"
				aria-label={said.join(". ")}
				className={styles.row}
				data-machine={machine}
				data-state={state}
				onClick={() => onOpen(machine)}
			>
				<span className={styles.name}>{name}</span>
				{state === "off" || state === "cannot" ? null : <Spark line={row.recent} />}
				{state === "off" || state === "cannot" ? null : (
					<>
						<span className={styles.figure}>{cpu ?? "–"}</span>
						<span className={styles.figure} data-short={short.includes("memory") ? "" : undefined}>
							{memory ?? "–"}
						</span>
					</>
				)}
				{words === undefined ? null : <span className={styles.note}>{words}</span>}
				{low.map((each) => (
					<span className={styles.low} key={each}>
						<ErrorIcon aria-hidden="true" />
						{each}
					</span>
				))}
			</Popover.Close>
		</li>
	);
});

/** How it is, whole, in words. */
export const rowWords = (row: MachineUsage, t: Words): string => {
	const { name, now } = row;
	const percent = (value: number | null | undefined) => (value == null ? t("unknown") : t("percent", value));
	return [
		now === null
			? t("rowOther", name, stateWords(row, t) ?? t("waiting"))
			: t("row", name, percent(now.cpu), percent(inUse(now.memoryTotal, now.memoryLeft))),
		...lowWords(row, t),
	].join(". ");
};

export const inUse = (total: number, left: number) => Math.round((1 - left / total) * 100);
/** Why there are no figures; `undefined`: there are, or are about to be. */
export const stateWords = ({ state, since }: MachineUsage, t: Words) =>
	state === "off" ? t("off", since) : state === "cannot" ? t("cannot") : undefined;
/** What it is short of, in words: the color alone says nothing to who can't tell it. */
export const lowWords = ({ short, now }: MachineUsage, t: Words): string[] =>
	now === null
		? []
		: short.flatMap((what) =>
				what === "memory"
					? [t("memoryLow", t("size", now.memoryLeft))]
					: now.disk === null
						? []
						: [t("diskLow", t("size", now.disk.left))],
			);

/** The CPU of the last 10 minutes, from 0 to 100 %. It changes once in 10 seconds, not at each figure. */
const Spark = memo(function Spark({ line }: { readonly line: MachineUsage["recent"] }) {
	const paths = useMemo(() => pathsOf(line), [line]);
	return (
		<svg
			aria-hidden="true"
			className={styles.spark}
			preserveAspectRatio="none"
			viewBox={`0 0 ${Math.max(1, line.length)} 100`}
		>
			<path className={styles.area} d={paths.area} />
			<path className={styles.line} d={paths.line} />
		</svg>
	);
});
