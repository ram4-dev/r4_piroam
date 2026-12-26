// The pictures and videos of the posts, brought once and kept in a folder of the person's under Pi's cache: their
// browser goes nowhere. A file is kept only for what its first bytes say it is, under a name of its own bytes'.

import { createHash } from "node:crypto";
import { mkdir, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { get } from "./network.ts";

export const MIMES = {
	...{ png: "image/png", jpg: "image/jpeg", gif: "image/gif", webp: "image/webp", avif: "image/avif" },
	...{ mp4: "video/mp4", webm: "video/webm" },
} as const;
type Kind = keyof typeof MIMES;
const LIMITS = {
	picture: { max: 4 * 1024 * 1024, timeout: 12_000, accept: "image/webp,image/png,image/jpeg,image/gif,image/avif" },
	video: { max: 16 * 1024 * 1024, timeout: 60_000, accept: "video/mp4,video/webm" },
};
export const NAME = /^[0-9a-f]{24}\.(png|jpg|gif|webp|avif|mp4|webm)$/;

const latin = (bytes: Buffer, from: number, to: number) => bytes.subarray(from, to).toString("latin1");
/** By what it is, not by what it says it is; an SVG is a document. */
export function kindOf(bytes: Buffer): Kind | undefined {
	if (latin(bytes, 0, 8) === "\x89PNG\r\n\x1a\n") return "png";
	if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpg";
	if (/^GIF8[79]a$/.test(latin(bytes, 0, 6))) return "gif";
	if (latin(bytes, 0, 4) === "RIFF" && latin(bytes, 8, 12) === "WEBP") return "webp";
	if (/^ftypavi[fs]$/.test(latin(bytes, 4, 12))) return "avif";
	if (/^ftyp(iso|mp4|avc|M4V|dash|qt)/.test(latin(bytes, 4, 12))) return "mp4";
	return bytes.readUInt32BE(0) === 0x1a45dfa3 ? "webm" : undefined;
}

export class Media {
	readonly #folder: string;
	/** What was asked for in this run: the same picture isn't brought twice. */
	readonly #asked = new Map<string, Promise<string>>();
	constructor(folder: string) {
		this.#folder = folder;
	}
	path(name: string): string | undefined {
		return NAME.test(name) ? join(this.#folder, name) : undefined;
	}
	/** The name it is kept by; `""`: there is none, or it can't be had. */
	bring(url: string, what: "picture" | "video", signal: AbortSignal): Promise<string> {
		if (url === "") return Promise.resolve("");
		const before = this.#asked.get(url);
		if (before !== undefined) return before;
		const bringing = this.#bring(url, what, signal).catch(() => "");
		this.#asked.set(url, bringing);
		return bringing;
	}
	async #bring(url: string, what: "picture" | "video", signal: AbortSignal): Promise<string> {
		const { body } = await get(url, LIMITS[what], signal);
		if (body.length < 16) return "";
		const kind = kindOf(body);
		if (kind === undefined || MIMES[kind].startsWith("video/") !== (what === "video")) return "";
		const name = `${createHash("sha256").update(body).digest("hex").slice(0, 24)}.${kind}`;
		const at = join(this.#folder, name);
		if ((await stat(at).catch(() => undefined)) !== undefined) return name;
		await mkdir(this.#folder, { recursive: true, mode: 0o700 });
		await writeFile(`${at}.new`, body, { mode: 0o600 });
		await rename(`${at}.new`, at);
		return name;
	}
	done(): void {
		this.#asked.clear();
	}
	/** Every file and its size, those half written left out and thrown away. */
	async files(): Promise<Map<string, number>> {
		const all = new Map<string, number>();
		for (const name of await readdir(this.#folder).catch(() => [])) {
			if (!NAME.test(name)) await rm(join(this.#folder, name), { force: true });
			else all.set(name, (await stat(join(this.#folder, name))).size);
		}
		return all;
	}
	async remove(names: Iterable<string>): Promise<void> {
		for (const name of names) if (NAME.test(name)) await rm(join(this.#folder, name), { force: true });
	}
}
