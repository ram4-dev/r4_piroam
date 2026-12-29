// The page's words for what the server says in codes.
import { formatTime, type Messages, type Translator } from "@earendil-works/pi-roam/v1";
import type { Grant, Lasts, LogRow, Mode, Trouble } from "./contract.ts";
import { messages } from "./messages.ts";

export type T = typeof messages extends Messages<infer N, infer M> ? Translator<N, M> : never;

export const when = (at: number): string => {
	const today = new Date(at).toDateString() === new Date().toDateString();
	return formatTime(at, {
		...(today ? {} : { day: "numeric", month: "short" }),
		...{ hour: "2-digit", minute: "2-digit", hourCycle: "h23" },
	});
};

const TROUBLES = {
	admin: "troubleAdmin",
	system: "troubleSystem",
	program: "troubleProgram",
	bwrap: "troubleBwrap",
	folder: "troubleFolder",
	wide: "troubleWide",
	offline: "troubleOffline",
} as const;

export function troubleOf({ why, detail }: Trouble, t: T): string {
	if (why === "") return "";
	if (why === "terminals" || why === "pi-env") return t("troubleTerminals");
	if (why === "gone") return t("troubleGone");
	const key = TROUBLES[why as keyof typeof TROUBLES];
	return key === undefined ? t("troubleOther", why, detail) : t(key, detail);
}

/** The same for a refusal the server gives, which the page says in the reader's language. */
export function refusalOf({ why, detail }: Trouble) {
	if (why === "terminals" || why === "pi-env") return messages.message("troubleTerminals");
	const key = TROUBLES[why as keyof typeof TROUBLES];
	return key === undefined ? messages.message("troubleOther", why, detail) : messages.message(key, detail);
}

const MODE_WORDS = { read: "addRead", write: "addWrite" } as const;
/** Short: a path as long as they come goes in the note, which wraps. */
export const grantTitle = ({ mode, what }: Grant, t: T): string =>
	mode === "port" ? t("port", what) : t(MODE_WORDS[mode]);

export function grantNote(grant: Grant, machine: string, t: T): string {
	const whose = grant.session === "" ? t("everySession", machine) : t("oneSession", grant.name);
	const until = grant.until === 0 ? t("always") : t("until", when(grant.until));
	const what = grant.mode === "port" ? "" : grant.what;
	return [what, `${whose}, ${until}`, `${grant.who || t("someone")}, ${when(grant.at)}`, grant.why]
		.filter(Boolean)
		.join(" · ");
}

export function lastsOf(lasts: Lasts, machine: string, t: T): string {
	return lasts === "machine" ? t("machine", machine) : t(lasts);
}

export function logLine({ act, who, name, what }: LogRow, t: T): string {
	const by = who || t("someone");
	const [, mode, thing] = /^(read|write|port) (.*?)(?: \((?:hour|session|machine)\))?$/.exec(what) ?? [];
	const opened = mode === undefined ? what : t(mode as Mode, thing ?? "");
	if (act === "on" || act === "off" || act === "free") return t(act, name, by);
	if (act === "shut") return t("shutLog", name, by);
	if (act === "accounts") return t("accountsLog", name, by, what || t("none"));
	return act === "ended" ? t("ended", name, "", opened) : t(act, name, by, opened);
}

/** Where keys usually are: said to whoever is about to open it. */
export const isSecret = (what: string): boolean =>
	/\/\.(ssh|gnupg|aws|kube|docker|config\/(?!git\b)|netrc|env|pi|claude|codex|vault)|credential|secret|token|\.pem$|id_(rsa|ed25519)|keyring/i.test(
		what,
	);
