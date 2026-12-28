// The shots, in seconds of the video: what is on the set as each one opens, and what happens in it and when.
import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Browser, callAnswer } from "@earendil-works/pi-roam/v1/testing";
import type { OnSet, openSet, Words } from "./set.ts";

export type Take = {
	readonly set: OnSet;
	readonly words: Words;
	readonly browser: Browser;
	/** Where a picture of the made-up app is. */
	readonly picture: (file: string) => string;
	readonly show: () => void;
	readonly hide: () => void;
	/** Takes the pointer to the middle of what a selector names, or to a point, in so many seconds. */
	readonly move: (to: string | { x: number; y: number }, lasts: number) => Promise<void>;
	readonly press: () => Promise<void>;
	readonly release: () => Promise<void>;
	readonly type: (text: string) => Promise<void>;
};
type Shot = {
	readonly lasts: number;
	/** Seconds that go by before the first frame. */
	readonly before?: number;
	/** From when to when each frame is taken by day and by night, for one to go into the other; from there on, by night. */
	readonly night?: readonly [from: number, to: number];
	readonly set?: (words: Words) => Omit<Parameters<typeof openSet>[1], "look">;
	readonly ready: (take: Take) => Promise<void>;
	readonly cues: readonly (readonly [at: number, does: (take: Take) => Promise<void> | void])[];
};
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
const press = (at: number) =>
	[
		[at, ({ press }: Take) => press()],
		[at + 0.11, ({ release }: Take) => release()],
	] as const;
/** The window with nothing at its side: the field and what is over it. */
const alone = async ({ browser }: Take) => {
	await browser.click("[data-coding-rail-collapse]");
	await pause(600);
};
const inFront = (browser: Browser, id: string) =>
	browser.wait(`document.querySelector("[data-you-pane]")?.dataset.youPane === ${JSON.stringify(id)}`);

/** Its collie has seen to each one's last report: nothing is left to do of it. */
const ended = async (flock: OnSet["canela"]) => {
	const reports = [...flock.sessions.values()].map((session) => ({ session, state: "done" as const, note: "Listo" }));
	for (let tries = 0; ; tries++) {
		const all = await flock.lead((book, ctx) => book.attend({ reports }, ctx));
		if (all.every(({ ok }) => ok)) return;
		if (tries > 300) throw new Error(JSON.stringify(all));
		await pause(100);
	}
};
/** A made-up model answers at once: it is held at a command until the cue, as one that takes its time. */
const gate = (name: string) => `$TMPDIR/seguir-${name}`;
const held = (name: string) =>
	callAnswer("bash", {
		command: `for n in $(seq 6000); do [ -e "${gate(name)}" ] && break; sleep 0.1; done; rm -f "${gate(name)}"`,
	});
const goOn = (name: string) => writeFile(join(tmpdir(), `seguir-${name}`), "");
const betaOf = ({ historia: { beta } }: Words) => ({
	id: "beta",
	kind: "decision",
	title: beta.titulo,
	text: beta.texto,
	short: beta.corto,
	actions: beta.botones,
});

export const SHOTS: Readonly<Record<string, Shot>> = {
	lobby: {
		lasts: 6.8,
		before: 6,
		ready: async (take) => {
			await take.set.lobby();
			await alone(take);
		},
		cues: [],
	},
	beta: {
		lasts: 12.6,
		before: 4,
		set: ({ historia: { beta } }) => ({
			waits: true,
			answers: [
				held("beta"),
				callAnswer("show", { id: "abierta", kind: "text", about: "beta", text: beta.respuesta }),
				"Listo.",
			],
		}),
		ready: async (take) => {
			await take.set.you();
			await alone(take);
		},
		cues: [
			[
				0.7,
				async ({ set, words }) => {
					const report = { session: set.asks, state: "owner" as const, note: words.historia.beta.nota };
					for (let tries = 0; ; tries++) {
						const [one] = await set.canela.lead((book, ctx) => book.attend({ reports: [report] }, ctx));
						if (one!.ok) break;
						if (tries > 200) throw new Error(one!.why);
						await pause(100);
					}
					await set.canela.show(betaOf(words));
				},
			],
			[1.5, ({ show }) => show()],
			[1.5, ({ move }) => move("[data-you-notice]", 0.8)],
			...press(2.5),
			[3.9, ({ move, words }) => move(`[data-you-choice="${words.historia.beta.botones[0]}"]`, 0.9)],
			...press(5.3),
			[5.9, ({ move }) => move({ x: 960, y: 600 }, 0.9)],
			[7, ({ hide }) => hide()],
			// Its collie, told, has the session that waited go on, and says so.
			[
				9.1,
				async ({ set }) => {
					await set.canela.lead((book, ctx) =>
						book.tell({ session: set.asks, message: "Abrí la beta.", call: "abrir" }, ctx),
					);
				},
			],
			[9.9, () => goOn("beta")],
		],
	},
	tarjetas: {
		lasts: 12.4,
		before: 3,
		// Told, it goes on with it for the rest of the shot.
		set: () => ({ answers: [held("tarjetas")] }),
		ready: async (take) => {
			const { set, words, picture, browser } = take;
			const { icono, numero, comparar } = words.historia;
			await set.canela.show({
				id: "pantalla",
				kind: "compare",
				title: comparar.titulo,
				text: comparar.texto,
				short: comparar.corto,
				files: ["antes", "ahora"].map((file, at) => ({ path: picture(file), label: comparar.nombres[at] })),
			});
			await set.canela.show({
				id: "uso",
				kind: "number",
				title: numero.titulo,
				text: numero.texto,
				short: numero.corto,
				value: numero.valor,
				series: numero.barras.map(([label, value]) => ({ label, value })),
			});
			await set.canela.show({
				id: "icono",
				kind: "choice",
				title: icono.titulo,
				text: icono.texto,
				short: icono.corto,
				pick: 1,
				files: icono.nombres.map((label, at) => ({ path: picture(`icono-${at}`), label })),
			});
			await set.you();
			await inFront(browser, "icono");
			await alone(take);
		},
		cues: [
			[0, ({ show }) => show()],
			[0.5, ({ move }) => move('[data-you-thumb="1"]', 0.7)],
			...press(1.4),
			[2, ({ move }) => move("[data-you-pane] [data-you-choice]", 0.6)],
			...press(2.9),
			[6.5, ({ move }) => move("[data-you-turn=end]", 0.8)],
			...press(7.5),
			[8.2, ({ move }) => move("[data-you-drag]", 0.6)],
			[9, ({ press }) => press()],
			[9.05, ({ move }) => move({ x: 800, y: 250 }, 0.8)],
			[10.05, ({ move }) => move({ x: 320, y: 250 }, 1.1)],
			[11.4, ({ release }) => release()],
		],
	},
	chat: {
		lasts: 8.4,
		before: 4,
		set: ({ historia: { chat } }) => ({
			answers: [
				held("chat"),
				callAnswer("show", { id: "respuesta", kind: "text", about: "app", text: chat.respuesta }),
				"Listo.",
			],
		}),
		ready: async (take) => {
			const { set, words, browser } = take;
			const { trabajo } = words.historia;
			await set.canela.show({
				id: "app",
				kind: "text",
				title: trabajo.titulo,
				text: trabajo.texto,
				short: trabajo.corto,
			});
			await set.you();
			await inFront(browser, "app");
			await alone(take);
		},
		cues: [
			[0, ({ show }) => show()],
			[0.3, ({ move }) => move("[data-you-text]", 0.8)],
			...press(1.3),
			// A letter each time, as somebody who types well.
			...Array.from(
				{ length: 60 },
				(_, at) =>
					[
						1.7 + at * 0.085,
						async ({ type, words }: Take) => {
							const letter = [...words.historia.chat.pregunta][at];
							if (letter !== undefined) await type(letter);
						},
					] as const,
			),
			[3.1, ({ move }) => move("[data-you-send]", 0.6)],
			...press(3.9),
			[4.5, ({ move }) => move({ x: 1010, y: 560 }, 0.8)],
			[5.3, ({ hide }) => hide()],
			[5.6, () => goOn("chat")],
		],
	},
	noche: {
		lasts: 8,
		before: 5,
		night: [1.2, 3.4],
		set: () => ({ rests: true }),
		ready: async (take) => {
			// The others rest already.
			for (const flock of [take.set.tango, take.set.mora]) await ended(flock);
			await take.set.lobby();
			await alone(take);
		},
		cues: [
			// Its work done, the first flock goes into its pen.
			[0.2, ({ set }) => ended(set.canela)],
		],
	},
};
