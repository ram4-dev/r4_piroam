// What is behind the owner's chat: the Lobby's field with this collie and its flock, and nobody else's, live. It is told
// what the chat reads already (`you-flock.ts`) and asks nothing. For the eyes alone: the pieces and the Flock tab say it.

import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	type Ref,
	useEffect,
	useEffectEvent,
	useImperativeHandle,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import type { CollieName } from "./avatar.ts";
import lobby from "./lobby.module.css";
import { useNight, useSheets } from "./lobby-canvas.tsx";
import { type CollieFacts, collieMove, SLEEPS_AFTER, sheepMove } from "./lobby-moves.ts";
import { Stage } from "./lobby-stage.ts";
import type { FieldFlock } from "./lobby-world.ts";
import styles from "./you.module.css";
import type { Doing } from "./you-flock.ts";
import { MOST_SHEEP, shownOf } from "./you-herd.ts";

/** A drawing of pixels needs no more, behind something that is read. */
const FRAME_MS = 60;
/** How much of its foot the cards cover: what is up front stands over them. Always the same, or all would move with each. */
const COVERED = { most: 330, share: 0.42 };
/** What stands at its head: the two chats, and the window's own row. */
const HEAD = 60;

export type GroundHandle = Pick<Stage, "hold" | "at">;

export function Ground({
	workspace,
	collie,
	doings,
	facts,
	still,
	paused,
	onBroke,
	ref,
}: {
	readonly workspace: WorkspaceId;
	readonly collie: CollieName;
	readonly doings: readonly Doing[];
	/** What its collie does goes by. */
	readonly facts: Omit<CollieFacts, "herds">;
	readonly still: boolean;
	readonly paused: boolean;
	/** It can't be drawn here. */
	readonly onBroke: () => void;
	/** The field itself, for who is under a finger and to have it stand still for a moment. */
	readonly ref: Ref<GroundHandle>;
}) {
	const sheets = useSheets();
	const night = useNight();
	const field = useRef<HTMLDivElement>(null);
	const ground = useRef<HTMLDivElement>(null);
	const canvas = useRef<HTMLCanvasElement>(null);
	const names = useRef<HTMLDivElement>(null);
	const [stage, setStage] = useState<Stage>();
	const [foot, setFoot] = useState(0);
	useImperativeHandle(ref, () => ({ hold: (ms) => stage?.hold(ms), at: (x, y) => stage?.at(x, y) }), [stage]);
	const { asks, status, changedAt } = facts;
	const now = useWhenAsleep(changedAt);
	const told = useMemo((): readonly FieldFlock[] => {
		const all = shownOf(doings);
		const herds = all.some(({ sheep }) => sheepMove(sheep) === "herded");
		const sheep = all.map(({ place, sheep: look, out }) => ({ id: place, look, move: sheepMove(look), out }));
		const move = collieMove({ asks, status, herds, changedAt }, now);
		return [{ id: workspace, look: collie, move, arrives: false, more: false, sheep }];
	}, [workspace, collie, doings, asks, status, changedAt, now]);
	const broke = useEffectEvent(() => {
		stage?.stop();
		setStage(undefined);
		onBroke();
	});
	useEffect(() => {
		if (typeof sheets === "string") return;
		const box = field.current!;
		const measure = () => setFoot(Math.round(Math.min(COVERED.most, box.clientHeight * COVERED.share)));
		measure();
		const sized = new ResizeObserver(measure);
		sized.observe(box);
		const made = tried(
			() =>
				new Stage(
					{ field: box, ground: ground.current!, canvas: canvas.current!, names: names.current! },
					sheets,
					() => undefined,
					{ every: FRAME_MS, fits: true },
				),
		);
		setStage(made);
		if (made === undefined) broke();
		return () => {
			sized.disconnect();
			made?.stop();
		};
	}, [sheets]);
	// Before it is seen: a canvas is black until it is drawn on.
	useLayoutEffect(() => {
		if (stage === undefined) return;
		const shown = tried(() => {
			stage.show({ still, paused, night, chosen: undefined, foot, head: HEAD });
			return true;
		});
		if (shown === undefined) broke();
	}, [stage, still, paused, night, foot]);
	useLayoutEffect(() => {
		if (stage === undefined) return;
		const known = tried(() => {
			stage.tell(told);
			return true;
		});
		if (known === undefined) broke();
	}, [stage, told]);
	return (
		<div
			aria-hidden="true"
			className={styles.back}
			data-moves={still || paused || stage === undefined ? undefined : ""}
			data-you-ground={Math.min(MOST_SHEEP, doings.length)}
			ref={field}
		>
			<div className={lobby.ground} ref={ground}>
				<canvas className={lobby.canvas} hidden={stage === undefined} ref={canvas} />
				<div ref={names} />
			</div>
		</div>
	);
}

/** `undefined`: it failed. Where the browser gives no canvas, or no more of them, the grass alone is behind the chat. */
function tried<T>(draw: () => T): T | undefined {
	try {
		return draw();
	} catch (error) {
		console.warn("collies: the field behind You can't be drawn", error);
		return undefined;
	}
}

/** The time, told again as the collie is to fall asleep. */
function useWhenAsleep(changedAt: number): number {
	const [now, setNow] = useState(Date.now);
	useEffect(() => {
		const left = changedAt + SLEEPS_AFTER - Date.now();
		setNow(Date.now());
		if (left <= 0) return;
		const timer = setTimeout(() => setNow(Date.now()), left + 50);
		return () => clearTimeout(timer);
	}, [changedAt]);
	return now;
}
