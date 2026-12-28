// How wide a few words are, near enough to give them the size at which they fit. Pure: the page has their size at once,
// with nothing measured; and where a font is wider than this, they go on in another line.

const NARROW = /[\s.,:;'’|!¡iljtfrI()[\]/°-]/u;
const WIDE = /[MWmw@%€£¥&+=<>—…]/u;
const CAPITAL = /\p{Lu}/u;
const PLAIN = /[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{N}$¿?#*"·~]/u;
const letters = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/** The width of `text` in heavy letters, by their size: `em`. */
export function emsOf(text: string): number {
	let ems = 0;
	for (const { segment } of letters.segment(text))
		ems += NARROW.test(segment)
			? 0.36
			: WIDE.test(segment)
				? 0.95
				: CAPITAL.test(segment)
					? 0.72
					: PLAIN.test(segment)
						? 0.64
						: 1.3;
	return Math.max(1, Math.round(ems * 100) / 100);
}

/** The least room of a chart, on the narrowest phone, and what is between two of its bars. */
const ROOM = 284;
const GAP = 10;
/** Whether what each bar says has room side by side, on any screen: else they lie one under the other. */
export const standsUp = (bars: readonly { readonly value: string; readonly label: string }[]): boolean =>
	bars.length * (Math.max(...bars.map(({ value, label }) => Math.max(emsOf(value) * 16, emsOf(label) * 13))) + GAP) <=
	ROOM + GAP;
