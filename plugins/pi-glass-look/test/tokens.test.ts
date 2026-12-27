// Glass brings no colors, so what reads on it depends on the look under it: here, on every palette of RAM4's.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { contrast, lighter, over, type Rgb } from "./contrast.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const sheet = (name: string) => readFileSync(`${ROOT}${name}`, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const TOKENS = sheet("tokens.module.css");

type Pair = readonly [light: string, dark: string];
type Palette = Readonly<Record<"canvas" | "panel" | "text" | "quiet" | "action", Pair>>;
/** By path: that plugin's types need packages this one doesn't have. */
const { COLORS } = (await import(new URL("../../pi-ram4-look/palettes.ts", import.meta.url).href)) as {
	COLORS: Readonly<Record<string, Palette>>;
};

/** A number of the sheet, on the light (0) or the dark (1) theme. */
function number(name: string, theme: 0 | 1): number {
	const all = [...TOKENS.matchAll(new RegExp(`--glass-${name}:\\s*([\\d.]+);`, "g"))];
	const found = all.at(theme === 0 ? 0 : -1);
	assert.ok(found, name);
	return Number(found[1]);
}

const rgb = (hex: string): Rgb => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16)) as unknown as Rgb;
/** Every place of the person's slider, a step of 5 at a time. */
const ALONG = Array.from({ length: 21 }, (_, n) => n / 20);
const PURE = [0, 255].flatMap((r) => [0, 255].flatMap((g) => [0, 255].map((b): Rgb => [r, g, b])));

for (const [name, palette] of Object.entries(COLORS))
	for (const [theme, scheme] of [
		[0, "light"],
		[1, "dark"],
	] as const) {
		const color = (each: keyof Palette) => rgb(palette[each][theme]);
		const reads = (text: keyof Palette, ground: Rgb, where: string) => {
			const found = contrast(color(text), ground);
			assert.ok(found >= 4.5, `${text} on ${where} (${ground.map(Math.round)}): ${found.toFixed(2)}`);
		};
		/** A piece's own color over what is behind it, at a transparency. */
		const face = (own: Rgb, lets: string, through: number, behind: Rgb) =>
			over(own, 1 - Math.min(number(lets, theme) * through, number("cap", theme)), behind);
		const rail = (own: Rgb, through: number, behind: Rgb) =>
			over(own, 1 - number("rail-lets", theme) * through, behind);

		// The frost gives an even color, never a purer one than what is behind: the pure ones are the worst there is. The
		// gain (`--glass-gain`) is cut at them too, before the piece's own color goes on.
		it(`the words on glass read over any color, all along the slider, ${name} ${scheme}`, () => {
			for (const through of ALONG)
				for (const behind of PURE)
					for (const text of ["text", "quiet"] as const) {
						const where = `at ${through} over ${behind}`;
						reads(text, face(color("panel"), "piece-lets", through, behind), `a menu or the band ${where}`);
						reads(text, face(color("canvas"), "piece-lets", through, behind), `a window ${where}`);
						reads(text, face(color("panel"), "field-lets", through, behind), `the field ${where}`);
					}
		});

		it(`every text reads where the page has most light, ${name} ${scheme}`, () => {
			const lit = lighter(color("canvas"), 3 * number("ambience", theme));
			for (const ground of [color("canvas"), lit])
				for (const text of ["text", "quiet", "action"] as const) {
					reads(text, ground, "the page");
					for (const through of ALONG)
						reads(text, rail(color("panel"), through, ground), `the rail at ${through}`);
				}
		});
	}

// The look under it is the one that has them: a color here would be one that turning glass on changes.
it("glass has no color of its own, only light and shade", () => {
	for (const name of readdirSync(ROOT).filter((each) => each.endsWith(".css"))) {
		const css = sheet(name);
		assert.doesNotMatch(css, /--semantic-color-[\w-]+:/, `${name} changes a color of the look's`);
		assert.doesNotMatch(css, /--ram4-(?!corner)[\w-]+:/, `${name} changes a color of RAM4's`);
		for (const [said, hex = ""] of css.matchAll(/#([0-9a-f]{3,8})\b/gi))
			assert.match(hex, /^(f+|0+)$/i, `${name}: ${said}`);
		for (const [said, r, g, b] of css.matchAll(/rgba?\((\d+) (\d+) (\d+)/g))
			assert.ok(r === g && g === b && (r === "0" || r === "255"), `${name}: ${said}`);
		assert.doesNotMatch(css, /saturate\(|hue-rotate\(|sepia\(/, name);
	}
});

// Such a rule makes the browser work out a whole session's style again at every row and key.
it("no rule asks a whole session what it has, and none names a class", () => {
	for (const name of readdirSync(ROOT).filter((each) => each.endsWith(".css"))) {
		assert.doesNotMatch(sheet(name), /\[data-coding-session\][^\s,{]*:has\(/, name);
		assert.doesNotMatch(sheet(name), /\[class|_module|-module/, name);
	}
});
