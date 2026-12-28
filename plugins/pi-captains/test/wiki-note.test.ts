// What the captain reads after it changed a page, against one rule: each word that went and is in another page can be
// read in what the note shows, or is in its count, or is among those it says it did not look for. By chance, with an
// oracle that knows nothing of how the note is made.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { EMPTY_WIKI, putPage } from "../wiki.ts";
import { alsoSaid, noteOf } from "../wiki-also.ts";
import type { StoredPage } from "../wiki-contract.ts";

const captain = { by: { kind: "captain", person: null }, at: Date.UTC(2026, 11, 3) } as const;
function pages(texts: Readonly<Record<string, string>>): readonly StoredPage[] {
	let wiki = EMPTY_WIKI;
	for (const [page, text] of Object.entries(texts)) {
		const done = putPage(wiki, { page, text }, captain);
		assert.ok("wiki" in done);
		wiki = done.wiki;
	}
	return wiki.pages;
}
function note(texts: Readonly<Record<string, string>>, is: string): string {
	const all = pages(texts);
	// With time enough, however busy the machine: what there is no time for has a test of its own.
	const work = alsoSaid(all, all[0], { ...all[0]!, text: is }, () => 0);
	for (;;) {
		const { done, value } = work.next();
		if (done) return noteOf(value);
	}
}

const folded = new Map<string, string>();
function plain(text: string): string {
	let said = folded.get(text);
	if (said === undefined) {
		said = text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
		if (folded.size > 5_000) folded.clear();
		folded.set(text, said);
	}
	return said;
}
const looks = new Map<string, RegExp>();
/** Whether `text` has `word` with no letter nor number beside it. */
function says(text: string, word: string): boolean {
	let look = looks.get(word);
	if (look === undefined) {
		const escaped = plain(word).replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
		look = new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "u");
		looks.set(word, look);
	}
	return look.test(plain(text));
}

type Kept = "nowhere" | "shown" | "counted" | "not looked for" | "more" | undefined;
/** How the note accounts for `word`; `undefined`: it doesn't. */
function kept(note: string, word: string, others: readonly string[]): Kept {
	const there = others.flatMap((text) => text.split("\n")).filter((line) => says(line, word)).length;
	if (there === 0) return "nowhere";
	const rows = note.split("\n");
	const shown = rows
		.flatMap((row) => /^- [^,]+, line \d+: (.*)$/.exec(row)?.[1] ?? [])
		.filter((line) => says(line, word));
	if (shown.length >= there) return "shown";
	const quoted = (start: string) => rows.filter((row) => row.startsWith(start)).join("\n");
	// Quoted without the marks around it: `$45` is told as `45`.
	const core = plain(word).replace(/^[^\p{L}\p{N}]+/u, "");
	const isIn = (row: string) => plain(row).includes(core.length > 60 ? `"${core.slice(0, 60)}…"` : `"${core}"`);
	if (isIn(quoted("Not all their lines"))) return "counted";
	if (isIn(quoted("Not looked for"))) return "not looked for";
	if (/not looked at/.test(note) || /and \d+ other words?/.test(quoted("Not "))) return "more";
	return undefined;
}

// SEED and CHANGES: for more of them by hand, and others.
let seed = Number(process.env.SEED ?? 17);
const CHANGES = Number(process.env.CHANGES ?? 2_000);
function next(most: number): number {
	seed = (seed * 48_271) % 2_147_483_647;
	return seed % most;
}
const one = <T>(all: readonly T[]): T => all[next(all.length)]!;

describe("the note after a change", () => {
	it("tells apart two lines that said the same, and changed to different things", () => {
		const said = note(
			{ a: "- Va Marta.\n- Uno.\n- Va Marta.", otra: "Avisar a Marta." },
			"- Marta sale.\n- Uno.\n- Va Lucía.",
		);
		assert.match(said, /- otra, line 1: Avisar a Marta\./);
	});
	it("says so when some of many changed lines were not looked at, and spends none on a new mark", () => {
		const rows = (mark: string, who: string, many: number) =>
			[...Array.from({ length: many }, (_, n) => `${mark}Tema ${n}: igual.`), `${mark}Encargada: ${who}.`].join(
				"\n",
			);
		const otra = "Las facturas, a Marta.";
		assert.match(
			note({ a: rows("", "Marta", 64), otra }, rows("- ", "Lucía", 64)),
			/- otra, line 1: Las facturas, a Marta\./,
		);
		const numbered = (at: number, who: string) =>
			[...Array.from({ length: 400 }, (_, n) => `Fila ${n + at}.`), `Encargada: ${who}.`].join("\n");
		assert.match(
			note({ a: numbered(0, "Marta"), otra }, numbered(5_000, "Lucía")),
			/101 changed lines of this page not looked at/,
		);
	});
	it("counts what is in a line it shows, but out of sight", () => {
		const otra = `El puerto es 7461. ${"relleno ".repeat(80)}Habla Marta.`;
		const said = note({ a: "- Puerto: 7461. Encargada: Marta.", otra }, "- Puerto: 7538. Encargada: Lucía.");
		assert.match(said, /"(7461|Marta)" is in 1 line of 1 page/);
	});
	it("shows of a long line the word itself, and not one that starts like it", () => {
		const otra = `El casamiento es en mayo. ${"relleno ".repeat(80)}La casa es verde.`;
		assert.match(note({ a: "- Es una casa.", otra }, "- Es una quinta."), /line 1: ….*La casa es verde/);
	});
	it("keeps apart a word and one that has it inside", () => {
		const rows = (word: string) => Array.from({ length: 8 }, () => `Va ${word}.`).join("\n");
		const said = note({ a: "- Son 15 y 150.", b: rows("15"), c: rows("150") }, "- Son 9 y 90.");
		assert.match(said, /"15" is in 8 lines of 1 page/);
		assert.match(said, /"150" is in 8 lines of 1 page/);
	});
	it("takes a letter and its mark for one, however they are written", () => {
		const said = note({ a: "- La lleva Peña.".normalize("NFD"), otra: "Avisar a Peña." }, "- La lleva Ruiz.");
		assert.match(said, /- otra, line 1: Avisar a Peña\./);
	});
	it("is short, whatever the words", () => {
		const words = Array.from({ length: 60 }, (_, n) => `${"x".repeat(900)}${n}`);
		const said = note({ a: words.join(" "), otra: words.join("\n") }, "Nada.");
		assert.ok(said.length < 6_000, `${said.length}`);
	});

	it("accounts for each word that went and is elsewhere, in thousands of changes", () => {
		const POOL = (
			"15 150 1.500 2 22 2200 3.11 3.1 80 80:3000 12/12 12 14/01 7461 $45 Ana Mariana Marta Marta-Inés casa casas casamiento " +
			"Peña Pen Pe HP UY Go Jo B M sí no on para de con todos antes después verde donweb panel.donweb.com faro faro-db faro.test " +
			"https://www.faro.test/alta node:22-alpine app-2.4.zip 2.4 LQ-20931 20931 ventas@faro.test era cierre martes lunes"
		).split(" ");
		const FILL = "sale va tema lugar cosa grande nuevo mesa puerta caja papel".split(" ");
		const huge = `z${"q".repeat(400)}`;
		const line = (_?: unknown, at = 0) => {
			// Not hundreds of long ones: a page takes so much.
			const long = at < 8 && next(12) === 0;
			const words = Array.from({ length: long ? 60 + next(400) : 2 + next(7) }, () =>
				next(long ? 20 : 3) === 0 ? one(POOL) : one(FILL),
			);
			if (next(300) === 0) words.push(huge);
			return words;
		};
		const text = (words: readonly string[], mark: string) => {
			const said = `${mark}${words.join(one([" ", " ", ", ", ": "]))}${one([".", "", ";"])}`;
			return next(6) === 0 ? said.normalize("NFD") : said;
		};
		const ways = new Map<Kept, number>();
		for (let n = 0; n < CHANGES; n++) {
			const was = Array.from({ length: next(40) === 0 ? 60 + next(300) : 1 + next(8) }, line);
			const mark = one(["", "- ", "* "]);
			// What takes the place of each line; `undefined`: nothing does.
			const isAll = next(5) === 0;
			const now = was.map((words) => {
				if (!isAll && next(3) > 0) return words;
				if (next(12) === 0) return undefined;
				const times = 1 + next(3);
				const changed = [...words];
				for (let k = 0; k < times; k++) changed[next(changed.length)] = one([...POOL, ...FILL]);
				return changed;
			});
			const added = next(3) === 0 ? [line()] : [];
			const markNow = next(4) === 0 ? one(["", "- ", "1) "]) : mark;
			const others = Array.from({ length: 1 + next(4) }, () =>
				Array.from({ length: 1 + next(next(10) === 0 ? 60 : 6) }, () => text(line(), "- ")).join("\n"),
			);
			const is = [...now.filter((each) => each !== undefined), ...added]
				.map((words) => text(words, markNow))
				.join("\n");
			const before = was.map((words) => text(words, mark)).join("\n");
			const said = note({ a: before, ...Object.fromEntries(others.map((each, at) => [`p${at}`, each])) }, is);
			const isStill = new Set([...now, ...added].map((words) => words?.join(" ")));
			for (const [at, words] of was.entries()) {
				const place = now[at]?.join(" ") ?? "";
				// The very line is still there, if not here.
				if (place === words.join(" ") || isStill.has(words.join(" "))) continue;
				for (const word of new Set(words)) {
					if (says(place, word)) continue;
					// With nothing in its place, or lines both taken out and put in, so that nobody could tell what took the
					// place of what, a word went if fewer lines have it.
					const isKnown = now[at] !== undefined && !(added.length > 0 && now.includes(undefined));
					// By itself, and within others: `12/12` going leaves a `12` elsewhere as it was.
					const inLines = (text: string) => text.split("\n").filter((each) => says(each, word)).length;
					const alone = (text: string) =>
						text
							.split("\n")
							.filter((each) => each.split(/[,:;.]?(?:\s+|$)/).some((said) => plain(said) === plain(word)))
							.length;
					if (!isKnown && (inLines(is) >= inLines(before) || alone(is) >= alone(before))) continue;
					const way = kept(said, word, others);
					ways.set(way, (ways.get(way) ?? 0) + 1);
					assert.ok(
						way !== undefined,
						`${n}: ${JSON.stringify([before, is]).slice(0, 700)}\n"${word}" went from\n${words.join(" ")}\nto\n${place}\n---\n${said}\n---\n${others.join("\n==\n")}`.slice(
							0,
							6_000,
						),
					);
				}
			}
			assert.ok(said.length < 7_000, `${said.length}`);
		}
		console.log(`the words that went: ${[...ways].map(([way, count]) => `${way} ${count}`).join(", ")}`);
		// Not for saying nothing of what.
		assert.ok(ways.get("more") === undefined || ways.get("more")! < (ways.get("counted") ?? 0));
	});
});
