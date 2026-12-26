// A line of the person's sources: an account, a repository, a blog, or words to look for. Pure: it asks nobody.

import type { LINE_KINDS } from "./contract.ts";
import { isHostName, publicUrl } from "./network.ts";

export type Line = {
	readonly kind: (typeof LINE_KINDS)[number];
	/** A Bluesky handle, `owner/repository`, a Hugging Face author, a feed's address, or the words. */
	readonly name: string;
};
/** They let nobody read them free and without an account, or say so in their terms. */
const REFUSED =
	/(^|\.)(x\.com|twitter\.com|t\.co|reddit\.com|redd\.it|facebook\.com|instagram\.com|threads\.(net|com)|linkedin\.com|tiktok\.com)$/;
const PART = /^[\w.-]{1,100}$/;

export function lineOf(text: string): Line | "refused" | undefined {
	const said = text.trim();
	if (said === "") return undefined;
	const handle = said.replace(/^@/, "").toLowerCase();
	if (/^@?[\w-]+(\.[\w-]+)+$/.test(said) && (said.startsWith("@") || /\.bsky\.social$/i.test(said))) {
		if (REFUSED.test(handle)) return "refused";
		return isHostName(handle) ? { kind: "bluesky", name: handle } : undefined;
	}
	const address = /^https?:\/\//i.test(said)
		? said
		: /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(said)
			? `https://${said}`
			: undefined;
	if (address === undefined)
		return said.length <= 100 ? { kind: "words", name: said.replace(/\s+/g, " ") } : undefined;
	const url = publicUrl(address);
	if (url === undefined) return undefined;
	const host = url.hostname.replace(/^www\./, "");
	if (REFUSED.test(host)) return "refused";
	const [first = "", second = "", third = ""] = url.pathname.split("/").filter((each) => each !== "");
	if (host === "bsky.app" && first === "profile" && isHostName(second.toLowerCase()))
		return { kind: "bluesky", name: second.toLowerCase() };
	if (host === "github.com" && PART.test(first) && PART.test(second) && !/\.atom$/.test(third))
		return { kind: "github", name: `${first}/${second.replace(/\.git$/, "")}` };
	if (host === "huggingface.co" && first === "papers") return { kind: "papers", name: "daily" };
	if (
		host === "huggingface.co" &&
		PART.test(first) &&
		!["blog", "spaces", "datasets", "models", "docs"].includes(first)
	)
		return { kind: "huggingface", name: first };
	return { kind: "blog", name: url.href };
}
export const keyOf = ({ kind, name }: Line): string => `${kind}:${name.toLowerCase()}`;
/** The lines that can be read, each once. */
export function linesOf(sources: readonly string[]): Line[] {
	const all = new Map<string, Line>();
	for (const text of sources) {
		const line = lineOf(text);
		if (line !== undefined && line !== "refused") all.set(keyOf(line), line);
	}
	return [...all.values()];
}
/** The accounts those lines follow, as a post names its author. */
export const handleOf = ({ kind, name }: Line): string | undefined =>
	kind === "words" || kind === "papers"
		? undefined
		: kind === "blog"
			? new URL(name).hostname.replace(/^www\./, "")
			: name;
