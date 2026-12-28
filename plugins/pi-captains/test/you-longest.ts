// Every kind of piece, with short words and with the longest it may have.
import { fileURLToPath } from "node:url";
import { readPiece } from "../you-pieces.ts";
import type { YouPage } from "./you-page.ts";

const path = fileURLToPath(new URL("../collies/mate.webp", import.meta.url));

/** Exactly as many characters as a text may have. */
const long = (words: string, most: number) =>
	words
		.repeat(most)
		.slice(0, most - 1)
		.trimEnd()
		.padEnd(most, "o");
const TITLE = long("Internacionalización de las notificaciones ", 60);
const TEXT = long("Tres pagos de prueba pasaron y ninguno falló en la última hora ", 160);
const SHORTER = long("Tres pagos de prueba pasaron y ninguno falló en la última hora ", 140);
const LABEL = (nth: number) => `${nth} ${long("Contraproducentemente azul ", 38)}`;
const three = (words: string) => [1, 2, 3].map((nth) => `${nth} ${long(words, 22)}`);
const files = (count: number, label?: (nth: number) => string) =>
	Array.from({ length: count }, (_, at) => ({ path, ...(label === undefined ? {} : { label: label(at + 1) }) }));
const bars = (count: number, label: (nth: number) => string, value: (nth: number) => number) =>
	Array.from({ length: count }, (_, at) => ({ label: label(at + 1), value: value(at + 1) }));
const days = (nth: number) => `Day ${nth}`;

/** By `id`: `gone-`, its files made room for others. */
export const PIECES = [
	{ id: "text", kind: "text", text: "It is out." },
	{ id: "text-long", kind: "text", title: TITLE, text: TEXT },
	{ id: "job", kind: "job", title: "Agenda", stage: "stuck" },
	{ id: "job-long", kind: "job", title: TITLE, text: TEXT, stage: "stuck" },
	{ id: "decision", kind: "decision", title: "Publish?", actions: ["Yes", "No"] },
	{ id: "decision-long", kind: "decision", title: TITLE, text: TEXT, actions: three("Publicar ahora mismo ") },
	{ id: "question", kind: "question", title: "Which one?", actions: ["A", "B"] },
	{ id: "question-long", kind: "question", title: TITLE, text: TEXT, actions: three("Contraproducentemente ") },
	{ id: "choice", kind: "choice", title: "Which logo?", files: files(2, (nth) => `L${nth}`) },
	{ id: "choice-long", kind: "choice", title: TITLE, text: TEXT, files: files(4, LABEL) },
	{ id: "trouble", kind: "trouble", title: "Not sent", value: "2 of 40" },
	{ id: "trouble-long", kind: "trouble", title: TITLE, text: TEXT, value: "US$ 1.250.000,99" },
	{ id: "compare", kind: "compare", title: "Before and now", files: files(2) },
	{ id: "compare-long", kind: "compare", title: TITLE, text: TEXT, files: files(2, LABEL) },
	{ id: "images", kind: "images", title: "Screens", files: files(1) },
	{ id: "images-long", kind: "images", title: TITLE, text: TEXT, files: files(6, LABEL) },
	{ id: "audio", kind: "audio", title: "Listen", text: "It is out." },
	{ id: "audio-long", kind: "audio", title: TITLE, text: long("Tres pagos de prueba pasaron y ninguno falló ", 400) },
	{ id: "number", kind: "number", title: "Faster", value: "1.2 s", series: bars(3, days, (nth) => 60 / nth) },
	{ id: "number-money", kind: "number", title: "Sold", value: "US$ 1.250", series: bars(3, days, (nth) => 400 * nth) },
	{
		...{ id: "number-long", kind: "number", title: TITLE, text: TEXT, value: "US$ 1.250.000,99" },
		series: bars(
			8,
			(nth) => `${nth} septiembre`,
			(nth) => 1_234_567.89 * nth,
		),
	},
	{ id: "number-wide", kind: "number", title: "Wide", value: "MMMMMMMMMMMMMMMM", series: bars(2, days, (nth) => nth) },
	{ id: "try", kind: "try", title: "Try it", url: "https://example.com", actions: ["Open"] },
	{
		...{ id: "try-long", kind: "try", title: TITLE, text: TEXT, url: "https://example.com" },
		actions: [long("Contraproducentemente ", 24)],
	},
	{
		id: "number-share",
		kind: "number",
		title: "Fewer calls",
		text: SHORTER,
		value: "34 %",
		series: bars(6, days, (nth) => 90 / nth),
	},
	{
		id: "number-eight",
		kind: "number",
		title: "Fewer calls",
		text: SHORTER,
		value: "34 %",
		series: bars(8, days, (nth) => 90 / nth),
	},
	{
		id: "decision-seen",
		kind: "decision",
		title: TITLE,
		text: TEXT,
		actions: three("Publicar ahora mismo "),
		files: files(1),
	},
	{ id: "trouble-seen", kind: "trouble", title: TITLE, text: TEXT, value: "US$ 1.250.000,99", files: files(1) },
	{
		id: "choice-logo",
		kind: "choice",
		title: TITLE,
		text: TEXT,
		files: files(4, (nth) => `Logo ${nth}, azul con blanco`),
	},
	{ id: "choice-word", kind: "choice", title: "Which one?", files: files(4, (nth) => `Transparente ${nth}`) },
	{
		id: "gone-decision",
		kind: "decision",
		title: TITLE,
		text: TEXT,
		actions: three("Publicar ahora mismo "),
		files: files(1),
	},
	{ id: "gone-choice", kind: "choice", title: "Which logo?", files: files(2, (nth) => `L${nth}`) },
	{ id: "gone-choice-three", kind: "choice", title: TITLE, text: TEXT, files: files(3, (nth) => `Logo ${nth}, azul`) },
	{
		id: "gone-choice-logo",
		kind: "choice",
		title: TITLE,
		text: TEXT,
		files: files(4, (nth) => `Logo ${nth}, azul con blanco`),
	},
	{ id: "gone-choice-long", kind: "choice", title: TITLE, text: TEXT, files: files(4, LABEL) },
	{ id: "gone-compare", kind: "compare", title: "Before and now", files: files(2) },
	{ id: "gone-compare-long", kind: "compare", title: TITLE, text: TEXT, files: files(2, LABEL) },
	{ id: "gone-images", kind: "images", title: "Screens", files: files(2) },
	{ id: "gone-images-long", kind: "images", title: TITLE, text: TEXT, files: files(6, LABEL) },
	{ id: "gone-video", kind: "video", title: "How it goes", files: files(1) },
	{ id: "gone-video-long", kind: "video", title: TITLE, text: TEXT, files: files(1) },
];

/** Shows them to their owner: all, or those of `ids`. */
export async function showAll(page: YouPage, ids?: readonly string[]): Promise<void> {
	for (const given of PIECES) {
		if (ids?.includes(given.id) === false) continue;
		const read = readPiece(given);
		if ("wrong" in read) throw new Error(`${given.id}: ${read.wrong.join("; ")}`);
		const { piece } = read;
		if (given.id.startsWith("gone-")) await page.lead((you, ctx) => you.show({ piece, kept: [] }, ctx));
		else await page.show(given);
	}
}
