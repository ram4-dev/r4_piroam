import { ErrorLine, SwitchRow, useAction, useMessages, ValueRow } from "@earendil-works/pi-roam/v1/web";
import { type PreferenceControlProps, usePreference } from "@earendil-works/pi-roam/v1/web/preferences";
import { useEffect, useRef, useState } from "react";
import { type Glass, GlassAmount } from "./amount.ts";
import { useFirm } from "./glass-hold.tsx";
import styles from "./glass-rows.module.css";
import { messages } from "./messages.ts";
import { preview } from "./preview.ts";

/** A hand that stops this long (ms) has chosen. */
const CHOSEN = 350;

/** The glass in the person's Preferences: how see-through it is, worn as the slider moves, and whether it may ease. */
export function GlassRows({ label, description }: PreferenceControlProps) {
	const [glass, set] = usePreference(GlassAmount);
	const { t } = useMessages(messages);
	const firm = useFirm();
	const action = useAction();
	const [refusal, setRefusal] = useState<string>();
	const [moving, setMoving] = useState<number>();
	const wait = useRef<ReturnType<typeof setTimeout>>(undefined);
	const latest = useRef({ turn: 0, glass });
	useEffect(() => {
		latest.current.glass = glass;
	}, [glass]);
	const rest = () => {
		preview.put(undefined);
		setMoving(undefined);
	};
	/** The latest choice wins, and its refusal alone shows. */
	const save = async (change: Partial<Glass>) => {
		const mine = ++latest.current.turn;
		const next = { ...latest.current.glass, ...change };
		latest.current.glass = next;
		setRefusal(undefined);
		const saved = await action.overlap((ctx) => set(next, ctx));
		if (mine !== latest.current.turn) return;
		if (saved.kind === "failed") setRefusal(saved.error);
		rest();
	};
	const move = (through: number) => {
		preview.put(through);
		setMoving(through);
		clearTimeout(wait.current);
		wait.current = setTimeout(() => void save({ through }), CHOSEN);
	};
	const leave = useRef(() => {});
	leave.current = () => {
		clearTimeout(wait.current);
		// Closed before the hand rested: what it left is what it chose.
		if (moving !== undefined && moving !== latest.current.glass.through) void save({ through: moving });
		else preview.put(undefined);
	};
	useEffect(() => () => leave.current(), []);
	const through = moving ?? glass.through;
	const said = through === 0 ? t("firm") : t("percent", through);
	return (
		<>
			<ValueRow
				control={
					<span className={styles.slider}>
						<input
							aria-label={label}
							aria-valuetext={said}
							data-glass-through=""
							disabled={firm}
							max={100}
							min={0}
							onChange={(event) => move(event.currentTarget.valueAsNumber)}
							style={{ "--at": through / 100 } as object}
							type="range"
							value={through}
						/>
						<output aria-hidden="true">{said}</output>
					</span>
				}
				data={{ "data-preference-choice": GlassAmount.name, "data-glass-row": "" }}
				description={firm ? t("systemFirm") : description}
				label={label}
			/>
			{/* This window covers the page: here is what the glass does to a text that goes by behind it. */}
			<li aria-hidden="true" className={styles.stage}>
				{[4, 1, 4].map((times, line) => (
					<p key={line === 0 ? "first" : line}>{Array(times).fill(t("behind")).join(" ")}</p>
				))}
				<i />
				<span data-glass-sample="">{t("over")}</span>
			</li>
			<SwitchRow
				checked={glass.eases}
				data={{ "data-glass-eases": "" }}
				description={t("easesLine")}
				disabled={firm || through === 0}
				label={t("eases")}
				onChange={(eases) => void save({ eases })}
			/>
			{refusal === undefined ? null : (
				<li>
					<ErrorLine text={refusal} />
				</li>
			)}
		</>
	);
}
