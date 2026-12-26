export type Rgb = readonly [number, number, number];

const light = (channel: number) => {
	const c = channel / 255;
	return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const luminance = ([r, g, b]: Rgb) => 0.2126 * light(r) + 0.7152 * light(g) + 0.0722 * light(b);

/** WCAG's contrast between two colors: 4.5 is the least for a text. */
export function contrast(one: Rgb, other: Rgb): number {
	const [low = 0, high = 0] = [luminance(one), luminance(other)].sort((a, b) => a - b);
	return (high + 0.05) / (low + 0.05);
}

/** `color` at `alpha` over `under`. */
export const over = (color: Rgb, alpha: number, under: Rgb): Rgb => [
	color[0] * alpha + under[0] * (1 - alpha),
	color[1] * alpha + under[1] * (1 - alpha),
	color[2] * alpha + under[2] * (1 - alpha),
];

/** A color as OKLab has it, in hundredths: its lightness, and the two that say its hue and how strong it is. */
export function oklab([red, green, blue]: Rgb): Rgb {
	const [r, g, b] = [light(red), light(green), light(blue)];
	const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
	const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
	const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
	return [
		100 * (0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s),
		100 * (1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s),
		100 * (0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s),
	];
}

/** The same color with more or less light: `by` is a hundredth of OKLab's. */
export function lighter(color: Rgb, by: number): Rgb {
	const [lightness, a, b] = oklab(color).map((each) => each / 100) as unknown as Rgb;
	const up = lightness + by / 100;
	const l = (up + 0.3963377774 * a + 0.2158037573 * b) ** 3;
	const m = (up - 0.1055613458 * a - 0.0638541728 * b) ** 3;
	const s = (up - 0.0894841775 * a - 1.291485548 * b) ** 3;
	const back = (c: number) =>
		255 * Math.min(1, Math.max(0, c <= 0.0031308 ? 12.92 * c : 1.055 * Math.max(0, c) ** (1 / 2.4) - 0.055));
	return [
		back(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
		back(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
		back(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
	];
}

/** How far two colors are: `tone`, by hue and strength; `light`, by lightness (more than 0: the second has more). */
export function apart(one: Rgb, other: Rgb): { readonly tone: number; readonly light: number } {
	const [x, y] = [oklab(one), oklab(other)];
	return { tone: Math.hypot(x[1] - y[1], x[2] - y[2]), light: y[0] - x[0] };
}
