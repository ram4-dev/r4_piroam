// How wide a few words are, near enough to know whether they have room in a thumb.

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
