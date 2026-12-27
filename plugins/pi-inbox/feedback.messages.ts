// The words of what the person answers, apart from the rest of the Inbox's.
import { formatTime } from "@earendil-works/pi-roam/v1";
import { inboxPlugin } from "./plugin.ts";

const date = (at: number): string => formatTime(at, { day: "numeric", month: "short", year: "numeric" });
const many = (count: number): string => count.toLocaleString("en");
/** With a point, as it is written there. */
const muchas = (count: number): string => many(count).replaceAll(",", ".");

export const feedbackMessages = inboxPlugin.messages(
	{
		en: {
			date,
			many,
			asked: "Was it important?",
			yes: "Yes",
			no: "No",
			noted: "Noted.",
			missed: "This was important",
			didMissed: "Noted. It is in what needs your attention.",
			settings: "Inbox settings",
			back: "Back to the list",
			title: "Did it get it right?",
			line: "What you answer when something is marked as important, or when it should have been.",
			ask: "Ask me when I press Done",
			askLine: "Asked in the same notice, and gone by itself. Not answering keeps nothing.",
			answers: "Answers",
			right: "Right",
			rightOf: (right: number, known: number) => `${many(right)} of ${many(known)}`,
			extra: "Not important",
			extraLine: "It was marked and shouldn't have been",
			missedCount: "Missed",
			missedLine: "It wasn't marked and should have been",
			unknown: (count: number) =>
				count === 1
					? "Of 1 it isn't known how it had been marked: it isn't counted as right or wrong."
					: `Of ${many(count)} it isn't known how they had been marked: they aren't counted as right or wrong.`,
			keeps: "What is kept",
			keepsLine:
				"In your Pi, only for you: how it was marked and why, what you answered, and the first words with numbers, links and addresses masked. Never the message as it was, its files, or anything about codes and passwords. Of muted chats and of senders you chose Never for, no words; and if you delete a message, its chat or its account, its words go too. It goes nowhere.",
			most: "At most",
			days: "For",
			forDays: (days: number) =>
				days < 365 ? `${Math.round(days / 30)} months` : days < 730 ? "1 year" : "3 years",
			over: (count: number) =>
				count === 1 ? "The oldest answer will be deleted." : `The ${many(count)} oldest answers will be deleted.`,
			goOn: "Go on",
			cancel: "Cancel",
			all: "All",
			wrong: "Where it was wrong",
			show: "Show",
			none: "No answers yet. The next time you press Done on something important, it asks you.",
			noneWrong: "None where it was wrong.",
			more: "Show more",
			markedYes: "Marked as important",
			markedNo: "Not marked",
			markedUnknown: "Not known how it was marked",
			ruleFirst: "first contact",
			ruleMuted: "muted",
			byModel: (model: string) => `by ${model}`,
			was: "Was it important?",
			noWords_private: "Without its words: it was about codes or access.",
			noWords_out: "Without its words: you left this chat or sender out.",
			noWords_none: "Without its words: there was nothing sure to keep.",
			noWords_gone: "Without its words: the message, its chat or its account was deleted.",
			noWords_always: "Without its words: you chose Always for this sender, so it is never sorted.",
			forget: "Delete this answer",
			forgetAll: "Delete all",
			sureAll: (count: number) => (count === 1 ? "Delete your only answer?" : `Delete your ${many(count)} answers?`),
			yesAll: "Yes, delete",
			export: "Export (JSONL)",
			exportLine:
				"One answer per line, to use elsewhere. The file has the masked words: keep it as something of yours.",
			mail: "Mail",
			whatsapp: "WhatsApp",
		},
		es: {
			date,
			many: muchas,
			asked: "¿Era importante?",
			yes: "Sí",
			no: "No",
			noted: "Anotado.",
			missed: "Esto era importante",
			didMissed: "Anotado. Está en Necesitan tu atención.",
			settings: "Ajustes del Inbox",
			back: "Volver a la lista",
			title: "¿Acertó?",
			line: "Lo que contestás cuando algo se marca como importante, o cuando debía marcarse.",
			ask: "Preguntarme al tocar Listo",
			askLine: "Pregunta en el mismo aviso y se va sola. Si no contestás, no se guarda nada.",
			answers: "Respuestas",
			right: "Acertó",
			rightOf: (right: number, known: number) => `${muchas(right)} de ${muchas(known)}`,
			extra: "No era importante",
			extraLine: "Lo marcó y no hacía falta",
			missedCount: "Se le pasó",
			missedLine: "No lo marcó y era importante",
			unknown: (count: number) =>
				count === 1
					? "De 1 no se sabe cómo estaba marcada: no cuenta como acierto ni como error."
					: `De ${muchas(count)} no se sabe cómo estaban marcadas: no cuentan como acierto ni como error.`,
			keeps: "Qué se guarda",
			keepsLine:
				"En tu Pi y solo para vos: cómo estaba marcado y por qué, qué contestaste, y las primeras palabras con los números, enlaces y direcciones tapados. Nunca el mensaje original, ni adjuntos, ni nada que hable de códigos o claves. De los chats silenciados y los remitentes en Nunca, ninguna palabra; y si borrás un mensaje, su chat o su cuenta, se borran también. No sale a ningún lado.",
			most: "Como mucho",
			days: "Durante",
			forDays: (days: number) => (days < 365 ? `${Math.round(days / 30)} meses` : days < 730 ? "1 año" : "3 años"),
			over: (count: number) =>
				count === 1 ? "Se borra la respuesta más vieja." : `Se borran las ${muchas(count)} respuestas más viejas.`,
			goOn: "Seguir",
			cancel: "Cancelar",
			all: "Todas",
			wrong: "Donde se equivocó",
			show: "Mostrar",
			none: "Todavía no hay respuestas. La próxima vez que toques Listo en algo importante, te pregunta.",
			noneWrong: "Ninguna donde se haya equivocado.",
			more: "Mostrar más",
			markedYes: "Marcado como importante",
			markedNo: "Sin marcar",
			markedUnknown: "No se sabe cómo estaba marcado",
			ruleFirst: "primer contacto",
			ruleMuted: "silenciado",
			byModel: (model: string) => `por ${model}`,
			was: "¿Era importante?",
			noWords_private: "Sin sus palabras: hablaba de códigos o accesos.",
			noWords_out: "Sin sus palabras: dejaste afuera este chat o remitente.",
			noWords_none: "Sin sus palabras: no había nada seguro para guardar.",
			noWords_gone: "Sin sus palabras: se borró el mensaje, su chat o su cuenta.",
			noWords_always: "Sin sus palabras: este remitente está en Siempre y no hace falta clasificarlo.",
			forget: "Borrar esta respuesta",
			forgetAll: "Borrar todas",
			sureAll: (count: number) =>
				count === 1 ? "¿Borrar tu única respuesta?" : `¿Borrar tus ${muchas(count)} respuestas?`,
			yesAll: "Sí, borrar",
			export: "Exportar (JSONL)",
			exportLine:
				"Una respuesta por línea, para usar en otro lado. El archivo lleva las palabras tapadas: cuidalo como algo tuyo.",
			mail: "Correo",
			whatsapp: "WhatsApp",
		},
	},
	"feedback",
);
