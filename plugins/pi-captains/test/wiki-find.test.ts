// Words looked for in all the pages, and what a changed page has the captain look at in the others.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { EMPTY_WIKI, putPage } from "../wiki.ts";
import * as also from "../wiki-also.ts";
import { FOUND_CHARS, FOUND_MAX, PAGE_MAX, type StoredPage, WIKI_MAX } from "../wiki-contract.ts";
import * as find from "../wiki-find.ts";
import { inSlices } from "../wiki-slices.ts";

const captain = { by: { kind: "captain", person: null }, at: Date.UTC(2026, 11, 3) } as const;
function pages(texts: Readonly<Record<string, string>>, source?: string): readonly StoredPage[] {
	let wiki = EMPTY_WIKI;
	for (const [page, text] of Object.entries(texts)) {
		const done = putPage(wiki, { page, text, ...(source === undefined ? {} : { source }) }, captain);
		assert.ok("wiki" in done);
		wiki = done.wiki;
	}
	return wiki.pages;
}
/** What a generator gives, however often it could be left. */
function all<T>(work: Generator<undefined, T>): T {
	for (;;) {
		const { done, value } = work.next();
		if (done) return value;
	}
}
const findText = (some: readonly StoredPage[], text: string, most?: number) => all(find.findText(some, text, most));
const alsoSaid = (...asked: Parameters<typeof also.alsoSaid>) => all(also.alsoSaid(...asked)).lines;
const where = (all: readonly StoredPage[], text: string) =>
	findText(all, text).lines.map(({ page, line }) => `${page}:${line}`);

describe("find_text", () => {
	const all = pages({
		tienda: "La tienda corre en faro.\n- Pagos: los aprueba Marta.\n- Puerto 7461.",
		"charla-del-martes": "- Desde enero, los pagos los aprueba Raúl.\n- La cámara del depósito tiene la clave 40-12.",
		clima: "Llovió 17461 veces.\nNada más.",
	});
	it("gives each line with its page, number and day, whatever its case, accents and endings", () => {
		assert.deepEqual(where(all, "CAMARAS del deposito"), ["charla-del-martes:2"]);
		assert.deepEqual(findText(all, "Raul").lines, [
			{
				page: "charla-del-martes",
				line: 1,
				text: "- Desde enero, los pagos los aprueba Raúl.",
				changed: "2026-12-03",
			},
		]);
	});
	it("finds what two pages say of one thing, the page's name being part of its lines", () => {
		assert.deepEqual(where(all, "quién aprueba los pagos de la tienda"), ["tienda:2", "charla-del-martes:1"]);
	});
	it("gives, of two words, the lines beside with one, and not those of every page", () => {
		const two = pages({
			faro: "- Puerto: 7461.\n- 18/11: faro pasó al 7538.\n- Anda bien.",
			otra: "Queda lejos de faro.",
		});
		assert.deepEqual(where(two, "puerto faro"), ["faro:1", "faro:2"]);
	});
	it("takes a number whole, and says nothing where there is nothing", () => {
		assert.deepEqual(where(all, "7461"), ["tienda:3"]);
		assert.deepEqual(where(all, "impresora"), []);
		assert.deepEqual(where(all, "   "), []);
	});
	it("says how many lines it left out, and whose words a line is", () => {
		const many = pages({ larga: "Hay ruido.\n".repeat(FOUND_MAX + 3) }, "x/y#1");
		const { lines, more } = findText(many, "ruido");
		assert.deepEqual([lines.length, more, lines[0]!.sources], [FOUND_MAX, 3, ["x/y#1"]]);
	});
});

describe("find_text of much", () => {
	it("shows of a long line the part with what was looked for", () => {
		const long = `${"relleno sin fin ".repeat(60)}la bomba usa la llave 40-12 ${"y más relleno ".repeat(60)}`;
		const [line] = findText(pages({ larga: long }), "llave bomba").lines;
		assert.match(line!.text, /^….*la bomba usa la llave 40-12.*…$/);
		assert.ok(line!.text.length < 260);
	});
	it("gives so many characters and no more, and says what it left out", () => {
		const text = `${"ruido ".repeat(60)}\n`.repeat(40);
		const { lines, more } = findText(pages({ larga: text }, "x".repeat(200)), "ruido", FOUND_CHARS / 6);
		assert.ok(JSON.stringify(lines).length <= FOUND_CHARS / 6 + lines.length + 2 && lines.length > 0);
		assert.equal(lines.length + more, 40);
	});
});

describe("what else is said of a change", () => {
	const texts = {
		imprenta: "Imprenta Sol.\n- Cada afiche sale 90 pesos.\n- Entrega en 5 días.",
		gastos: "Del mes.\n- Afiches: 90 pesos cada uno, unos 200.\n- Alquiler: 300 mil.",
		gente: "- Marta: pagos.\n- Raúl: depósito.",
	};
	const [imprenta, ...rest] = pages(texts);
	const after = (text: string) => alsoSaid([imprenta!, ...rest], imprenta, { ...imprenta!, text });
	const at = (text: string) => after(text).map(({ page, line }) => `${page}:${line}`);
	it("is the lines of other pages about the same, whether the old line was changed or one was added", () => {
		assert.deepEqual(at(texts.imprenta.replace("90", "120")), ["gastos:2"]);
		assert.deepEqual(at(`${texts.imprenta}\n- 03/12: cada afiche pasó a 120 pesos.`), ["gastos:2"]);
	});
	it("is not a line that is only alike", () => {
		const alike = pages({ ...texts, sellos: "- Cada sello sale 45 pesos.\n- Entrega en 7 días." });
		const [first] = alike;
		const changed = { ...first!, text: texts.imprenta.replace("90", "120") };
		assert.deepEqual(
			alsoSaid(alike, first, changed).map(({ page }) => page),
			["gastos"],
		);
	});
	it("is nothing where nothing else speaks of it, or what does is up to date", () => {
		assert.deepEqual(at(texts.imprenta.replace("5 días", "9 días")), []);
		assert.deepEqual(at(texts.imprenta), []);
		const fresh = pages({ ...texts, gastos: texts.gastos.replace("90", "120") });
		assert.deepEqual(alsoSaid(fresh, imprenta, { ...imprenta!, text: texts.imprenta.replace("90", "120") }), []);
	});
	it("holds for a new page too", () => {
		const page = { ...imprenta!, key: "new", name: "afiches", text: "Los afiches salen ahora 120 pesos cada uno." };
		assert.deepEqual(
			alsoSaid([imprenta!, ...rest], undefined, page)
				.map(({ page }) => page)
				.sort(),
			["gastos", "imprenta"],
		);
	});
});

describe("an old value", () => {
	/** Each: the page as it was and is, and the line of another that still says what it said. */
	const cases: Record<string, [name: string, was: string, is: string, other: string]> = {
		"a port, in other words": [
			"faro",
			"- Puerto: 7461.",
			"- Puerto: 7538.",
			"La tienda corre en faro, en el puerto 7461 detrás de nginx.",
		],
		"a port nothing else tells of": ["faro", "- Puerto: 7461.", "- Puerto: 7538.", "- Abrir 7461 en el cortafuegos."],
		"an address": [
			"api",
			"Está en https://api.faro.test/v2.",
			"Está en https://nueva.faro.test/v3.",
			"- La app llama a https://api.faro.test/v2 al abrir.",
		],
		"a version": ["base", "- Postgres 15.6.", "- Postgres 16.1.", "El respaldo pide la 15.6 instalada."],
		"a name": ["pagos", "- Los aprueba Marta Ledesma.", "- Los aprueba Raúl Ortiz.", "Mandar la planilla a Ledesma."],
		"a machine, marked as code": ["turnos", "Corre en `faro`.", "Corre en `boya`.", "- `faro`: apagar los lunes."],
		"a state, with no number": [
			"sala",
			"- La sala nueva está cerrada.",
			"- La sala nueva está abierta.",
			"La sala nueva sigue cerrada.",
		],
		"a code": ["imprenta", "Somos el cliente LQ-20931.", "Somos el cliente LQ-30877.", "En el remito va LQ-20931."],
		"a date": ["mudanza", "- Corte: 12/12.", "- Corte: 09/01.", "Avisar a todos antes del 12/12."],
		"a price, written another way": [
			"flete",
			"- Sale 18.000 pesos.",
			"- Sale 26.500 pesos.",
			"Viajes: 18000 cada uno.",
		],
		"a file": [
			"copias",
			"Quedan en /srv/acopio/a7.",
			"Quedan en /srv/gemelo/b2.",
			"Borrar lo viejo de /srv/acopio/a7.",
		],
		"a small number, of the same matter": [
			"reservas",
			"- Se cancela hasta 5 horas antes.",
			"- Se cancela hasta 9 horas antes.",
			"En la ayuda dice que se cancela con 5 horas.",
		],
		"a small one the page still has, of something else": [
			"acuerdos",
			"- La agencia Sur cobra 12 por ciento.\n- Grupos de hasta 12.",
			"- La agencia Sur cobra 9 por ciento.\n- Grupos de hasta 12.",
			"- Agencia Sur: 12 por ciento.",
		],
		"one told of beside the new": [
			"faro",
			"- Puerto: 7461.",
			"- Puerto: 7538 (antes, 7461).",
			"nginx manda al 7461.",
		],
		"one left in the page, the new one added below": [
			"faro",
			"- Puerto: 7461.",
			"- Puerto: 7461.\n- 26/12: el puerto pasó al 7538.",
			"nginx manda al 7461.",
		],
		"another one than the page had": ["faro", "- Puerto: 7461.", "- Puerto: 7538.", "- Puerto de faro: 7000."],
	};
	for (const [what, [name, was, is, other]] of Object.entries(cases))
		it(`is found in another page: ${what}`, () => {
			const some = pages({
				[name]: was,
				otra: `Del mes.\n${other}\n- Alquiler al día.`,
				clima: "- Llovió 300 veces.",
			});
			assert.deepEqual(
				alsoSaid(some, some[0], { ...some[0]!, text: is }).map(({ page, line }) => `${page}:${line}`),
				["otra:2"],
			);
		});
	it("is not one that didn't change, a small one of something else, nor a line that has the new one", () => {
		const some = pages({
			faro: "- Puerto: 7461. Teléfono: 444-1234.\n- Abre 5 días.",
			otra: "- Llamar al 444-1234.\n- Hay 5 mesas.\n- Va por el 7538 (era el 7461).",
		});
		const is = "- Puerto: 7538. Teléfono: 444-1234.\n- Abre 6 días.";
		assert.deepEqual(alsoSaid(some, some[0], { ...some[0]!, text: is }), []);
	});
	it("is not told of where it is all over, but beside a word of the matter", () => {
		const some = pages({
			faro: "- Puerto: 8080.",
			otra: `${"- Algo en 8080.\n".repeat(20)}- El puerto 8080 de faro.`,
		});
		const { lines, more } = all(also.alsoSaid(some, some[0], { ...some[0]!, text: "- Puerto: 9090." }));
		assert.deepEqual([lines.map(({ line }) => line), more], [[21], 0]);
	});
});

describe("with as much as there may be", () => {
	let seed = 7;
	const next = (most: number) => {
		seed = (seed * 48_271) % 2_147_483_647;
		return seed % most;
	};
	const word = () => `pal${String.fromCharCode(97 + next(26), 97 + next(26))}abra`;
	const line = () => `- ${Array.from({ length: 6 }, word).join(" ")} ${next(9_999)}`;
	const page = (chars: number, one = line) => {
		let text = "";
		for (let more = one(); text.length + more.length < chars; more = one()) text += `${more}\n`;
		return text;
	};
	/** The longest the thread was held, and how long it all took. */
	async function held(work: () => Promise<unknown>): Promise<{ longest: number; took: number }> {
		let longest = 0;
		let last = performance.now();
		let isOn = true;
		const tick = () => {
			const now = performance.now();
			longest = Math.max(longest, now - last);
			last = now;
			if (isOn) setImmediate(tick);
		};
		setImmediate(tick);
		await new Promise((go) => setImmediate(go));
		const began = performance.now();
		last = began;
		await work();
		await new Promise((go) => setImmediate(go));
		isOn = false;
		return { longest, took: performance.now() - began };
	}
	const shapes: Record<string, [count: number, chars: number, one?: () => string]> = {
		"6 pages of 56,000": [6, 56_000],
		"40 pages of 6,000": [40, 6_000],
		"100 pages, all there may be": [100, WIKI_MAX / 100 - 10],
		"pages of one line": [6, PAGE_MAX - 10, () => `- ${Array.from({ length: 5_900 }, word).join(" ")} ${next(99)}`],
		"pages of one word a line": [6, PAGE_MAX - 10, () => `${next(9_999)}`],
		"pages that say the same over and over": [6, PAGE_MAX - 10, () => `- la misma palabra ${next(9)}`],
	};
	for (const [what, [count, chars, one]] of Object.entries(shapes))
		it(`never holds the server's thread for 100 ms: ${what}`, async () => {
			const some = pages(Object.fromEntries(Array.from({ length: count }, (_, n) => [`p${n}`, page(chars, one)])));
			const anew = { ...some[0]!, text: page(chars, one) };
			const edited = { ...some[0]!, text: some[0]!.text.replace(/\d+/, "77777") };
			const times: string[] = [];
			for (const after of [anew, edited]) {
				const { longest, took } = await held(() => inSlices(also.alsoSaid(some, some[0], after)));
				times.push(`${Math.round(longest)}/${Math.round(took)}`);
				assert.ok(longest < 100, `${longest} ms`);
				assert.ok(took < 1_500, `${took} ms`);
			}
			const { longest, took } = await held(() => inSlices(find.findText(some, "palabra misma 77777")));
			times.push(`${Math.round(longest)}/${Math.round(took)}`);
			assert.ok(longest < 100, `${longest} ms`);
			console.log(`${what}: written anew, edited, looked through (held/took ms): ${times.join(", ")}`);
		});
	it("says when it had no time for all", () => {
		const some = pages({ a: "- Puerto: 7461.", b: page(20_000) });
		let now = 0;
		const slow = () => {
			now += 200;
			return now;
		};
		const { lines, isPart } = all(also.alsoSaid(some, some[0], { ...some[0]!, text: "- Puerto: 1." }, slow));
		assert.deepEqual([lines, isPart], [[], true]);
		assert.equal(all(also.alsoSaid(some, some[0], { ...some[0]!, text: page(20_000) })).isPart, true);
		assert.equal(all(also.alsoSaid(some, some[0], { ...some[0]!, text: "- Puerto: 1." })).isPart, false);
	});
});
