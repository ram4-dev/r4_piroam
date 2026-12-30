// The page's words for what the server says in codes.
import type { Messages, Translator } from "@earendil-works/pi-roam/v1";
import type { Grant, Lasts, LogRow, Trouble } from "./contract.ts";
import { messages } from "./messages.ts";

export type T = typeof messages extends Messages<infer N, infer M> ? Translator<N, M> : never;

const TROUBLES = {
	admin: "troubleAdmin",
	system: "troubleSystem",
	program: "troubleProgram",
	bwrap: "troubleBwrap",
	folder: "troubleFolder",
	wide: "troubleWide",
	disk: "troubleDisk",
	gone: "repoGone",
	git: "repoGit",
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
	const until = grant.until === 0 ? t("always") : t("until", grant.until);
	const what = grant.mode === "port" ? "" : grant.what;
	const by = `${grant.who || t("someone")}, ${t("moment", grant.at)}`;
	return [what, `${whose}, ${until}`, by, grant.why].filter(Boolean).join(" · ");
}

export function lastsOf(lasts: Lasts, machine: string, t: T): string {
	return lasts === "machine" ? t("machine", machine) : t(lasts);
}

/** `name` is a session's, or the machine's when it was opened to all of its sessions. */
export function logLine({ act, who, name, what }: LogRow, t: T): string {
	const by = who || t("someone");
	if (act === "on" || act === "off" || act === "free") return t(act, name, by);
	if (act === "shut") return t("shutLog", name, by);
	if (act === "accounts") return t("accountsLog", name, by, what || t("none"));
	if (act === "emptied") return t("emptied", name, what);
	if (act === "mended" || act === "discarded") return t(act, what, by);
	const [, mode, thing, scope] = /^(read|write|port) (.*?)(?: \((hour|session|machine)\))?$/s.exec(what) ?? [];
	const opened = mode === undefined ? what : t(mode === "port" ? "usePort" : (mode as "read" | "write"), thing ?? "");
	const whose = scope === "machine" ? t("everySession", name) : name;
	if (act === "failed") return t("failed", whose, opened);
	return act === "ended" ? t("ended", whose, "", opened) : t(act, whose, by, opened);
}

/** Where keys usually are: said to whoever is about to open it. */
export const isSecret = (what: string): boolean =>
	/\/\.(ssh|gnupg|aws|kube|docker|config\/(?!git\b)|netrc|env|pi|claude|codex|vault)|credential|secret|token|\.pem$|id_(rsa|ed25519)|keyring/i.test(
		what,
	);
