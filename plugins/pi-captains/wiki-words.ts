// What a word is, for looking through the pages.

export const fold = (text: string) =>
	text
		.normalize("NFD")
		.replace(/\p{M}+/gu, "")
		.toLowerCase();

/** A word, a number, or a code, a version, a date or an address as one. */
export const WORD = /[\p{L}\p{N}][\p{L}\p{N}\p{M}]*(?:(?::\/\/|[.,:/_@-])[\p{L}\p{N}][\p{L}\p{N}\p{M}]*)*/gu;

/** Words that say nothing of what a line is about, in the languages collies write in. */
const EMPTY = new Set(
	(
		"que los las del con por para una uno unos unas como mas pero sin sus este esta esto ese esa eso son fue ser hay cada " +
		"entre desde hasta donde cuando cual quien nos les muy tambien solo todo toda todos todas otro otra ahora antes " +
		"the and for with from that this these those are was were has have its not but you your our their when where which " +
		"what who how each only also all any now before after"
	).split(" "),
);

export const isEmptyWord = (word: string) => !/\p{N}/u.test(word) && (word.length < 3 || EMPTY.has(word));
