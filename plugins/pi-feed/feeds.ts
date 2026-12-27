// RSS and Atom, as the web has them: read by their marks and not as strict XML, which many aren't. No entity is ever
// looked up, and nothing outside the text is asked for.

import { clean, decoded, fromHtml, line } from "./plain.ts";

export type Entry = {
	readonly title: string;
	readonly text: string;
	readonly url: string;
	readonly at: number;
	readonly picture: string;
};
export type Read = { readonly title: string; readonly entries: readonly Entry[] };

/** What stands in the first `<name>` of a block; each search goes forward once, so that no feed can be made slow. */
const raw = (block: string, name: string): string => {
	const open = new RegExp(`<${name}(?:\\s[^<>]*)?>`, "i").exec(block);
	if (open === null) return "";
	const from = open.index + open[0].length;
	const end = block.slice(from).search(new RegExp(`</${name}\\s*>`, "i"));
	return end < 0 ? "" : block.slice(from, from + end).trim();
};
function* blocksIn(text: string): Generator<string> {
	const open = /<(item|entry)[\s>]/gi;
	for (let found = open.exec(text); found !== null; found = open.exec(text)) {
		const close = /^item$/i.test(found[1]!) ? /<\/item/gi : /<\/entry/gi;
		close.lastIndex = found.index;
		const end = close.exec(text)?.index;
		if (end === undefined) return;
		yield text.slice(found.index, end);
		open.lastIndex = end;
	}
}
const words = (inner: string): string => {
	const cdata = /^<!\[CDATA\[([\s\S]*?)(?:\]\]>)?$/.exec(inner)?.[1];
	return cdata === undefined ? fromHtml(decoded(inner)) : fromHtml(cdata);
};
export const attribute = (tag: string, name: string): string =>
	decoded(new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, "i").exec(tag)?.slice(2).find(Boolean) ?? "");

function linkOf(block: string): string {
	const tags = block.match(/<link\b[^<>]*>/gi) ?? [];
	const main = tags.find((tag) => attribute(tag, "href") !== "" && /^(alternate)?$/.test(attribute(tag, "rel")));
	const said = clean(decoded(raw(block, "link").replace(/^<!\[CDATA\[|\]\]>$/g, "")));
	const guid = clean(decoded(raw(block, "guid")));
	return main !== undefined ? attribute(main, "href") : said !== "" ? said : /^https?:/.test(guid) ? guid : "";
}
function pictureOf(block: string): string {
	for (const tag of block.match(/<(media:content|media:thumbnail|enclosure)\b[^<>]*>/gi) ?? []) {
		const type = attribute(tag, "type") || attribute(tag, "medium");
		if (/^<media:thumbnail/i.test(tag) || /^image/.test(type)) return attribute(tag, "url");
	}
	return "";
}
export const isFeed = (text: string): boolean => /<(rss|feed|rdf:RDF)\b/i.test(text.slice(0, 2_000));
export function readFeed(text: string, most: number): Read {
	const blocks: string[] = [];
	for (const block of blocksIn(text)) if (blocks.push(block) >= most * 3) break;
	const head = blocks[0] === undefined ? text : text.slice(0, text.indexOf(blocks[0]));
	return {
		title: line(words(raw(head, "title").slice(0, 2_000))),
		entries: blocks.flatMap((block) => {
			const url = linkOf(block);
			const at = Date.parse(
				clean(raw(block, "pubDate") || raw(block, "published") || raw(block, "updated") || raw(block, "dc:date")),
			);
			const title = line(words(raw(block, "title").slice(0, 2_000)));
			if (url === "" || Number.isNaN(at) || title === "") return [];
			const said = raw(block, "media:description") || raw(block, "description") || raw(block, "summary");
			return [
				{
					title,
					url,
					at,
					picture: pictureOf(block),
					text: words((said || raw(block, "content")).slice(0, 60_000)).slice(0, 4_000),
				},
			];
		}),
	};
}
/** Where a page says its feed is. */
export const feedIn = (html: string): string | undefined =>
	(html.slice(0, 400_000).match(/<link\b[^<>]*>/gi) ?? [])
		.filter((tag) => /alternate/i.test(attribute(tag, "rel")) && /(rss|atom)\+xml/i.test(attribute(tag, "type")))
		.map((tag) => attribute(tag, "href"))
		.find((href) => href !== "" && !/comments/i.test(href));
/** How a page asks to be shown when it is linked. */
export function previewIn(html: string): { readonly title: string; readonly text: string; readonly picture: string } {
	const tags = html.slice(0, 400_000).match(/<meta\b[^<>]*>/gi) ?? [];
	const of = (...names: string[]) =>
		tags
			.filter((tag) => names.includes((attribute(tag, "property") || attribute(tag, "name")).toLowerCase()))
			.map((tag) => attribute(tag, "content"))
			.find((each) => each !== "") ?? "";
	return {
		title: line(of("og:title", "twitter:title") || words(raw(html.slice(0, 400_000), "title").slice(0, 2_000))).slice(
			0,
			300,
		),
		text: line(of("og:description", "description")).slice(0, 600),
		picture: of("og:image", "og:image:url", "twitter:image"),
	};
}
