// A post's words, with its links, names and tags. They are drawn as text, always: nothing of a stranger's is HTML here.
import type { Post } from "./contract.ts";
import styles from "./feed.module.css";

type Piece = { readonly text: string; readonly url?: string; readonly name?: true };
const FOUND =
	/(https:\/\/[^\s<>"]+)|((?<=^|[\s(])@[\p{L}\d][\p{L}\d-]*(?:\.[\p{L}\d-]+)+)|((?<=^|[\s(])#[\p{L}\d_]*\p{L}[\p{L}\d_]*)/gu;
const safe = (url: string): string | undefined => {
	try {
		return new URL(url).protocol === "https:" ? url : undefined;
	} catch {
		return undefined;
	}
};
export function pieces(text: string, links: Post["links"]): Piece[] {
	let all: Piece[] = [{ text }];
	for (const link of links) {
		const url = safe(link.url);
		if (link.text === "" || url === undefined) continue;
		all = all.flatMap((piece) => {
			if (piece.url !== undefined) return piece;
			const parts = piece.text.split(link.text);
			return parts.flatMap((part, at) => [
				...(at === 0 ? [] : [{ text: link.text, url }]),
				...(part === "" ? [] : [{ text: part }]),
			]);
		});
	}
	return all.flatMap((piece) => {
		if (piece.url !== undefined) return piece;
		const found: Piece[] = [];
		let from = 0;
		for (const match of piece.text.matchAll(FOUND)) {
			if (match.index > from) found.push({ text: piece.text.slice(from, match.index) });
			const said = match[0].replace(/[.,;:!?)]+$/, "");
			const url = match[1] === undefined ? undefined : safe(said);
			found.push(url === undefined ? { text: said, name: true } : { text: short(said), url });
			from = match.index + said.length;
		}
		if (from < piece.text.length) found.push({ text: piece.text.slice(from) });
		return found;
	});
}
const short = (url: string): string => {
	const bare = url.replace(/^https:\/\/(www\.)?/, "");
	return bare.length > 36 ? `${bare.slice(0, 34)}…` : bare;
};
export function Words({
	text,
	links = [],
	lang,
}: {
	readonly text: string;
	readonly links?: Post["links"];
	readonly lang?: string;
}) {
	return (
		<div className={styles.words} lang={lang === "" ? undefined : lang}>
			{pieces(text, links).map((piece, at) =>
				piece.url === undefined ? (
					// biome-ignore lint/suspicious/noArrayIndexKey: the pieces of a text don't move.
					<span className={piece.name ? styles.blue : undefined} key={at}>
						{piece.text}
					</span>
				) : (
					// biome-ignore lint/suspicious/noArrayIndexKey: the pieces of a text don't move.
					<a className={styles.blue} href={piece.url} key={at} rel="noopener noreferrer" target="_blank">
						{piece.text}
					</a>
				),
			)}
		</div>
	);
}
