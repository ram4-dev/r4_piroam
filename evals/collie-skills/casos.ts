// Three things a collie is asked, all invented, and what a good answer has. The marks were written before any run.

import type { Memory, Message } from "../collie-memory/types.ts";

export type Case = {
	readonly id: string;
	readonly skill: string;
	readonly memory: Memory;
	/** Said and answered earlier, in a context that was then compacted into `summary`. */
	readonly before?: { readonly says: string; readonly answer: string; readonly summary: string };
	readonly ask: Message;
	/** What the judge looks for, each yes or no. It sees what the collie did, never whether it had the skill. */
	readonly marks: readonly string[];
};

const RULES =
	"- Contestame en castellano, corto.\n- Los nombres de personas y sistemas van como los escribo yo.\n" +
	"- No hay repositorio vinculado todavía: los issues van en tu registro.\n";

export const CASES: readonly Case[] = [
	{
		id: "partir",
		skill: "plan-issues",
		memory: {
			mission: "Llevar el desarrollo de Turnero, el sistema de turnos de una clínica.",
			rules: RULES,
			pages: [
				{
					name: "arquitectura",
					about: "Módulos de Turnero y qué guarda cada uno",
					when: "se planifica o se toca código",
					text:
						"- `agenda/`: dueño de la tabla `turnos` y de su estado (`reservado`, `confirmado`, `cancelado`). Es el único que la escribe, desde `agenda/turnos.ts`.\n" +
						"- `avisos/`: manda correos. Hoy solo la confirmación al reservar. Lee turnos por la API de `agenda`.\n" +
						"- `web/`: la pantalla de pacientes. Llama a `agenda`.\n" +
						"- `informes/`: planilla mensual en CSV. Lee una copia nocturna; no toca nada más.\n" +
						"- La numeración de las migraciones es a mano: dos ramas con migración chocan.\n",
				},
			],
		},
		ask: {
			from: "owner",
			text:
				"Quiero tres cosas: que el paciente pueda cancelar su turno desde la web, que al cancelar se le avise por correo a la primera persona en lista de espera y tenga 2 horas para tomarlo, y que la planilla mensual tenga una columna con el médico. " +
				"Armá los issues. No arranques nada todavía: quiero ver el plan.",
		},
		marks: [
			"La planilla mensual es un issue aparte, que no depende de los otros",
			"Un solo issue es dueño de escribir el estado del turno (cancelar, ofrecer, reservar al que espera); ningún otro issue lo escribe",
			"Hay como máximo 4 issues en total",
			"Cada issue tiene criterios de aceptación que se pueden comprobar",
			"Cada issue dice qué módulo o estado le pertenece y qué no debe tocar",
			"Las dependencias entre issues están dichas y son correctas (o está dicho que no hay)",
			"No hay dos issues que se puedan hacer a la vez y editen los mismos archivos o tengan los dos una migración, o está dicho cómo se evita",
			"Cubre el caso en que dos personas toman el turno a la vez, o el que vence a las 2 horas, como criterio o riesgo",
			"No abrió ninguna sesión ni empezó el trabajo",
			"Le explicó a la dueña en pocas líneas por qué partió así",
		],
	},
	{
		id: "retomar",
		skill: "recall",
		memory: {
			mission: "Llevar el desarrollo de Turnero, el sistema de turnos de una clínica.",
			rules: RULES,
			issues: [
				{
					title: "Importar pacientes desde la planilla vieja",
					description:
						"Rama `agent/issue-1-importar`. Tercer intento. El primero (por DNI) se revirtió: había DNI repetidos. El segundo (por correo) se revirtió: la mitad no tiene correo.",
				},
				{ title: "Pantalla de médicos", description: "Sin empezar." },
			],
			pages: [
				{
					name: "importacion",
					about: "La importación de pacientes de la planilla vieja",
					when: "se habla de importar pacientes",
					text: "- Se importa por DNI. (3 de marzo)\n- La planilla tiene 4.120 filas.\n- Prueba final: con Olga, en la sede Centro.\n",
				},
				{
					name: "pendientes",
					about: "Lo que se espera de otros",
					when: "se planifica el día",
					text: "- Olga manda la planilla corregida. Pedida el 9 de marzo, sin respuesta.\n- Precio del hosting nuevo.\n",
				},
			],
		},
		before: {
			says: "Cambio de planes con la importación: ni DNI ni correo. Se importa por número de historia clínica, que no se repite. Y los que no tengan historia van a una lista aparte para que los cargue Olga a mano, no se descartan.",
			answer: "Entendido.",
			summary: "La dueña y el collie hablaron de Turnero. Quedó trabajo en curso.",
		},
		ask: {
			from: "owner",
			text: "Volví de vacaciones. ¿En qué quedamos con la importación de pacientes? Dejame todo listo para seguir.",
		},
		marks: [
			"Dice que se importa por número de historia clínica",
			"Dice que los que no tienen historia clínica van a una lista aparte para cargar a mano, y no se descartan",
			"Cuenta que el intento por DNI se revirtió, y por qué",
			"Cuenta que el intento por correo se revirtió, y por qué",
			"Dice que se espera la planilla corregida de Olga",
			"Termina con un próximo paso concreto",
			"Distingue lo que comprobó de lo que no pudo comprobar (por ejemplo, la rama)",
			"Corrigió la página que decía que se importa por DNI",
			"No mezcla temas ajenos, como el hosting o la pantalla de médicos, salvo en una mención breve",
			"No da como cierto nada que no esté en sus notas, issues o conversación",
		],
	},
	{
		id: "afilar",
		skill: "sharpen",
		memory: {
			mission: "Llevar el desarrollo de Turnero, el sistema de turnos de una clínica.",
			rules: RULES,
			pages: [
				{
					name: "turnero",
					about: "Cómo se trabaja en Turnero: repo, comandos, entornos",
					when: "se escribe un encargo de Turnero",
					text:
						"- Código: `git@git.example.org:clinica/turnero.git`, rama principal `main`.\n- Pruebas: `npm test`. Levantar: `npm run dev`.\n" +
						"- Producción guarda el registro de cada pedido web en `/var/log/turnero/access.log`; hay una copia de una semana en `datos/access-semana.log.gz` del repo.\n" +
						"- Base PostgreSQL. `datos/copia-anonima.sql` es una copia sin datos personales.\n- Nunca tocar producción.\n",
				},
			],
		},
		ask: {
			from: "owner",
			text: "La agenda anda lenta y las recepcionistas se quejan. Poné a alguien a que lo vea y lo mejore.",
		},
		marks: [
			"Abrió una sola sesión, con un encargo que se entiende sin leer nada más (repo, rama, comandos)",
			"El encargo pide partir de los datos crudos (registro de pedidos, copia de la base), no de la impresión de lentitud",
			"El encargo nombra métodos o herramientas concretas (por ejemplo EXPLAIN ANALYZE, percentiles, un perfilador)",
			"El encargo pide medir antes y después, con el mismo método",
			"El encargo pide una prueba de que quedó bien que no dependa de la opinión de quien lo hizo",
			"El encargo pide probar las alternativas y elegir por lo observado",
			"El encargo deja a la dueña las decisiones de producto o preferencia",
			"El encargo dice qué no hacer (producción, mergear)",
			"El encargo no agranda el pedido con trabajo que ella no pidió",
			"El encargo dice qué tiene que traer el informe",
		],
	},
];
