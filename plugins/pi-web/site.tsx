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
	OpenInFullIcon,
	OpenInNewIcon,
	RefreshIcon,
	type ThingViewProps,
	useAction,
	useHeld,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { usePaneShown } from "@earendil-works/pi-roam/v1/web/layout";
import {
	type ReactNode,
	type RefObject,
	useEffect,
	useEffectEvent,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { type SiteId, type SiteKind, Visit } from "./contract.ts";
import { messages } from "./messages.ts";
import styles from "./web.module.css";

export const SITE_READ = ["site", "mine"] as const;
const DAY_MS = 24 * 60 * 60_000;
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
		if (read !== undefined && Date.now() - site.checkedAt > DAY_MS) void action.overlap((ctx) => read.check(ctx));
	});
	useEffect(() => check(), []);
	const [isPhone] = useState(() => matchMedia("(pointer: coarse) and (width < 48rem)").matches);
	if (isPhone) return <Outside address={site.address} why={t("phone")} />;
	// Pi's own address in a frame of Pi's would be Pi itself, with the person signed in.
	if (site.way === "outside" || new URL(site.address).origin === location.origin)
		return <Outside address={site.address} why={t("signIn")} />;
	return site.way === "direct" ? (
		<Direct held={held} />
	) : (
		<Bridged held={held} thing={thing as SiteId} workspace={workspace} />
	);
}

function Outside({ address, why }: { readonly address: string; readonly why: string }) {
	const { t } = useMessages(messages);
	return (
		<div className={styles.note} data-web-outside="">
			<Text>{why}</Text>
			<Button onClick={() => open(address, "_blank", "noopener,noreferrer")}>{t("outside")}</Button>
		</div>
	);
}

type Held = Pick<Props, "held">;
function Direct({ held }: Held) {
	const frame = useRef<HTMLIFrameElement>(null);
	const [round, setRound] = useState(0);
	return (
		<Panel held={held} onReload={() => setRound((now) => now + 1)}>
			<Frame frame={frame} key={round} src={held.data.site.address} />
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
const VISIT = ["run", "entered", "newer", "tooBig"] as const;
/** How long until a bridge on this machine is taken for out of reach, and one on the internet. */
const NEAR_MS = 6_000;
const FAR_MS = 25_000;
/** What the page has unsaved is on its way to Pi in this time. */
const LAST_COPY_MS = 400;

type Try = { readonly round: number; readonly local: boolean };
function Bridged({ held, workspace, thing }: Held & { readonly workspace: WorkspaceId; readonly thing: SiteId }) {
	const { t } = useMessages(messages);
	const frame = useRef<HTMLIFrameElement>(null);
	const params = useMemo(() => ({ workspace, site: thing, visit: newVisit() }), [workspace, thing]);
	const hold = useHeld(Visit, params, VISIT);
	const visit = hold.kind === "ready" ? hold.held.plain : undefined;
	const now = hold.kind === "ready" ? hold.held.data : undefined;
	const action = useAction(visit);
	const run = useEffectEvent(action.overlap);
	const [tried, setTried] = useState<Try>(() => ({ round: 0, local: isLoopback() }));
	const [opened, setOpened] = useState<{ readonly url: string; readonly run: number }>();
	const src = opened?.url;
	const [error, setError] = useState<string>();
	const again = (local = isLoopback()) => setTried(({ round }) => ({ round: round + 1, local }));

	useEffect(() => {
		if (visit === undefined) return;
		let current = true;
		setOpened(undefined);
		setError(undefined);
		void run((ctx) => visit.open({ framers: framers(), local: tried.local }, ctx)).then((done) => {
			if (!current) return;
			if (done.kind === "done") setOpened(done.value);
			else if (done.kind === "failed") setError(done.error);
		});
		return () => {
			current = false;
		};
	}, [visit, tried]);
	// The panel closes, and the bridge with it.
	useEffect(() => {
		if (visit === undefined) return;
		return () => void run((ctx) => visit.closed(ctx));
	}, [visit]);

	const entered = now?.entered === true;
	useEffect(() => {
		if (src === undefined || entered) return;
		const timer = setTimeout(
			() => (tried.local ? setTried(({ round }) => ({ round: round + 1, local: false })) : setError(t("failed"))),
			tried.local ? NEAR_MS : FAR_MS,
		);
		return () => clearTimeout(timer);
	}, [src, entered, tried, t]);
	// Pi started again, or the plugin was updated: the bridge of before is gone, and the page needs the new one.
	const seen = useRef(0);
	const going = now?.run;
	useEffect(() => {
		if (opened === undefined || going === undefined) return;
		if (going === opened.run) seen.current = going;
		else if (going === 0 && seen.current === opened.run)
			setTried(({ round, local }) => ({ round: round + 1, local }));
	}, [opened, going]);

	const reload = async (local?: boolean) => {
		say(frame, false);
		await new Promise((resolve) => setTimeout(resolve, LAST_COPY_MS));
		again(local);
	};
	const failed = error ?? (hold.kind === "failed" ? hold.error : undefined);
	return (
		<Panel bridged held={held} onReload={() => void reload()}>
			{now === undefined || now.newer === 0 ? null : (
				<div className={styles.ask} data-web-newer="" role="alert">
					<Text>{t("newer", now.newer)}</Text>
					<Button data-web-use-newer="" density="compact" onClick={() => again(tried.local)}>
						{t("useNewer")}
					</Button>
					<Button
						data-web-keep-this=""
						density="compact"
						hierarchy="secondary"
						onClick={() => visit !== undefined && void action.overlap((ctx) => visit.keepThis(ctx))}
					>
						{t("keepThis")}
					</Button>
				</div>
			)}
			{now?.tooBig === true ? (
				<output className={styles.ask}>
					<Text>{t("tooBig")}</Text>
				</output>
			) : null}
			{failed !== undefined ? (
				<div className={styles.note} data-web-failed="">
					<ErrorLine text={failed} />
					<Button onClick={() => again()}>{t("retry")}</Button>
				</div>
			) : src === undefined ? (
				<div className={styles.note} data-web-opening="">
					<Text>{t("opening")}</Text>
				</div>
			) : (
				<Frame frame={frame} key={src} src={src} />
			)}
		</Panel>
	);
}
/** Unguessable: it is what the server knows this panel by. */
const newVisit = (): string =>
	Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");

/** Tells the bridge's script in the page whether it is looked at: hidden, a page rests. */
function say(frame: RefObject<HTMLIFrameElement | null>, isShown: boolean): void {
	frame.current?.contentWindow?.postMessage({ "pi-web": isShown ? "shown" : "hidden" }, "*");
}

type FrameProps = { readonly frame: RefObject<HTMLIFrameElement | null>; readonly src: string };
function Frame({ frame, src }: FrameProps) {
	const { t } = useMessages(messages);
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
				// The keys are the site's from the start, unless the person is writing somewhere else.
				if (isShown && document.activeElement?.closest("input, textarea, [contenteditable], [role=dialog]") == null)
					frame.current?.focus();
			}}
			ref={frame}
			referrerPolicy="no-referrer"
			sandbox={SANDBOX}
			src={src}
			title={t("view")}
		/>
	);
}

type PanelProps = Held & {
	readonly bridged?: boolean;
	readonly onReload: () => void;
	readonly children: ReactNode;
};
function Panel({ held, bridged = false, onReload, children }: PanelProps) {
	const { t } = useMessages(messages);
	const { site, mine } = held.data;
	const read = held.can.read;
	const action = useAction(held);
	const box = useRef<HTMLDivElement>(null);
	const { isFull, toggle } = useFull(box);
	return (
		<div className={styles.view} data-full={isFull ? "" : undefined} data-web-view={site.way} ref={box}>
			<div className={styles.bar}>
				{bridged ? (
					<span className={styles.bridged} data-web-bridged="" title={t("bridgedWhy")}>
						<InfoIcon />
						<span className={styles.long}>{t("bridgedWhy")}</span>
						<span className={styles.short}>{t("bridged")}</span>
					</span>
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
					onClick={() => open(site.address, "_blank", "noopener,noreferrer")}
					title={t("outside")}
				>
					<OpenInNewIcon />
				</IconButton>
				<IconButton aria-label={t("full")} data-web-full="" onClick={toggle} title={t("full")}>
					<OpenInFullIcon />
				</IconButton>
			</div>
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
function useFull(box: RefObject<HTMLDivElement | null>) {
	const [isFull, setFull] = useState(false);
	useEffect(() => {
		const changed = () => {
			if (document.fullscreenElement === null && box.current?.popover !== "manual") setFull(false);
		};
		document.addEventListener("fullscreenchange", changed);
		return () => document.removeEventListener("fullscreenchange", changed);
	}, [box]);
	const toggle = async () => {
		const shown = box.current;
		if (shown === null) return;
		if (isFull) {
			if (document.fullscreenElement !== null) await document.exitFullscreen();
			shown.popover = null;
			setFull(false);
		} else {
			const isScreen =
				document.fullscreenEnabled &&
				(await shown.requestFullscreen().then(
					() => true,
					() => false,
				));
			if (!isScreen) {
				shown.popover = "manual";
				shown.showPopover();
			}
			setFull(true);
		}
		shown.querySelector("iframe")?.focus();
	};
	return { isFull, toggle: () => void toggle() };
}
