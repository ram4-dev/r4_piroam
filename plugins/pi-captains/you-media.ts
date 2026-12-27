// What a piece's files may be: pictures and videos a page shows by itself, told by their first bytes and never by their
// name. Nothing that can run is among them, SVG and HTML least of all. Pure.

export type Media = "image" | "video";

const MIB = 1024 * 1024;
/** The largest file of each. */
export const MOST_BYTES = { image: 8 * MIB, video: 40 * MIB } as const;
/** All a collie keeps. */
export const MOST_KEPT = 1024 * MIB;
/** How much of a file is sent at once: a message between a session and the server holds 1 MiB. */
export const PART_BYTES = 512 * 1024;

const FORMATS = { image: "PNG, JPEG, WebP, GIF or AVIF", video: "MP4 or WebM" } as const;

/** The type of the file that starts with `head`; `undefined`: none of these. */
export function typeOf(head: Uint8Array): string | undefined {
	// Each byte a character: the marks are letters and a few bytes.
	const text = String.fromCharCode(...head.subarray(0, 256));
	if (text.startsWith("\x89PNG\r\n\x1a\n")) return "image/png";
	if (text.startsWith("\xff\xd8\xff")) return "image/jpeg";
	if (/^GIF8[79]a/.test(text)) return "image/gif";
	if (text.startsWith("RIFF") && text.slice(8, 12) === "WEBP") return "image/webp";
	if (text.slice(4, 8) === "ftyp") {
		// The first box: its length, "ftyp", what it is, a version, and what else it can be read as.
		const long = new DataView(head.buffer, head.byteOffset).getUint32(0);
		const main = text.slice(8, 12);
		const brands = [main];
		for (let at = 16; at < Math.min(long, text.length); at += 4) brands.push(text.slice(at, at + 4));
		if (brands.some((brand) => brand === "avif" || brand === "avis")) return "image/avif";
		// QuickTime's own says it can be read as MP4 at times, and browsers differ.
		if (main === "qt  ") return undefined;
		return brands.some((brand) => /^(?:iso[m2-9]|mp4[12]|avc1|M4V |dash|MSNV)$/.test(brand))
			? "video/mp4"
			: undefined;
	}
	// Matroska's family says which of it it is in its head.
	return text.startsWith("\x1a\x45\xdf\xa3") && text.slice(0, 64).includes("webm") ? "video/webm" : undefined;
}

/** The type of a file of `size` bytes to be shown as `as`, or what its sender is to do about it. */
export function readMedia(
	as: Media,
	head: Uint8Array,
	size: number,
): { readonly type: string } | { readonly wrong: string } {
	const type = typeOf(head);
	if (type?.startsWith(`${as}/`) !== true)
		return { wrong: `not ${as === "image" ? "an image" : "a video"} this chat shows; send it as ${FORMATS[as]}` };
	const most = MOST_BYTES[as];
	const smaller = as === "image" ? "send it smaller" : "send it shorter or smaller";
	return size > most
		? { wrong: `${Math.ceil(size / MIB)} MB, and at most ${most / MIB} MB fit; ${smaller}` }
		: { type };
}
