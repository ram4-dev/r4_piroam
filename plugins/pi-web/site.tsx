// A site in its panel. The frame has an origin of its own (the site's, or its bridge's) and a sandbox: it reads nothing
// of Pi and can't move its window.
import { Button, IconButton, Text } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	CloseIcon,
	ErrorLine,
	InfoIcon,
	KeepIcon,
	KeepOffIcon,
	locatedThing,
	OpenInFullIcon,
	OpenInNewIcon,
	RefreshIcon,
	type ThingViewProps,
	useAction,
	useHeld,
	useLocate,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { usePaneShown } from "@earendil-works/pi-roam/v1/web/layout";
import {
	type ReactNode,
	type RefObject,
	useEffect,
	useEffectEvent,
	useId,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { RESCUE_PART, type SiteId, type SiteKind, Visit } from "./contract.ts";
import { messages } from "./messages.ts";
import styles from "./web.module.css";

export const SITE_READ = ["site", "mine"] as const;
/** No downloads, no dialogs, and no way to move Pi's window. */
const SANDBOX =
	"allow-scripts allow-same-origin allow-forms allow-pointer-lock allow-popups allow-popups-to-escape-sandbox";
const ALLOW = "autoplay; fullscreen; gamepad";

type Props = ThingViewProps<typeof SiteKind, typeof SITE_READ>;
export function SiteScreen({ held, workspace, thing }: Props) {
	const { t } = useMessages(messages);
	const { site } = held.data;
	const read = held.can.read;
	const action = useAction(held);
	const check = useEffectEvent(() => {
		if (read !== undefined) void action.overlap((ctx) => read.check(ctx));
	});
	useEffect(() => check(), []);
	const [isPhone] = useState(() => matchMedia("(pointer: coarse) and (width < 48rem)").matches);
	if (isPhone) return <Outside address={site.address} why={t("phone")} />;
	// Pi's own address in a frame of Pi's would be Pi itself, with the person signed in.
	if (site.way === "outside" || new URL(site.address).origin === location.origin)
		return <Outside address={site.address} why={t("signIn")} />;
	return site.way === "direct" ? (
		<Direct held={held} thing={thing as SiteId} workspace={workspace} />
	) : (
		<Bridged held={held} thing={thing as SiteId} workspace={workspace} />
	);
}

const openOutside = (address: string): void => void open(address, "_blank", "noopener,noreferrer");
function Outside({ address, why }: { readonly address: string; readonly why: string }) {
	const { t } = useMessages(messages);
	return (
		<div className={styles.note} data-web-outside="">
			<Text>{why}</Text>
			<Button onClick={() => openOutside(address)}>{t("outside")}</Button>
		</div>
	);
}

type Held = Pick<Props, "held">;
function Direct({ held, workspace, thing }: BridgedProps) {
	const frame = useRef<HTMLIFrameElement>(null);
	const [round, setRound] = useState(0);
	return (
		<Panel held={held} onReload={() => setRound((now) => now + 1)} page={frame}>
			<Frame frame={frame} key={round} src={held.data.site.address} thing={thing} workspace={workspace} />
		</Panel>
	);
}

/** A browser's own machine, where the bridge is reached without going out. */
const isLoopback = () => /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
/** Every page around the frame: each must be let frame it. */
function framers(): string[] {
	const above = location.ancestorOrigins === undefined ? [] : [...location.ancestorOrigins];
	if (above.length === 0 && window !== top) above.push(URL.parse(document.referrer)?.origin ?? "");
	return [...new Set([location.origin, ...above])].filter((origin) => origin !== "").slice(0, 4);
}
const VISIT = ["run", "entered", "came", "failed", "keeps", "newer", "tooBig"] as const;
/** How long until a bridge on this machine is taken for out of reach, and a site for one that doesn't come. */
const NEAR_MS = 6_000;
const FAR_MS = 25_000;
/** The most that waiting for the page's last copy holds up what the person asked for. */
const FLUSH_MS = 4_000;
/** How long a page has to say that it can be copied: once it is whole, and in any case. */
const KEEPS_MS = 1_500;
const KEEPS_LATE_MS = 10_000;
/** A network that fails for a moment is no news. */
const FAILURES = 3;
/** A press meant for the game, on what just appeared over it, chooses nothing. */
const SETTLES_MS = 700;

/** What the page has that Pi couldn't keep. */
type Left = { readonly why: "failed" | "refused" | "newer"; readonly text: string; readonly base: number };
/** One opening after another. `left`: what is done with what wasn't kept: asked, put over the newer one, or dropped. */
type Try = { readonly round: number; readonly local: boolean; readonly left: "ask" | "over" | "drop" };

/** Hears the bridge's script in the page, and only it. */
function usePage(frame: RefObject<HTMLIFrameElement | null>) {
	const left = useRef<Left>(undefined);
	const [failures, setFailures] = useState(0);
	useEffect(() => {
		const heard = ({ source, data }: MessageEvent) => {
			if (source === null || source !== frame.current?.contentWindow) return;
			const said: unknown = data?.["pi-web"];
			if (said === "kept") {
				left.current = undefined;
				setFailures(0);
			}
			if (said !== "lost" || typeof data.text !== "string" || !Number.isSafeInteger(data.base)) return;
			left.current = { why: data.why, text: data.text, base: data.base };
			setFailures((now) => (data.why === "newer" ? 0 : data.why === "refused" ? FAILURES : now + 1));
		};
		addEventListener("message", heard);
		return () => removeEventListener("message", heard);
	}, [frame]);
	/** What it saved last is in Pi, or in `left`, once this ends. */
	const flush = () =>
		new Promise<void>((resolve) => {
			const page = frame.current?.contentWindow;
			if (page == null) return resolve();
			const end = () => {
				removeEventListener("message", flushed);
				clearTimeout(timer);
				resolve();
			};
			const flushed = ({ source, data }: MessageEvent) => {
				if (source === page && data?.["pi-web"] === "flushed") end();
			};
			const timer = setTimeout(end, FLUSH_MS);
			addEventListener("message", flushed);
			page.postMessage({ "pi-web": "flush" }, "*");
		});
	return { left, flush, isLost: failures >= FAILURES, settle: () => setFailures(0) };
}

type BridgedProps = Held & { readonly workspace: WorkspaceId; readonly thing: SiteId };
function Bridged({ held, workspace, thing }: BridgedProps) {
	const { t } = useMessages(messages);
	const frame = useRef<HTMLIFrameElement>(null);
	const params = useMemo(() => ({ workspace, site: thing, visit: newVisit() }), [workspace, thing]);
	const hold = useHeld(Visit, params, VISIT);
	const visit = hold.kind === "ready" ? hold.held.plain : undefined;
	const now = hold.kind === "ready" ? hold.held.data : undefined;
	const action = useAction(visit);
	const run = useEffectEvent(action.overlap);
	const page = usePage(frame);
	const [tried, setTried] = useState<Try>(() => ({ round: 0, local: isLoopback(), left: "ask" }));
	const [opened, setOpened] = useState<{ readonly url: string; readonly run: number }>();
	const src = opened?.url;
	const [error, setError] = useState<string>();
	/** Another device's, newer than what this panel still had as its bridge went. */
	const [newerLeft, setNewerLeft] = useState(0);
	const [isLoaded, setLoaded] = useState(false);
	const again = (left: Try["left"] = "ask", local = isLoopback()) =>
		setTried(({ round }) => ({ round: round + 1, local, left }));

	/** Whether the site may be opened again: nothing that this panel had would be lost by it. */
	const settle = useEffectEvent(async (isCurrent: () => boolean): Promise<boolean> => {
		if (visit === undefined) return false;
		if (tried.left === "ask") await page.flush();
		const { current: left } = page.left;
		if (left !== undefined && tried.left !== "drop") {
			const base = tried.left === "over" ? -1 : left.base;
			let newer = 0;
			for (let at = 0; at < left.text.length; at += RESCUE_PART) {
				const part = left.text.slice(at, at + RESCUE_PART);
				const last = at + RESCUE_PART >= left.text.length;
				const done = await run((ctx) => visit.rescue({ part, at, last, base }, ctx));
				if (!isCurrent()) return false;
				if (done.kind !== "done") {
					setError(t("notKept"));
					return false;
				}
				newer = done.value.newer;
			}
			if (newer > 0) {
				setNewerLeft(newer);
				return false;
			}
		}
		page.left.current = undefined;
		page.settle();
		return isCurrent();
	});
	useEffect(() => {
		if (visit === undefined) return;
		let isCurrent = true;
		setError(undefined);
		setNewerLeft(0);
		void (async () => {
			if (!(await settle(() => isCurrent)) || !isCurrent) return;
			setOpened(undefined);
			setLoaded(false);
			const done = await run((ctx) => visit.open({ framers: framers(), local: tried.local }, ctx));
			if (!isCurrent) return;
			if (done.kind === "done") setOpened(done.value);
			else if (done.kind === "failed") setError(done.error);
		})();
		return () => {
			isCurrent = false;
		};
	}, [visit, tried]);
	// The panel closes, and the bridge with it.
	useEffect(() => {
		if (visit === undefined) return;
		return () => void run((ctx) => visit.closed(ctx));
	}, [visit]);

	// What the server says is of this opening once it names it: before, it is still the one before's.
	const mine = now !== undefined && opened !== undefined && now.run === opened.run ? now : undefined;
	const entered = mine?.entered === true;
	const came = mine?.came === true;
	const siteFailed = mine?.failed ?? "";
	useEffect(() => {
		if (src === undefined || !tried.local || entered) return;
		const timer = setTimeout(
			() => setTried(({ round }) => ({ round: round + 1, local: false, left: "ask" })),
			NEAR_MS,
		);
		return () => clearTimeout(timer);
	}, [src, entered, tried]);
	useEffect(() => {
		if (src === undefined || came || siteFailed !== "" || (tried.local && !entered)) return;
		const timer = setTimeout(() => setError(t("failed")), FAR_MS);
		return () => clearTimeout(timer);
	}, [src, came, siteFailed, entered, tried, t]);
	// Pi started again, or the plugin was updated: the bridge of before is gone, and the page needs the new one.
	const seen = useRef(0);
	const going = now?.run;
	useEffect(() => {
		if (opened === undefined || going === undefined) return;
		if (going === opened.run) seen.current = going;
		else if (going === 0 && seen.current === opened.run)
			setTried(({ round, local }) => ({ round: round + 1, local, left: "ask" }));
	}, [opened, going]);
	// Not every site lets itself be copied: said as it opens, before anything is played.
	const keeps = mine?.keeps === true;
	const [isUnkept, setUnkept] = useState(false);
	useEffect(() => {
		setUnkept(false);
		if (!came || keeps) return;
		const timer = setTimeout(() => setUnkept(true), isLoaded ? KEEPS_MS : KEEPS_LATE_MS);
		return () => clearTimeout(timer);
	}, [came, keeps, isLoaded]);

	const newer = newerLeft === 0 ? (mine?.newer ?? 0) : newerLeft;
	const keepThis = async () => {
		if (newerLeft !== 0) again("over", tried.local);
		else if (visit !== undefined) {
			const done = await action.overlap((ctx) => visit.keepThis(ctx));
			if (done.kind === "done") page.left.current = undefined;
		}
		frame.current?.focus();
	};
	const failed =
		error ??
		(hold.kind === "failed" ? hold.error : undefined) ??
		(siteFailed === "" ? undefined : t(siteFailed === "down" ? "down" : siteFailed === "big" ? "big" : "leadsAway"));
	return (
		<Panel bridged held={held} onReload={() => again()} page={frame}>
			{newer === 0 ? null : (
				<Ask
					data-web-newer=""
					choices={[
						{ text: t("useNewer"), mark: "use-newer", run: () => again("drop", tried.local) },
						{ text: t("keepThis"), mark: "keep-this", run: () => void keepThis() },
					]}
					text={t("newer", newer)}
				/>
			)}
			{page.isLost && newer === 0 ? (
				<Ask
					data-web-lost=""
					choices={[{ text: t("openAgain"), mark: "open-again", run: () => again("ask", tried.local) }]}
					text={t("lost")}
				/>
			) : null}
			{mine?.tooBig === true ? <Ask choices={[]} text={t("tooBig")} /> : null}
			{isUnkept ? <Ask data-web-unkept="" choices={[]} text={t("unkept")} /> : null}
			{failed !== undefined ? (
				<div className={styles.note} data-web-failed="" role="alert">
					<ErrorLine text={failed} />
					<Button onClick={() => again()}>{t("retry")}</Button>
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
							onLoaded={() => setLoaded(true)}
							src={src}
							thing={thing}
							workspace={workspace}
						/>
					)}
					{came ? null : (
						<output className={styles.opening} data-web-opening="">
							<Text>{t("opening")}</Text>
						</output>
					)}
				</div>
			)}
		</Panel>
	);
}

type Choice = { readonly text: string; readonly mark: string; readonly run: () => void };
type AskProps = { readonly text: string; readonly choices: readonly Choice[] } & { [mark: `data-${string}`]: string };
/** A line over the site, and what may be done about it once the person had the time to see it. */
function Ask({ text, choices, ...marks }: AskProps) {
	const [isSettled, setSettled] = useState(false);
	useEffect(() => {
		const timer = setTimeout(() => setSettled(true), SETTLES_MS);
		return () => clearTimeout(timer);
	}, []);
	return (
		<div {...marks} className={styles.ask} role="alert">
			<Text>{text}</Text>
			{choices.map(({ text: name, mark, run }, at) => (
				<Button
					{...{ [`data-web-${mark}`]: "" }}
					density="compact"
					disabled={!isSettled}
					hierarchy={at === 0 ? "primary" : "secondary"}
					key={mark}
					onClick={run}
				>
					{name}
				</Button>
			))}
		</div>
	);
}
/** Unguessable: it is what the server knows this panel by. */
const newVisit = (): string =>
	Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");

/** Tells the bridge's script in the page whether it is looked at: hidden, a page rests. */
function say(frame: RefObject<HTMLIFrameElement | null>, isShown: boolean): void {
	frame.current?.contentWindow?.postMessage({ "pi-web": isShown ? "shown" : "hidden" }, "*");
}

type FrameProps = {
	readonly frame: RefObject<HTMLIFrameElement | null>;
	readonly src: string;
	readonly workspace: WorkspaceId;
	readonly thing: SiteId;
	readonly onLoaded?: () => void;
};
function Frame({ frame, src, workspace, thing, onLoaded }: FrameProps) {
	const { t } = useMessages(messages);
	const located = useLocate(useMemo(() => ({ kind: "thing", workspace, thing }) as const, [workspace, thing]));
	const isShown = usePaneShown();
	useEffect(() => say(frame, isShown), [frame, isShown]);
	// Pi's page only frames what was there as it loaded: a site added since waits for it to load again.
	const [isBlocked, setBlocked] = useState(false);
	useLayoutEffect(() => {
		const blocked = ({ effectiveDirective, blockedURI }: SecurityPolicyViolationEvent) => {
			if (effectiveDirective === "frame-src" && blockedURI !== "" && src.startsWith(blockedURI)) setBlocked(true);
		};
		document.addEventListener("securitypolicyviolation", blocked);
		return () => document.removeEventListener("securitypolicyviolation", blocked);
	}, [src]);
	if (isBlocked)
		return (
			<div className={styles.note} data-web-blocked="">
				<Text>{t("reloadPi")}</Text>
				<Button data-web-reload-pi="" onClick={() => location.reload()}>
					{t("reloadPiNow")}
				</Button>
			</div>
		);
	return (
		<iframe
			allow={ALLOW}
			className={styles.frame}
			data-web-frame=""
			onLoad={() => {
				say(frame, isShown);
				onLoaded?.();
				// The keys are the site's from the start, unless the person is writing somewhere else.
				if (isShown && document.activeElement?.closest("input, textarea, [contenteditable], [role=dialog]") == null)
					frame.current?.focus();
			}}
			ref={frame}
			referrerPolicy="no-referrer"
			sandbox={SANDBOX}
			src={src}
			title={locatedThing(located)?.name ?? t("view")}
		/>
	);
}

type PanelProps = Held & {
	readonly bridged?: boolean;
	readonly onReload: () => void;
	readonly page: RefObject<HTMLIFrameElement | null>;
	readonly children: ReactNode;
};
function Panel({ held, bridged = false, onReload, page, children }: PanelProps) {
	const { t } = useMessages(messages);
	const { site, mine } = held.data;
	const read = held.can.read;
	const action = useAction(held);
	const box = useRef<HTMLDivElement>(null);
	const { isFull, toggle } = useFull(box, page);
	const [isTold, setTold] = useState(false);
	const why = useId();
	return (
		<div className={styles.view} data-full={isFull ? "" : undefined} data-web-view={site.way} ref={box}>
			<div className={styles.bar}>
				{bridged ? (
					<button
						aria-controls={why}
						aria-expanded={isTold}
						className={styles.bridged}
						data-web-bridged=""
						onClick={() => setTold(!isTold)}
						type="button"
					>
						<InfoIcon />
						<span className={styles.long}>{t("bridgedWhy")}</span>
						<span className={styles.short}>{t("bridged")}</span>
					</button>
				) : null}
				<span className={styles.space} />
				<IconButton
					aria-label={mine.pinned ? t("unpin") : t("pin")}
					data-web-pin={mine.pinned ? "on" : "off"}
					onClick={() => read !== undefined && void action.run((ctx) => read.pin({ on: !mine.pinned }, ctx))}
					title={mine.pinned ? t("unpin") : t("pin")}
				>
					{mine.pinned ? <KeepOffIcon /> : <KeepIcon />}
				</IconButton>
				<IconButton aria-label={t("reload")} data-web-reload="" onClick={onReload} title={t("reload")}>
					<RefreshIcon />
				</IconButton>
				<IconButton
					aria-label={t("outside")}
					data-web-open-outside=""
					onClick={() => openOutside(site.address)}
					title={t("outside")}
				>
					<OpenInNewIcon />
				</IconButton>
				<IconButton aria-label={t("full")} data-web-full="" onClick={toggle} title={t("full")}>
					<OpenInFullIcon />
				</IconButton>
			</div>
			{isTold ? (
				<p className={styles.why} id={why}>
					{t("bridgedWhy")}
				</p>
			) : null}
			<ErrorLine text={action.error} />
			{children}
			{isFull ? (
				<button
					aria-label={t("leaveFull")}
					className={styles.leave}
					data-web-leave=""
					onClick={toggle}
					type="button"
				>
					<CloseIcon />
				</button>
			) : null}
		</div>
	);
}

/**
 * The panel over the whole screen, or over Pi's window where a browser or an app gives no screen. The frame stays where
 * it is in the page: moved, it would start over.
 */
function useFull(box: RefObject<HTMLDivElement | null>, page: RefObject<HTMLIFrameElement | null>) {
	const [isFull, setFull] = useState<"screen" | "window">();
	useEffect(() => {
		const { current: shown } = box;
		if (isFull === undefined || shown === null) return;
		if (isFull === "screen") {
			const changed = () => document.fullscreenElement === null && setFull(undefined);
			document.addEventListener("fullscreenchange", changed);
			return () => document.removeEventListener("fullscreenchange", changed);
		}
		shown.popover = "manual";
		shown.showPopover();
		// What it covers takes no focus and no press until it is back.
		const covered: Element[] = [];
		for (let at: Element | null = shown; at !== null && at !== document.body; at = at.parentElement)
			for (const each of at.parentElement?.children ?? [])
				if (each !== at && !each.hasAttribute("inert")) covered.push(each);
		for (const each of covered) each.setAttribute("inert", "");
		// Escape leaves, as it does a whole screen: from here, and from a page that came through the bridge.
		const pressed = (event: KeyboardEvent) => {
			if (event.key !== "Escape") return;
			event.stopPropagation();
			setFull(undefined);
		};
		const heard = ({ source, data }: MessageEvent) => {
			if (source !== null && source === page.current?.contentWindow && data?.["pi-web"] === "escape")
				setFull(undefined);
		};
		addEventListener("keydown", pressed, true);
		addEventListener("message", heard);
		return () => {
			removeEventListener("keydown", pressed, true);
			removeEventListener("message", heard);
			for (const each of covered) each.removeAttribute("inert");
			shown.popover = null;
		};
	}, [isFull, box, page]);
	// The keys go on being the site's, there and back.
	const was = useRef(isFull);
	useEffect(() => {
		if (was.current !== isFull) page.current?.focus();
		was.current = isFull;
	}, [isFull, page]);
	const toggle = async () => {
		if (isFull === undefined) {
			const isScreen =
				document.fullscreenEnabled &&
				(await box.current?.requestFullscreen().then(
					() => true,
					() => false,
				));
			setFull(isScreen === true ? "screen" : "window");
		} else {
			if (document.fullscreenElement !== null) await document.exitFullscreen();
			setFull(undefined);
		}
	};
	return { isFull: isFull !== undefined, toggle: () => void toggle() };
}
