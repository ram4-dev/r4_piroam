/** What was written for an icon as one: a single emoji, however many parts it is made of, or two letters. */
export function iconOf(text: string): string {
	const each = [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text.trim())];
	const [first = "", second = ""] = each.map(({ segment }) => segment);
	const isLetter = (one: string) => /^[\p{L}\p{N}]/u.test(one);
	return isLetter(first) && isLetter(second) ? first + second : first;
}
