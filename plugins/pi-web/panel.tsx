// What a site's panel is made of: its bar, the frame, the lines over it and the whole screen.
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
import type { SiteId, SiteKind } from "./contract.ts";
import { messages } from "./messages.ts";
import styles from "./web.module.css";

/** No downloads, no dialogs, and no way to move Pi's window. */
const SANDBOX =
	"allow-scripts allow-same-origin allow-forms allow-pointer-lock allow-popups allow-popups-to-escape-sandbox";
const ALLOW = "autoplay; fullscreen; gamepad";

export const SITE_READ = ["site", "mine"] as const;
type Held = Pick<ThingViewProps<typeof SiteKind, typeof SITE_READ>, "held">;
export type SiteProps = Held & { readonly workspace: WorkspaceId; readonly thing: SiteId };
export const openOutside = (address: string): void => void open(address, "_blank", "noopener,noreferrer");

type Choice = { readonly text: string; readonly mark: string; readonly run: () => void };
type AskProps = { readonly text: string; readonly choices: readonly Choice[] } & { [mark: `data-${string}`]: string };
/** A press meant for the game, on what just appeared over it, chooses nothing. */
const SETTLES_MS = 700;
/** A line over the site, and what may be done about it once the person had the time to see it. */
export function Ask({ text, choices, ...marks }: AskProps) {
	const [isSettled, setSettled] = useState(false);
	useEffect(() => {
		const timer = setTimeout(() => setSettled(true), SETTLES_MS);
		return () => clearTimeout(timer);
	}, []);
	return (
		<div {...marks} className={styles.ask} role="alert">
			<Text>{text}</Text>
			{choices.length === 0 ? null : (
				<span className={styles.choices}>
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
				</span>
			)}
		</div>
	);
}
/** Tells the bridge's script in the page whether it is looked at: hidden, a page rests. */
export function say(frame: RefObject<HTMLIFrameElement | null>, isShown: boolean): void {
	frame.current?.contentWindow?.postMessage({ "pi-web": isShown ? "shown" : "hidden" }, "*");
}

type FrameProps = {
	readonly frame: RefObject<HTMLIFrameElement | null>;
	readonly src: string;
	readonly workspace: WorkspaceId;
	readonly thing: SiteId;
	readonly onLoaded?: () => void;
	/** Pi's page doesn't frame it yet: in its place there is what to do about it. */
	readonly onBlocked?: () => void;
};
export function Frame({ frame, src, workspace, thing, onLoaded, onBlocked }: FrameProps) {
	const { t } = useMessages(messages);
	const located = useLocate(useMemo(() => ({ kind: "thing", workspace, thing }) as const, [workspace, thing]));
	const isShown = usePaneShown();
	useEffect(() => say(frame, isShown), [frame, isShown]);
	// Pi's page only frames what was there as it loaded: a site added since waits for it to load again.
	const [isBlocked, setBlocked] = useState(false);
	const tellBlocked = useEffectEvent(() => onBlocked?.());
	useLayoutEffect(() => {
		const blocked = ({ effectiveDirective, blockedURI }: SecurityPolicyViolationEvent) => {
			if (effectiveDirective === "frame-src" && blockedURI !== "" && src.startsWith(blockedURI)) {
				setBlocked(true);
				tellBlocked();
			}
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
export function Panel({ held, bridged = false, onReload, page, children }: PanelProps) {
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
	// Before it is drawn: there and back, what is seen is where it takes a press.
	useLayoutEffect(() => {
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
