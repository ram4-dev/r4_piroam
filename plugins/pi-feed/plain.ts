// Words out of what strangers send: HTML and feeds become plain text here, and nothing of theirs is ever drawn as HTML.

const NAMED: Readonly<Record<string, string>> = {
	...{ amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", hellip: "…", mdash: "—", ndash: "–" },
	...{ lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", laquo: "«", raquo: "»", copy: "©", middot: "·", bull: "•" },
	...{ aacute: "á", eacute: "é", iacute: "í", oacute: "ó", uacute: "ú", ntilde: "ñ", uuml: "ü" },
};
export const decoded = (text: string): string =>
	text.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi, (whole, name: string) => {
		if (name[0] !== "#") return NAMED[name.toLowerCase()] ?? whole;
		const code = /^#x/i.test(name) ? Number.parseInt(name.slice(2), 16) : Number(name.slice(1));
		return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : "";
	});
/** Marks that turn the way text runs, or that aren't seen: they can hide what a line says. */
// biome-ignore lint/suspicious/noControlCharactersInRegex: they are what it takes out.
const UNSEEN = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u061c\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;
export const clean = (text: string): string =>
	text
		.replace(/\r\n?/g, "\n")
		.replace(UNSEEN, "")
		.replace(/[ \t]+/g, " ")
		.replace(/ ?\n ?/g, "\n")
		.replace(/\n{3,}/g, "\n\n")
		.trim();
export const line = (text: string): string => clean(text).replace(/\s+/g, " ");

/** `text` without what stands between each `open` and its `close`, in one pass: a page made to be slow isn't. */
function without(text: string, open: RegExp, close: (found: string) => RegExp): string {
	let kept = "";
	let from = 0;
	for (const found of text.matchAll(open)) {
		if (found.index < from) continue;
		kept += `${text.slice(from, found.index)} `;
		// Looked for in the text itself: in small letters some take more room, and nothing would be where it was.
		const mark = close(found[0]);
		mark.lastIndex = found.index;
		const end = mark.exec(text);
		if (end === null) return kept;
		from = end.index + end[0].length;
	}
	return kept + text.slice(from);
}
/** The text of some HTML, with its paragraphs. */
export const fromHtml = (html: string): string =>
	clean(
		decoded(
			without(
				without(html, /<!--/g, () => /-->/g),
				/<(script|style|svg|noscript|template)\b/gi,
				(found) => new RegExp(`</${found.slice(1)}\\s{0,40}>?`, "gi"),
			)
				.replace(/\s+/g, " ")
				.replace(/<br\s*\/?>/gi, "\n")
				.replace(/<li\b[^<>]*>/gi, "\n• ")
				.replace(/<\/(p|div|h[1-6]|blockquote|ul|ol|pre|tr)\s*>/gi, "\n\n")
				.replace(/<[^<>]*>/g, ""),
		),
	);
/** The text of some Markdown, as notes of a release are written. */
export const fromMarkdown = (text: string): string =>
	fromHtml(
		text
			.replace(/\r/g, "")
			.replace(/^```[^\n]*$/gm, "")
			.replace(/!\[[^[\]]*\]\([^()]*\)/g, "")
			.replace(/\[([^[\]]+)\]\([^()\s]*\)/g, "$1")
			.replace(/^#{1,6}\s+/gm, "")
			.replace(/^\s*[-*+]\s+/gm, "• ")
			.replace(/(\*\*|__)(.+?)\1/g, "$2")
			.replace(/^>\s?(\[![A-Z]+\])?/gm, "")
			.replace(/\n/g, "<br>"),
	);
/** The beginning of `text`, whole sentences when it can. */
export function start(text: string, most: number): string {
	if (text.length <= most) return text;
	const cut = text.slice(0, most);
	const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf(".\n"), cut.lastIndexOf("\n\n"));
	return end > most / 2 ? cut.slice(0, end + 1).trim() : `${cut.replace(/\s+\S*$/, "")}…`;
}
