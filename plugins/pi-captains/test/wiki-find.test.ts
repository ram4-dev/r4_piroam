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
	/** Each: the page as it was and is, and the line of another that still says what it said. */
	const cases: [name: string, was: string, is: string, other: string][] = [
		["faro", "- Puerto: 7461.", "- Puerto: 7538.", "La tienda corre en faro, en el puerto 7461 detrás de nginx."],
		["faro", "- Puerto: 7461.", "- Puerto: 7538.", "- Abrir 7461 en el cortafuegos."],
		["faro", "- Puerto: 80.", "- Puerto: 443.", "- El monitor mira el 80."],
		["faro", "- Puerto: 7461.", "- Puerto: 7538 (antes, 7461).", "nginx manda al 7461."],
		["faro", "- Puerto: 7461.", "- Puerto: 7461.\n- 26/12: el puerto pasó al 7538.", "nginx manda al 7461."],
		[
			"reparto",
			"El reparto sale los martes.",
			"El reparto sale los jueves.",
			"Dejar las cajas en el depósito el martes temprano.",
		],
		["pagos", "- Encargada: Marta.", "- Encargada: Lucía.", "Mandarle las facturas a Marta los viernes."],
		["pagos", "- Los aprueba Marta Ledesma.", "- Los aprueba Raúl Ortiz.", "Mandar la planilla a Ledesma."],
		["pagos", "Los aprueba Marta.", "Los aprueba Raúl, ya no Marta.", "Mandar la planilla a Marta."],
		["owners", "- Owner: Dana.", "- Owner: Kim.", "Ask Dana before a release."],
		["envios", "- Cuesta $45.", "- Cuesta $60.", "La web dice $45 por envío."],
		["flete", "- Sale 18.000 pesos.", "- Sale 26.500 pesos.", "Viajes: 18000 cada uno."],
		["agencias", "- Sur: comisión del 12 %.", "- Sur: comisión del 9 %.", "Restar el 12% antes de pagar."],
		["servidor", "- Node 22.", "- Node 26.", "El CI usa Node 22."],
		["api", "- Versión v3.", "- Versión v4.", "La app llama a la v3."],
		["base", "- Postgres 15.6.", "- Postgres 16.1.", "El respaldo pide la 15.6 instalada."],
		["dominio", "- Proveedor: donweb.", "- Proveedor: nic.", "La factura de donweb llega en marzo."],
		["marca", "- El botón es verde.", "- El botón es azul.", "Las capturas tienen el botón verde."],
		["sala", "- La sala nueva está cerrada.", "- La sala nueva está abierta.", "Desviar a la gente: sigue cerrada."],
		["mudanza", "- Corte: 14 de enero.", "- Corte: 3 de febrero.", "Avisar a todos antes del 14 de enero."],
		["mudanza", "- Corte: 12/12.", "- Corte: 09/01.", "Avisar a todos antes del 12/12."],
		["imprenta", "Somos el cliente LQ-20931.", "Somos el cliente LQ-30877.", "En el remito va LQ-20931."],
		[
			"api",
			"Está en https://api.faro.test/v2.",
			"Está en https://nueva.faro.test/v3.",
			"- La app llama a https://api.faro.test/v2 al abrir.",
		],
		[
			"api",
			"Está en https://api.faro.test/v2.",
			"Está en https://nueva.faro.test/v3.",
			"- El DNS de api.faro.test vence en mayo.",
		],
		["copias", "Quedan en /srv/acopio/a7.", "Quedan en /srv/gemelo/b2.", "Borrar lo viejo de /srv/acopio/a7."],
		["turnos", "Corre en `faro`.", "Corre en `boya`.", "- Apagar faro los lunes."],
		[
			"reservas",
			"- Se cancela hasta 5 horas antes.",
			"- Se cancela hasta 9 horas antes.",
			"En la ayuda dice 5 horas.",
		],
		["horario", "- Abre de 9 a 17.", "- Abre de 10 a 18.", "El cartel dice de 9 a 17."],
		["equipo", "- Somos 8.", "- Somos 11.", "Pedir almuerzo para 8."],
		["ramas", "- La rama es main.", "- La rama es estable.", "Publicar desde main."],
		[
			"avisos",
			"- Se manda por correo.",
			"- Se manda por WhatsApp.",
			"La plantilla del correo está en la carpeta azul.",
		],
		["clave", "- La guarda Efraín.", "- La guarda Inés.", "Si se pierde la llave, llamar a Efraín."],
		["stock", "- Mínimo: 500 cajas.", "- Mínimo: 200 cajas.", "Imprenta: pedir 500 por vez."],
		["pausa", "- Release freeze: yes.", "- Release freeze: lifted.", "Freeze: yes, until Nora says."],
		[
			"acuerdos",
			"- La agencia Sur cobra 12 por ciento.\n- Grupos de hasta 12.",
			"- La agencia Sur cobra 9 por ciento.\n- Grupos de hasta 12.",
			"- Agencia Sur: 12 por ciento.",
		],
		[
			"lugar",
			"Guardamos los afiches en el galpón.",
			"Guardamos los afiches en la oficina.",
			"El electricista va al galpón.",
		],
		// The word is a part of another there.
		["servidor", "- Node 22.", "- Node 26.", "FROM node:22-alpine"],
		["servidor", "- Python 3.11.", "- Python 3.13.", "FROM python:3.11-slim"],
		["faro", "- Puerto: 80.", "- Puerto: 443.", "docker run -p 80:3000 tienda"],
		["app", "- Versión 2.4.", "- Versión 2.5.", "Bajar app-2.4.zip del servidor."],
		["dominio", "- Proveedor: donweb.", "- Proveedor: nic.", "Entrar a panel.donweb.com con la cuenta de Nora."],
		["dominio", "- Dominio: faro.test.", "- Dominio: boya.test.", "El alta es https://www.faro.test/alta"],
		["turnos", "- Máquina: faro.", "- Máquina: boya.", "El respaldo se llama faro-db."],
		// It is still said of something else in the page.
		[
			"equipo",
			"- Encargada: Marta.",
			"- Encargada: Lucía.\n- Marta pasa a compras.",
			"Mandarle las facturas a Marta.",
		],
		[
			"equipo",
			"- Encargada: Marta.\n- Compras: Marta.",
			"- La lleva Lucía.\n- Compras: Marta.",
			"Las facturas, a Marta.",
		],
		// And here, where it was.
		["compose", "image: node:22-alpine", "image: node:24-alpine", "El CI usa Node 22."],
		["compose", "ports: 80:3000", "ports: 443:3000", "- El monitor mira el 80."],
		[
			"dominio",
			"- Alta: https://www.faro.test/alta",
			"- Alta: https://www.boya.test/alta",
			"El certificado es de faro.test.",
		],
		// Words of a letter or two, or that say little, when they are all that changed.
		["equipos", "- Impresora HP.", "- Impresora Epson.", "Comprar tóner HP."],
		["lenguaje", "- Escrito en Go.", "- Escrito en Rust.", "Contratar a alguien que sepa Go."],
		["pais", "- País: UY.", "- País: AR.", "Los precios van en la moneda de UY."],
		["pagos", "- Encargada: Jo.", "- Encargada: Lucía.", "Mandarle las facturas a Jo."],
		["ropa", "- Talle M.", "- Talle L.", "Pedir remeras M para todos."],
		["planes", "- Vamos con el plan B.", "- Vamos con el plan C.", "Avisar que sigue el plan B."],
		["fiesta", "- ¿Hay fiesta? Sí.", "- ¿Hay fiesta? No.", "Fiesta: sí, comprar bebida."],
		["flags", "- cache: on", "- cache: off", "Con cache on, reiniciar dos veces."],
		["entrada", "- Gratis para todos.", "- Gratis para socios.", "El cartel dice gratis para todos."],
		["turno", "- Avisar antes.", "- Avisar después.", "En la guía: avisar antes."],
		["reparto", "- Sale sin remito.", "- Sale con remito.", "El chofer lo lleva sin remito."],
		["precio", "- Sale 18000.", "- Sale 26500.", "La lista dice 18.000 pesos."],
		["horario", "- Cierra 17:30.", "- Cierra 18:30.", "El cartel dice 17:30."],
		["mail", "- Escribir a ventas@faro.test.", "- Escribir a hola@faro.test.", "La firma dice ventas@faro.test."],
	];
	const change = (some: readonly StoredPage[], is: string) =>
		all(also.alsoSaid(some, some[0], { ...some[0]!, text: is }));
	const at = ({ lines }: also.Also) => lines.map(({ page, line }) => `${page}:${line}`);
	for (const [name, was, is, other] of cases)
		it(`shows the line that still says it: ${was.split("\n")[0]} → ${is.split("\n").at(-1)} | ${other}`, () => {
			const some = pages({
				[name]: was,
				otra: `Del mes.\n${other}\n- Alquiler al día.`,
				clima: "- Llovió 300 veces.",
			});
			assert.deepEqual(at(change(some, is)), ["otra:2"]);
		});

	it("takes a word whole, with no letter nor number beside it", () => {
		const some = pages({ faro: "- Node 22.", otra: "- Puerto 2200, a122, b22c, 3.224." });
		assert.deepEqual(at(change(some, "- Node 26.")), []);
	});
	it("never keeps quiet about what is all over: it shows the likest lines and counts them all", () => {
		const others = Object.fromEntries(
			Array.from({ length: 7 }, (_, n) => [`p${n}`, `- Tema ${n}.\n- Usa el 9317 para algo.`]),
		);
		const some = pages({ faro: "- Puerto: 9317.", ...others, nginx: "- El puerto de faro es 9317." });
		const { lines, still, more } = change(some, "- Puerto: 9400.");
		assert.equal(lines.length, 6);
		assert.equal(`${lines[0]!.page}:${lines[0]!.line}`, "nginx:1", "the likest first");
		assert.deepEqual([still, more], [[{ word: "9317", lines: 8, pages: 8 }], 0]);
	});
	it("counts each word that went, the least said first, and says how many it left out", () => {
		const gone = Array.from({ length: 14 }, (_, n) => `dato${n}`);
		const other = gone.flatMap((word, n) => Array.from({ length: n + 2 }, () => `Va ${word}.`)).join("\n");
		const { lines, still, more } = change(pages({ a: `Usa ${gone.join(" ")}.`, b: other }), "Usa nada.");
		assert.equal(lines.length, 6);
		assert.deepEqual(still[0], { word: "dato0", lines: 2, pages: 1 });
		assert.deepEqual([still.length, more], [10, 4]);
	});
	it("says what it looked for, and what not", () => {
		const some = pages({ faro: "- El puerto de HP es 7461.", otra: "- Nada.\n- HP de la casa." });
		const { lines, sought, skipped } = change(some, "- Un puerto: 7538.");
		assert.deepEqual([lines, sought, skipped], [[], ["7461"], ["El", "de", "HP", "es"]]);
		const { sought: none, skipped: nor } = change(some, `${some[0]!.text}\n- Abre los sábados.`);
		assert.deepEqual([none, nor], [[], []]);
		assert.deepEqual(all(also.alsoSaid(some, undefined, { ...some[0]!, key: "x", name: "nueva" })).sought, []);
	});
	it("doesn't look for what stays: other words of the line, or a line moved", () => {
		const some = pages({
			faro: "- Puerto: 7461. Teléfono: 444-1234.",
			otra: "- Llamar al 444-1234.\n- El rojo grande y el chico.",
		});
		assert.deepEqual(change(some, "- Puerto: 7538. Teléfono: 444-1234.").sought, ["7461"]);
		const two = pages({ a: "- Uno: rojo, grande.\n- Dos: chico.", b: "- El rojo grande y el chico." });
		assert.deepEqual(at(change(two, "- Dos: chico.\n- Uno: rojo, grande.")), []);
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
	async function once(work: () => Promise<unknown>): Promise<{ longest: number; took: number }> {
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
	/** The best of a few: what else the machine does can only add to it. */
	async function held(work: () => Promise<unknown>) {
		let best = await once(work);
		for (let n = 0; n < 4 && best.longest > 40; n++) {
			const again = await once(work);
			if (again.longest < best.longest) best = again;
		}
		return best;
	}
	const shapes: Record<string, [count: number, chars: number, one?: () => string]> = {
		"6 pages of 56,000": [6, 56_000],
		"40 pages of 6,000": [40, 6_000],
		"100 pages, all there may be": [100, WIKI_MAX / 100 - 10],
		"pages of one line": [6, PAGE_MAX - 10, () => `- ${Array.from({ length: 5_900 }, word).join(" ")} ${next(99)}`],
		"pages of one line, no word twice": [
			6,
			PAGE_MAX - 1_990,
			() =>
				Array.from({ length: 8_200 }, () => `x${next(99_999_999).toString(36)}`)
					.join(" ")
					.slice(0, PAGE_MAX - 2_000),
		],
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
		const some = pages({ a: "- Puerto: 7461.", b: page(20_000), c: page(2_000), d: page(2_000) });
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
