import { glassPlugin } from "./plugin.ts";

export const messages = glassPlugin.messages({
	en: {
		glass: "Glass",
		transparency: "Transparency",
		transparencyLine: "How much the glass shows of what is behind it. At 0 it is solid.",
		systemFirm: "Your system asks for less transparency or more contrast: the glass is solid.",
		firm: "Solid",
		percent: (through: number) => `${through} %`,
		behind: "A chat goes by behind the glass, and its words are lost on the way.",
		over: "This is how it looks",
		eases: "Turn solid when it slows down",
		easesLine: "If scrolling a chat gets slow, the message box and the tabs turn solid for a while.",
	},
	es: {
		glass: "Vidrio",
		transparency: "Transparencia",
		transparencyLine: "Cuánto deja ver el vidrio de lo que tiene detrás. En 0 es sólido.",
		systemFirm: "Tu sistema pide menos transparencia o más contraste: el vidrio queda sólido.",
		firm: "Sólido",
		percent: (through: number) => `${through} %`,
		behind: "Un chat pasa por detrás del vidrio, y sus palabras se pierden en el camino.",
		over: "Así se ve",
		eases: "Ponerlo sólido si va lento",
		easesLine: "Si deslizar un chat se pone lento, la caja de escribir y las pestañas quedan sólidas un rato.",
	},
});
