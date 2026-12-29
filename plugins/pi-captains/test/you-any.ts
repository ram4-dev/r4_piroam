// Any piece a collie may show, by chance: what one would write, short or as long as it may be, with files that are there
// and files that are gone. The same seed gives the same ones.
import { fileURLToPath } from "node:url";
import { KINDS, type Kind, LIMITS } from "../you-pieces.ts";

const path = fileURLToPath(new URL("../collies/mate.webp", import.meta.url));

/** A number under 1, another each time. */
export type Chance = () => number;
export function chanceOf(seed: number): Chance {
	let at = seed >>> 0;
	return () => {
		at = (at + 0x6d2b79f5) >>> 0;
		let mixed = Math.imul(at ^ (at >>> 15), at | 1);
		mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
		return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
	};
}
export const between = (chance: Chance, least: number, most: number) =>
	least + Math.floor(chance() * (most - least + 1));
export const oneOf = <T>(chance: Chance, all: readonly T[]): T => all[between(chance, 0, all.length - 1)] as T;

const SENTENCES = [
	"¿Publico el cobro con tarjeta?",
	"La agenda nueva ya está en la app de prueba.",
	"Dos avisos no salieron porque la tienda cerró antes.",
	"Internacionalización de las notificaciones de compra.",
	"Pasaron tres pagos de prueba y ninguno falló.",
	"Desde ahora cobra de verdad, con recibo.",
	"The new screens open faster on old phones.",
	"Falta elegir el color del botón de compra.",
	"Se puede volver atrás hasta el lunes a las 18:30.",
	"Which one of them do you like best?",
	"Los clientes con descuento ven el precio final.",
	"Responsabilidad compartida entre administración y soporte.",
];
const BUTTONS = [
	...["Publicar", "Todavía no", "Preguntarle a la tienda", "Sí, con la tarjeta", "Yes", "No", "Probarlo otra vez"],
	...["Esperar hasta el lunes", "Volver a la anterior", "Dejarlo como está"],
];
const NAMES = [
	...["Transparente", "Azul", "Logo 1, azul con blanco", "Con sombra", "Mate", "Chef", "Pantalla de inicio"],
	...["Versión para impresión en blanco y negro", "Medianoche", "El de siempre, un poco más grande", "Verde agua"],
	...["Tarjeta de presentación", "Sin fondo", "Redondeado"],
];
const VALUES = [
	...["1.204", "340", "12.480", "99,95 %", "$ 12.480.300,50", "2 of 40", "1.2 s", "34 %", "US$ 1.250", "−3,5 °C"],
	...["12 h 40 min", "7", "1 de cada 4", "US$ 1.250.000,99", "WWWWWWWWWWWWWWWW"],
];
const TICKS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago"];
const LONG_TICKS = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Septiembre", "1 septiembre"];

/** Sentences one after another: one, or as many as there is room for, cut at a word. */
function words(chance: Chance, most: number): string {
	const wanted = chance() < 0.45 ? most : between(chance, 12, most);
	let text = oneOf(chance, SENTENCES);
	while (text.length < wanted) text += ` ${oneOf(chance, SENTENCES)}`;
	if (text.length <= most) return text;
	return text.slice(0, text.lastIndexOf(" ", most)).trim();
}
/** `count` of `all`, each another. */
function some<T>(chance: Chance, all: readonly T[], count: number): T[] {
	const left = [...all];
	return Array.from({ length: count }, () => left.splice(between(chance, 0, left.length - 1), 1)[0] as T);
}

export type AnyPiece = {
	readonly id: string;
	readonly kind: Kind;
	readonly files?: readonly { readonly path: string; readonly label?: string }[];
	/** Its files made room for others. */
	readonly isGone: boolean;
} & Record<string, unknown>;

export function anyPiece(chance: Chance, id: string, kind: Kind = oneOf(chance, KINDS)): AnyPiece {
	const files = (least: number, most: number, named = chance() < 0.7) =>
		some(chance, NAMES, between(chance, least, most)).map((label) => ({ path, ...(named ? { label } : {}) }));
	const image = () => (chance() < 0.5 ? { files: files(1, 1) } : {});
	const actions = () => ({ actions: some(chance, BUTTONS, between(chance, 2, 3)) });
	const value = () => ({ value: oneOf(chance, VALUES) });
	const own = (): Record<string, unknown> => {
		switch (kind) {
			case "text":
				return image();
			case "job":
				// One that goes well is among the works, and no piece of its own.
				return { stage: "stuck" };
			case "decision":
			case "question":
				return { ...image(), ...actions() };
			case "choice":
				return { files: files(2, 4, true) };
			case "trouble":
				return { ...image(), ...(chance() < 0.7 ? value() : {}) };
			case "compare":
				return { files: files(2, 2) };
			case "images":
				return { files: files(1, 6) };
			case "video":
				return { files: files(1, 1) };
			case "audio":
				return {};
			case "number": {
				const [ticks, count] = [chance() < 0.7 ? TICKS : LONG_TICKS, between(chance, 2, 8)];
				const most = oneOf(chance, [9, 90, 1_300, 12_480_300.5]);
				return {
					...value(),
					series: ticks.slice(0, count).map((label) => ({ label, value: Math.round(chance() * most * 10) / 10 })),
				};
			}
			case "try":
				return { ...image(), url: "https://example.com", actions: [oneOf(chance, BUTTONS)] };
		}
	};
	const isSaid = kind === "audio" || kind === "text";
	return {
		...{ id, kind, title: words(chance, LIMITS.title), ...own() },
		...(isSaid || chance() < 0.75 ? { text: words(chance, kind === "audio" ? LIMITS.spoken : LIMITS.text) } : {}),
		// A picture that is there has no words of its own to be read.
		isGone: kind === "video" || chance() < 0.35,
	};
}

/** What one says about a piece, and what is answered. */
export const anySaid = (chance: Chance) => words(chance, 200);
export const anyReply = (chance: Chance) => ({
	title: words(chance, LIMITS.title),
	text: words(chance, LIMITS.text),
});
