// A site that comes through the bridge, and what it saves. What this panel has goes by the rules of `copy.ts`: before it is
// opened, or opened again, everything that Pi hasn't confirmed is, or is asked about.
import { Button, Text } from "@earendil-works/elanor-react";
import { ErrorLine, useAction, useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type RefObject, useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { COPY_MAX, HAND_MAX, Visit } from "./contract.ts";
import { type Answer, CALM, Copies, type CopyState, type Entry, type Ready } from "./copy.ts";
import { goesOn, journalOf } from "./journal.ts";
import { messages } from "./messages.ts";
import { Ask, Frame, openOutside, Panel, type SiteProps } from "./panel.tsx";
import { type Moved, Sender } from "./sender.ts";
import styles from "./web.module.css";

/** A browser's own machine, where the bridge is reached without going out. */
const isLoopback = () => /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
/** Every page around the frame: each must be let frame it. */
function framers(): string[] {
	const above = location.ancestorOrigins === undefined ? [] : [...location.ancestorOrigins];
	if (above.length === 0 && window !== top) above.push(URL.parse(document.referrer)?.origin ?? "");
	return [...new Set([location.origin, ...above])].filter((origin) => origin !== "").slice(0, 4);
}
const VISIT = ["run", "entered", "came", "failed", "asked", "person"] as const;
/** How long until a bridge on this machine is taken for out of reach, and a site for one that doesn't come. */
const NEAR_MS = 6_000;
const FAR_MS = 25_000;
/** How long a page has to hand over what it saved last. */
const FLUSH_MS = 4_000;
/** And how long to say that it got its copy: once it is whole, and in any case. */
const KNOWN_MS = 1_500;
const KNOWN_LATE_MS = 10_000;

/** Unguessable: what the server knows a panel by, and what Pi and the journal know one of its openings by. */
const newName = (): string =>
	Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");

/** `text` as Pi's link takes it: gzip, in base 64. */
async function packed(text: string): Promise<string> {
	const stream = new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"));
	const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
	const parts: string[] = [];
	// In threes: each stands alone in base 64.
	for (let at = 0; at < bytes.length; at += 24_576)
		parts.push(btoa(String.fromCharCode(...bytes.subarray(at, at + 24_576))));
	return parts.join("");
}

/** What the page said of the copy: that it has it (or says what it has instead), or that it can't have one. */
type Known = "no" | "yes" | "never";
/**
 * One opening after another. `isAnyway`: without asking the page for what it saved last. `isPast`: with what Pi has, as
 * the person said, while what isn't confirmed waits in the journal for another time.
 */
type Try = { readonly round: number; readonly local: boolean; readonly isAnyway: boolean; readonly isPast?: boolean };
const PAST: Ready = { kind: "open", start: undefined };
type Opening = { readonly copies: Copies; readonly release: () => void };

/** What the page hands over once it is asked to; `false`: it doesn't answer. */
const flushed = (frame: RefObject<HTMLIFrameElement | null>) =>
	new Promise<boolean>((resolve) => {
		const page = frame.current?.contentWindow;
		if (page == null) return resolve(true);
		const end = (is: boolean) => {
			removeEventListener("message", heard);
			clearTimeout(timer);
			resolve(is);
		};
		const heard = ({ source, data }: MessageEvent) => {
			if (source === page && data?.["pi-web"] === "flushed") end(true);
		};
		const timer = setTimeout(end, FLUSH_MS, false);
		addEventListener("message", heard);
		page.postMessage({ "pi-web": "flush" }, "*");
	});

export function Bridged({ held, workspace, thing }: SiteProps) {
	const { t } = useMessages(messages);
	const frame = useRef<HTMLIFrameElement>(null);
	const params = useMemo(() => ({ workspace, site: thing, visit: newName() }), [workspace, thing]);
	const hold = useHeld(Visit, params, VISIT);
	const visit = hold.kind === "ready" ? hold.held.plain : undefined;
	const now = hold.kind === "ready" ? hold.held.data : undefined;
	const person = now?.person;
	const action = useAction(visit);
	const run = useEffectEvent(action.overlap);
	const [tried, setTried] = useState<Try>(() => ({ round: 0, local: isLoopback(), isAnyway: false }));
	const [opened, setOpened] = useState<{ readonly url: string; readonly run: number }>();
	const src = opened?.url;
	const [error, setError] = useState<string>();
	const [isLoaded, setLoaded] = useState(false);
	/** It says itself that Pi's page has to load again: nothing else is said, nor waited for. */
	const [blockedSrc, setBlockedSrc] = useState<string>();
	const isBlocked = src !== undefined && blockedSrc === src;
	const again = (isAnyway = false, local = tried.local) =>
		setTried(({ round }) => ({ round: round + 1, local, isAnyway }));

	const [sender] = useState(() => new Sender());
	const opening = useRef<Opening>(undefined);
	const [copy, setCopy] = useState<CopyState>(CALM);
	const [known, setKnown] = useState<Known>("no");
	/** The site is to be opened as soon as Pi confirms what is left, and what was asked is answered. */
	const waits = useRef(false);
	const [isWaiting, setWaiting] = useState(false);
	const setWaits = useCallback((is: boolean) => {
		waits.current = is;
		setWaiting(is);
	}, []);

	/** Hands `text` over to Pi's server as `name`, in parts. */
	const hand = useEffectEvent(async (name: string, text: string, moved: Moved) => {
		if (visit === undefined) throw new Error("web: no link");
		const whole = await packed(text);
		for (let at = 0; at < whole.length; at += HAND_MAX) {
			const part = whole.slice(at, at + HAND_MAX);
			const done = await run((ctx) => visit.hand({ name, at, part }, ctx));
			if (done.kind !== "done") throw new Error("web: not handed over");
			moved();
		}
	});
	const keep = useEffectEvent(async ({ by, seq, base, text }: Entry, moved: Moved): Promise<Answer> => {
		// What won't fit isn't sent: Pi only says what there is.
		const name = new Blob([text]).size > COPY_MAX ? "" : newName();
		if (name !== "") await hand(name, text, moved);
		if (visit === undefined) throw new Error("web: no link");
		const done = await run((ctx) => visit.keep({ name, by, seq, base }, ctx));
		if (done.kind !== "done") throw new Error("web: not kept");
		return done.value;
	});
	const begin = useEffectEvent(async (who: string): Promise<Opening> => {
		const by = newName();
		const copies: Copies = new Copies({
			...{ by, journal: journalOf(`${who} ${thing}`), keep: (entry, moved) => keep(entry, moved), sender },
			changed: (state) => opening.current?.copies === copies && setCopy(state),
		});
		return { copies, release: await goesOn(by) };
	});
	/** Everything of the opening before this one, resolved, and the next one in its place; `undefined`: not yet. */
	const settle = useEffectEvent(async (who: string, isCurrent: () => boolean) => {
		setWaits(true);
		opening.current ??= await begin(who);
		const { copies, release } = opening.current;
		if (!isCurrent()) return undefined;
		if (!tried.isAnyway && known === "yes" && !(await flushed(frame))) copies.silent();
		const ready = tried.isPast === true ? PAST : await copies.settle();
		if (!isCurrent() || !waits.current || ready.kind === "wait") return undefined;
		const next = await begin(who);
		copies.end();
		release();
		opening.current = next;
		setWaits(false);
		setCopy(CALM);
		setKnown("no");
		setOpened(undefined);
		setLoaded(false);
		const { start } = ready;
		if (start !== undefined) await next.copies.adopt(start);
		return { by: next.copies.by, start };
	});
	/** Opens the site: with what Pi has, or with `start`, that goes first and by the same way as all the rest. */
	const open = useEffectEvent((by: string, start: Entry | undefined) => {
		if (visit === undefined) return undefined;
		const asked = {
			...{ framers: framers(), local: tried.local },
			...{ start: start === undefined ? "" : by, base: start?.base ?? 0 },
		};
		const ask = () => run((ctx) => visit.open(asked, ctx));
		if (start === undefined) return ask();
		const work = async (moved: Moved) => {
			await hand(by, start.text, moved);
			return ask();
		};
		return sender.send(`open ${by}`, work, () => opening.current?.copies.by === by);
	});
	/** The one that is on its way to be opened. Asked for again, it is waited for, and nothing is sent twice. */
	const coming = useRef<{ readonly by: typeof visit; readonly answer: ReturnType<typeof open> }>(undefined);
	useEffect(() => {
		if (visit === undefined || person === undefined) return;
		let isCurrent = true;
		setError(undefined);
		void (async () => {
			if (coming.current?.by !== visit || tried.isPast === true) {
				const from = await settle(person, () => isCurrent);
				if (from === undefined || !isCurrent) return;
				const answer = open(from.by, from.start);
				const mine = { by: visit, answer };
				coming.current = mine;
				const forget = () => {
					if (coming.current === mine) coming.current = undefined;
				};
				void Promise.resolve(answer).then(forget, forget);
			}
			const done = await coming.current?.answer;
			if (!isCurrent || done === undefined) return;
			if (done.kind === "done") setOpened(done.value);
			else if (done.kind === "failed") setError(done.error);
		})().catch(() => isCurrent && setError(t("failed")));
		return () => {
			isCurrent = false;
		};
	}, [visit, person, tried, t]);
	// The panel closes, and the bridge with it. What isn't confirmed stays in the journal.
	useEffect(() => {
		if (visit === undefined) return;
		return () => void run((ctx) => visit.closed(ctx));
	}, [visit]);
	useEffect(
		() => () => {
			opening.current?.copies.end();
			opening.current?.release();
			opening.current = undefined;
		},
		[],
	);
	useEffect(() => {
		const heard = ({ source, data }: MessageEvent) => {
			const copies = opening.current?.copies;
			if (source === null || source !== frame.current?.contentWindow || copies === undefined) return;
			const said: unknown = data?.["pi-web"];
			const text = typeof data?.text === "string" ? data.text : undefined;
			if (said === "none") return setKnown("never");
			if (said === "got" && Number.isSafeInteger(data.rev)) copies.got(data.rev);
			else if (said === "stray" && text !== undefined) void copies.stray(text);
			else if (said === "saved" && text !== undefined) return void copies.saved(text);
			else if (said !== "again") return;
			setKnown("yes");
		};
		addEventListener("message", heard);
		return () => removeEventListener("message", heard);
	}, []);

	// What the server says is of this opening once it names it: before, it is still the one before's.
	const mine = now !== undefined && opened !== undefined && now.run === opened.run ? now : undefined;
	const entered = mine?.entered === true;
	const siteFailed = mine?.failed ?? "";
	// It stays on what came, also when Pi starts again and knows nothing of it.
	const [cameRun, setCameRun] = useState(0);
	if (mine?.came === true && cameRun !== mine.run) setCameRun(mine.run);
	const came = opened !== undefined && cameRun === opened.run;
	useEffect(() => {
		if (src === undefined || !tried.local || entered || came) return;
		const timer = setTimeout(
			() => setTried(({ round }) => ({ round: round + 1, local: false, isAnyway: false })),
			NEAR_MS,
		);
		return () => clearTimeout(timer);
	}, [src, entered, came, tried]);
	useEffect(() => {
		if (src === undefined || came || isBlocked || siteFailed !== "" || (tried.local && !entered)) return;
		const timer = setTimeout(() => setError(t("failed")), FAR_MS);
		return () => clearTimeout(timer);
	}, [src, came, isBlocked, siteFailed, entered, tried, t]);
	// Pi started again, or the plugin was updated: the bridge of before is gone, and the page needs the new one.
	const seen = useRef(0);
	const going = now?.run;
	useEffect(() => {
		if (opened === undefined || going === undefined) return;
		if (going === opened.run) seen.current = going;
		else if (going === 0 && seen.current === opened.run) {
			seen.current = 0;
			setTried(({ round, local }) => ({ round: round + 1, local, isAnyway: false }));
		}
	}, [opened, going]);
	// Said as it opens, before anything is played: that what is done here isn't copied, and why.
	const [isUnknown, setUnknown] = useState(false);
	const wasAsked = mine?.asked === true;
	useEffect(() => {
		setUnknown(false);
		// While the copy is on its way the page waits for it: there is nothing to say yet.
		if (!came || known !== "no" || (wasAsked && !isLoaded)) return;
		const timer = setTimeout(() => setUnknown(true), isLoaded ? KNOWN_MS : KNOWN_LATE_MS);
		return () => clearTimeout(timer);
	}, [came, known, isLoaded, wasAsked]);

	const { question } = copy;
	const choose = async (isMine: boolean) => {
		await opening.current?.copies.choose(isMine);
		// The other one is Pi's: it is opened with it. This one goes on, unless it was about to be opened.
		if (!isMine || waits.current) return again(!isMine || question?.kind === "silent");
		frame.current?.focus();
	};
	const openPast = () => setTried(({ round, local }) => ({ round: round + 1, local, isAnyway: true, isPast: true }));
	const waitMore = async () => {
		setWaits(false);
		await opening.current?.copies.choose(false);
	};
	const failed =
		error ??
		(hold.kind === "failed" ? hold.error : undefined) ??
		(siteFailed === "" ? undefined : t(siteFailed === "down" ? "down" : siteFailed === "big" ? "big" : "leadsAway"));
	return (
		<Panel bridged held={held} onReload={() => again(false, isLoopback())} page={frame}>
			{question?.kind === "newer" || question?.kind === "gone" ? (
				<Ask
					choices={[
						{
							text: t(question.kind === "gone" ? "startOver" : "useNewer"),
							mark: "use-newer",
							run: () => void choose(false),
						},
						{ text: t("keepThis"), mark: "keep-this", run: () => void choose(true) },
					]}
					data-web-newer=""
					key={`${question.entry.by} ${question.rev}`}
					text={t(question.kind, question.at, question.entry.at)}
				/>
			) : null}
			{question?.kind === "silent" ? (
				<Ask
					choices={[
						{ text: t("wait"), mark: "wait", run: () => void waitMore() },
						{ text: t("openAnyway"), mark: "open-anyway", run: () => void choose(false) },
					]}
					data-web-silent=""
					text={t("silent")}
				/>
			) : null}
			{!copy.isLate || question !== undefined ? null : !isWaiting ? (
				<Ask choices={[]} data-web-late="" key="late" text={t("late")} />
			) : src === undefined ? (
				<Ask
					choices={[{ text: t("openPast"), mark: "open-past", run: () => openPast() }]}
					data-web-late=""
					key="first"
					text={t("lateOpening")}
				/>
			) : (
				<Ask
					choices={[{ text: t("stay"), mark: "stay", run: () => setWaits(false) }]}
					data-web-late=""
					key="again"
					text={t("lateAgain")}
				/>
			)}
			{copy.isLoose ? <Ask choices={[]} data-web-loose="" text={t("loose")} /> : null}
			{copy.isBig ? <Ask choices={[]} data-web-big="" text={t("tooBig")} /> : null}
			{known === "never" || (isUnknown && !wasAsked) ? (
				<Ask choices={[]} data-web-unkept="" text={t("unkept")} />
			) : isUnknown ? (
				<Ask
					choices={[{ text: t("openAgain"), mark: "open-again", run: () => again() }]}
					data-web-lost=""
					text={t("lost")}
				/>
			) : null}
			{failed !== undefined ? (
				<div className={styles.note} data-web-failed="" role="alert">
					<ErrorLine text={failed} />
					<Button onClick={() => again(false, isLoopback())}>{t("retry")}</Button>
					<Button hierarchy="secondary" onClick={() => openOutside(held.data.site.address)}>
						{t("outside")}
					</Button>
				</div>
			) : (
				<div className={styles.stage}>
					{src === undefined ? null : (
						<Frame
							frame={frame}
							key={src}
							onBlocked={() => setBlockedSrc(src)}
							onLoaded={() => setLoaded(true)}
							src={src}
							thing={thing}
							workspace={workspace}
						/>
					)}
					{came || isBlocked || question !== undefined ? null : (
						<output className={styles.opening} data-web-opening="">
							<Text>{t("opening")}</Text>
						</output>
					)}
				</div>
			)}
		</Panel>
	);
}
