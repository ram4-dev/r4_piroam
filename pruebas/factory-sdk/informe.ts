// The tables of the report, from `resultados/*.jsonl`: `npm run informe`.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { type Facts, isTyped, RULES } from "./regla.ts";
import type { Known } from "./sonda/contract.ts";

export const rows = <T>(name: string): T[] => {
	const path = fileURLToPath(new URL(`./resultados/${name}.jsonl`, import.meta.url));
	if (!existsSync(path)) return [];
	const lines = readFileSync(path, "utf8").split("\n").filter(Boolean);
	return lines.map((line) => JSON.parse(line) as T);
};
const table = (title: string, head: string[], body: (string | number)[][]) => {
	console.log(`\n### ${title}\n\n| ${head.join(" | ")} |\n|${head.map(() => "---").join("|")}|`);
	for (const line of body) console.log(`| ${line.join(" | ")} |`);
};
export const of = (part: number, all: number) => `${part} de ${all}`;
export const at = (values: number[], share: number) =>
	values.toSorted((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * share))] ?? 0;

export type Fall = {
	round: number;
	role: string;
	boot: string;
	sentAt: number;
	restarted: boolean;
	aliveAt: number;
	bootedAt: number;
	readyAt: number;
	killedAt: number;
	known: Known;
};
/** The truth, which no rule may read: the harness's own words, which no scripted failure says. */
export const byTheFall = ({ known }: Fall) =>
	known.reason === "model_error" &&
	known.detail.startsWith("API key auth failed") &&
	known.detail.endsWith("link closed");
/** `every`: how often the old server noted it was alive; the runs noted it each 250 ms. */
export const facts = ({ known, aliveAt, bootedAt }: Fall, every = 250): Facts => ({
	...known,
	bootedAt,
	aliveAt: aliveAt - (aliveAt % every),
});

function arranque() {
	const all = rows<Fall>("arranque");
	if (all.length === 0) return;
	const after = all.filter(({ restarted }) => restarted);
	const placed = after.filter(({ known }) => known.sentBoot !== "");
	const same = all.filter(({ restarted }) => !restarted);
	const others = rows<{ reloaded: boolean; otherWorker: boolean; known: Known }>("mismo-arranque");
	const seen = ({ known }: { known: Known }) => known.sentBoot !== known.nowBoot;
	table(
		`¿Se ve que el servidor es otro? ${new Set(after.map(({ round }) => round)).size} muertes`,
		["Caso", "Dice «cambió»"],
		[
			["Murió y volvió", of(placed.filter(seen).length, placed.length)],
			[
				"El arranque guardado es el que envió",
				of(placed.filter((r) => r.known.sentBoot === r.boot).length, placed.length),
			],
			["Mismo servidor", of(same.filter(seen).length, same.length)],
			["Mismo servidor, otro worker", of(others.filter(seen).length, others.filter((r) => r.otherWorker).length)],
			[
				"De ellos, con el plugin recargado",
				of(others.filter((r) => r.reloaded && seen(r)).length, others.filter((r) => r.reloaded).length),
			],
		],
	);
	const roles = [...new Set(after.map(({ role }) => role))].sort();
	table(
		"Qué le hizo la caída a cada corrida",
		["Estaba", "Terminó bien", "Falló por la caída", "Falló por lo suyo", "El SDK lo dice", "No llegó"],
		roles.map((role) => {
			const mine = after.filter((each) => each.role === role);
			const count = (test: (row: Fall) => boolean) => mine.filter(test).length;
			return [
				role,
				count(({ known }) => known.status === "done"),
				count(byTheFall),
				count((r) => r.known.reason === "model_error" && !byTheFall(r)),
				count((r) => isTyped(r.known)),
				count(({ known }) => known.status === "absent"),
			];
		}),
	);
	const failed = all.filter(({ known }) => known.status === "unanswered");
	const caused = failed.filter(byTheFall);
	const own = failed.filter((row) => !byTheFall(row));
	const before = own.filter((r) => r.role === "falla antes" && r.restarted);
	const later = own.filter((r) => r.role === "falla después");
	// The same failures as `before`, asked about while their server lived: one failure, looked at twice.
	const alive = own.filter((r) => !r.restarted);
	const rule = (name: string, test: (row: Fall) => boolean) => [
		...[name, of(caused.filter(test).length, caused.length)],
		...[before, later, alive].map((mine) => of(mine.filter(test).length, mine.length)),
	];
	const nobody = RULES["arranque + sin tokens + nadie arriba"];
	table(
		"¿La falla fue la caída? Cada regla",
		["Regla", "Caídas", "Falla propia antes", "Falla propia después", "La de antes, vista por el mismo servidor"],
		[
			...Object.entries(RULES).map(([name, test]) => rule(name, (row) => test(facts(row)))),
			...[1_000, 5_000].map((every) =>
				rule(`la de «nadie arriba», con señal cada ${every / 1000} s`, (r) => nobody(facts(r, every))),
			),
		],
	);
	const sentAtEdge = rows<Fall>("al-filo");
	const edge = sentAtEdge.filter(({ known }) => known.status === "unanswered");
	if (edge.length > 0) {
		const theirs = edge.filter(byTheFall);
		const mine = edge.filter((row) => !byTheFall(row));
		const line = (name: string, test: (row: Fall) => boolean) => [
			...[name, of(theirs.filter(test).length, theirs.length), of(mine.filter(test).length, mine.length)],
		];
		table(
			"Lo mismo con fallas propias en los últimos 300 ms",
			["Regla", "Aciertos", "Falsos positivos"],
			Object.entries(RULES).map(([name, test]) => line(name, (row) => test(facts(row)))),
		);
		const before = mine.map(({ known, killedAt }) => killedAt - known.endedAt);
		console.log(
			`\nEsas fallas propias, antes de la muerte: de ${Math.min(...before)} a ${Math.max(...before)} ms. De ${sentAtEdge.length} envíos, ${sentAtEdge.filter(({ known }) => known.status === "absent").length} no llegaron y no cuentan.`,
		);
	}
	const late = caused.map(({ known, killedAt }) => known.endedAt - killedAt);
	const down = after.map(({ bootedAt, killedAt }) => bootedAt - killedAt);
	console.log(
		`\nDe la muerte a la falla escrita: mediana ${at(late, 0.5)} ms, de ${Math.min(...late)} a ${Math.max(...late)}. De la muerte al servidor nuevo: mediana ${at(down, 0.5)} ms.`,
	);
}

function crear() {
	type Row = {
		how: string;
		renamed: boolean;
		found: number;
		strangers: number;
		contents: { entries: number; inputs: number; tasks: number; working: boolean } | null;
		wrote: boolean;
		marked: boolean;
		after: string;
		lookMs?: number;
	};
	const all = rows<Row>("crear");
	if (all.length === 0) return;
	const empty = ({ contents }: Row) =>
		contents !== null && contents.entries + contents.inputs + contents.tasks === 0 && !contents.working;
	table(
		`Una sesión perdida al crear: ${all.length} cortes`,
		[
			"Corte",
			"Cortes",
			"Quedó una sesión",
			"Más de una",
			"Hallada por nombre",
			"Vacía",
			"Archivada",
			"Escrita por otro: vacía",
		],
		[...new Set(all.map(({ how }) => how))].sort().map((how) => {
			const mine = all.filter((row) => row.how === how);
			const lost = mine.filter((row) => row.strangers > 0);
			const found = lost.filter((row) => row.found === 1);
			const alone = found.filter((row) => !row.wrote);
			const wrote = found.filter((row) => row.wrote);
			return [
				...[how, mine.length, lost.length, mine.filter((row) => row.strangers > 1 || row.found > 1).length],
				...[of(found.length, lost.length), of(alone.filter(empty).length, alone.length)],
				...[of(alone.filter((row) => row.after === "archived").length, alone.length)],
				of(wrote.filter(empty).length, wrote.length),
			];
		}),
	);
	const renamed = all.filter((row) => row.renamed && row.strangers > 0);
	const looks = all.flatMap(({ lookMs }) => (lookMs === undefined ? [] : [lookMs]));
	console.log(
		`\nCon otro nombre: ${renamed.length}, halladas por nombre ${renamed.filter((r) => r.found > 0).length}. Mirar si está vacía: mediana ${at(looks, 0.5)} ms, p95 ${at(looks, 0.95)} ms.`,
	);
}

function cancelar() {
	type Row = {
		how: string;
		cut: boolean;
		role: string;
		ms: number;
		shared?: boolean;
		error?: string;
		known: Known;
		theirs: { status: string };
	};
	const all = rows<Row>("cancelar-al-arrancar");
	if (all.length === 0) return;
	table(
		"Cancelar mientras el servidor arranca",
		["Forma", "Estaba", "Veces", "Frenada", "Terminó bien igual", "Dijo `shared`", "Error", "Lo ajeno siguió"],
		["own-task", "stop"].flatMap((how) =>
			["corre", "piensa", "en cola", "con ajeno"].map((role) => {
				const mine = all.filter((row) => row.how === how && row.role === role);
				const count = (test: (row: Row) => boolean) => mine.filter(test).length;
				const theirs = role === "en cola" || role === "con ajeno";
				return [
					...[how, role, mine.length, count((r) => r.known.reason === "aborted")],
					...[count((r) => r.known.status === "done"), count((r) => r.shared === true)],
					...[count((r) => r.error !== undefined), theirs ? count((r) => r.theirs.status === "done") : "—"],
				];
			}),
		),
	);
	for (const cut of [false, true]) {
		const ms = all.filter((row) => row.cut === cut).map((row) => row.ms);
		console.log(
			`\n${cut ? "Cortado otra vez en medio" : "Un solo corte"}: el pedido se cierra a los ${at(ms, 0.5)} ms de vivo el servidor (mediana), p95 ${at(ms, 0.95)}.`,
		);
	}
}

function ajenas() {
	type Row = {
		inside: number;
		behind: number;
		left: number;
		fails: boolean;
		shared: boolean | null;
		together: number;
		known: Known;
	};
	const all = rows<Row>("ajenas");
	if (all.length === 0) return;
	table(
		"Entradas ajenas, al final de cada corrida",
		["Final", "Ajenas de verdad", "Corridas", "Bien contadas", "Canceladas con ellas adentro", "`shared` y siguió"],
		[false, true]
			.flatMap((fails) =>
				[...new Set(all.map(({ together }) => together))].sort().map((together) => {
					const mine = all.filter((row) => row.fails === fails && row.together === together);
					const asked = mine.filter((row) => row.shared !== null);
					return [
						...[fails ? "falló" : "bien", together, mine.length],
						of(mine.filter((row) => row.known.foreignInRun === together).length, mine.length),
						...[asked.length, asked.filter((r) => r.shared === true && r.known.reason !== "aborted").length],
					];
				}),
			)
			.filter((line) => line[2] !== 0),
	);
	const joined = all.filter((row) => row.left > 0);
	console.log(
		`\nCon alguna ajena en la sesión antes de la corrida: ${all.filter((r) => r.known.foreignBefore > 0).length}. Corridas que se llevaron una que había quedado en cola de una anterior fallida: ${joined.filter((r) => r.together > r.inside).length} de ${joined.length}.`,
	);
}

function carrera() {
	type Row = {
		how: string;
		when: string;
		author: string;
		whenBusy: string;
		shared: boolean;
		atCancel: Known;
		known: Known;
		theirs: { status: string; reason: string };
	};
	const all = [...rows<Row>("carrera"), ...rows<Row>("carrera-al-entrar")];
	if (all.length === 0) return;
	const line = (mine: Row[]) => {
		const count = (test: (row: Row) => boolean) => mine.filter(test).length;
		return [
			mine.length,
			count((r) => r.known.reason === "aborted"),
			count((r) => r.shared),
			count((r) => !r.shared && r.known.status === "done"),
			count((r) => r.theirs.status === "done"),
			count((r) => r.theirs.status === "unanswered" && r.known.foreignInRun > 0),
			count((r) => r.theirs.status === "unanswered" && r.known.foreignInRun === 0),
			count((r) => r.theirs.status === "queued"),
		];
	};
	const head = [
		"Veces",
		"Lo nuestro frenado",
		"`shared`",
		"Ya había terminado",
		"Lo ajeno contestado",
		"Frenado en la corrida",
		"Retirado de la cola",
		"Quedó en cola",
	];
	const hows = [...new Set(all.map(({ how }) => how))].sort();
	table(
		"Cancelar justo cuando llega un mensaje ajeno",
		["Forma", "Momento", ...head],
		hows.flatMap((how) =>
			["en medio", "al borde", "al entrar"].map((when) => [
				how,
				when,
				...line(all.filter((r) => r.how === how && r.when === when)),
			]),
		),
	);
	table(
		"Lo mismo, según quién escribe",
		["Forma", "De", ...head],
		hows.flatMap((how) =>
			["person", "plugin"].map((who) => [how, who, ...line(all.filter((r) => r.how === how && r.author === who))]),
		),
	);
}

type Found = Record<string, { status: string; reason: string; placed: number; queued: number }>;
const share = <T>(mine: T[], test: (row: T) => boolean) => of(mine.filter(test).length, mine.length);
const worst = (values: (number | null)[]) => {
	const known = values.filter((value) => value !== null);
	return known.length === 0 ? "—" : `${at(known, 0.5)} / ${at(known, 0.95)} / ${Math.max(...known)}`;
};
/** Something of ours began or went on after the restore: it ended, and not because we stopped it before. */
const wentOn = (found: Found) => Object.values(found).some(({ status }) => status === "done");

function archivar() {
	type Send = { kind: string; code: string; ms: number };
	type Row = {
		what: string;
		way: string;
		sealMs: number;
		archiveMs: number;
		wentOnMs: number;
		workerLeftMs: number | null;
		runnerSaysMs: number | null;
		woke: boolean;
		sends: { during: Send; after: Send };
		found: { alone: boolean; found: Found };
	};
	const all = rows<Row>("archivar");
	if (all.length > 0) {
		const groups = [...new Set(all.map(({ what }) => what))].flatMap((what) =>
			["archivar", "sellar"].map((way) => ({
				what,
				way,
				mine: all.filter((r) => r.what === what && r.way === way),
			})),
		);
		table(
			"Archivar: hasta cuándo sigue corriendo (ms desde la respuesta: mediana / p95 / máximo)",
			[
				"Trabajando en",
				"Forma",
				"Veces",
				"Última señal de vida",
				"Se fue el worker",
				"Lo dice el SDK",
				"Señales después de eso",
			],
			groups.map(({ what, way, mine }) => [
				...[what, way, mine.length, worst(mine.map((r) => r.wentOnMs))],
				...[worst(mine.map((r) => r.workerLeftMs)), worst(mine.map((r) => r.runnerSaysMs))],
				mine.filter((r) => r.runnerSaysMs !== null && r.wentOnMs > r.runnerSaysMs).length,
			]),
		);
		table(
			"Archivar: los envíos nuestros, y qué pasa al restaurar",
			[
				"Trabajando en",
				"Forma",
				"Durante: entró",
				"Durante: rechazado",
				"Durante: sin saber",
				"Después: rechazado o sin saber",
				"Despertó archivada",
				"Restaurada y tocada: algo nuestro siguió",
			],
			groups.map(({ what, way, mine }) => [
				...[what, way, share(mine, (r) => r.sends.during.kind === "in")],
				...[
					share(mine, (r) => r.sends.during.code === "forbidden"),
					share(mine, (r) => r.sends.during.kind === "refused" && r.sends.during.code !== "forbidden"),
					share(mine, (r) => r.sends.after.kind === "refused"),
				],
				...[share(mine, (r) => r.woke), share(mine, (r) => wentOn(r.found.found))],
			]),
		);
		const codes = (which: "during" | "after") =>
			[...new Set(all.map((r) => r.sends[which].code))].map(
				(code) => `${code || "entró"} ${all.filter((r) => r.sends[which].code === code).length}`,
			);
		const plain = all.filter((r) => r.way === "archivar" && r.sends.during.kind === "in");
		console.log(
			`\nDurante: ${codes("during").join(", ")}. Después: ${codes("after").join(", ")}, en ${worst(all.map((r) => r.sends.after.ms))} ms.`,
		);
		console.log(
			`Entraron durante el archivado, sin sellar: ${plain.length}; corrieron al restaurar: ${plain.filter((r) => r.found.found.durante?.status === "done").length}. Más de una copia: ${all.filter((r) => Object.values(r.found.found).some((f) => f.placed + f.queued > 1)).length}. Sellar tarda ${worst(all.filter((r) => r.way === "sellar").map((r) => r.sealMs))} ms; archivar, ${worst(all.map((r) => r.archiveMs))}.`,
		);
	}
	type Dead = {
		what: string;
		way: string;
		atBoot: string;
		answered: boolean;
		woke: boolean;
		whileArchived: { kind: string; code: string };
		inTheEnd: string;
		wentOnMs: number;
		found: { found: Found };
	};
	const dead = rows<Dead>("archivar-al-morir");
	if (dead.length > 0)
		table(
			"Archivar con el servidor muriendo",
			[
				"Forma",
				"Al volver",
				"Veces",
				"Despertó archivada",
				"Repetido, archivada: rechazado",
				"Última señal desde la muerte (ms)",
				"Al restaurar: algo nuestro siguió",
			],
			["archivar", "sellar"].flatMap((way) =>
				["archived", "live"].map((atBoot) => {
					const mine = dead.filter((r) => r.way === way && r.atBoot === atBoot);
					return [
						...[
							way,
							atBoot === "archived" ? "archivada" : "no archivada",
							mine.length,
							share(mine, (r) => r.woke),
						],
						...[share(mine, (r) => r.whileArchived.kind === "refused"), worst(mine.map((r) => r.wentOnMs))],
						share(mine, (r) => wentOn(r.found.found)),
					];
				}),
			),
		);
	type Late = { way: string; restoredAfter: number | null; kind: string; ms: number; late: { status: string } };
	const late = rows<Late>("demorado");
	if (late.length > 0)
		table(
			"Un envío a una archivada cuyo worker tarda 1,5 s en arrancar",
			["Forma", "La restauran mientras tanto", "Veces", "Entró y corrió", "Rechazado", "Hasta la respuesta (ms)"],
			[
				["archivar", false],
				["archivar", true],
				["sellar", true],
			].map(([way, restored]) => {
				const mine = late.filter((r) => r.way === way && (r.restoredAfter !== null) === restored);
				return [
					...[String(way), restored === true ? "sí" : "no", mine.length],
					...[share(mine, (r) => r.late.status === "done"), share(mine, (r) => r.kind === "refused")],
					worst(mine.map((r) => r.ms)),
				];
			}),
		);
	type Other = { what: string; code: string; sealed: { stopped: number }; copies: { placed: number; queued: number } };
	const other = rows<Other>("sellar-en-otra");
	if (other.length > 0)
		table(
			"Sellada, y con otra conversación principal",
			["Envío", "Veces", "Rechazado por el sello", "Entró", "Corrida nuestra frenada al sellar"],
			[...new Set(other.map(({ what }) => what))].sort().map((what) => {
				const mine = other.filter((r) => r.what === what);
				return [
					...[what, mine.length, share(mine, (r) => r.code === "forbidden")],
					...[
						share(mine, (r) => r.copies.placed + r.copies.queued > 0),
						mine.filter((r) => r.sealed.stopped > 0).length,
					],
				];
			}),
		);
	const alone = rows<{ way: string; restored: number[]; restarted: number[] }>("restaurar");
	if (alone.length > 0)
		table(
			"Restaurada y sin que nadie la toque: ¿arranca sola?",
			["Forma", "Veces", "En 3 s", "Al reiniciar el servidor: sigue lo que corría", "y arranca lo que esperaba"],
			["archivar", "sellar"].map((way) => {
				const mine = alone.filter((r) => r.way === way);
				return [
					...[way, mine.length, share(mine, (r) => r.restored[0]! > 1 || r.restored[1]! > 0)],
					...[share(mine, (r) => r.restarted[0]! > 1), share(mine, (r) => r.restarted[1]! > 0)],
				];
			}),
		);
}

function repetir() {
	type How = { status: string; reason: string; answer: string };
	const same = (a: How, b: How) => a.status === b.status && a.reason === b.reason && a.answer === b.answer;
	type Copies = { placed: number; queued: number };
	const once = ({ copies }: { copies: Copies }) => copies.placed + copies.queued <= 1;
	const all = rows<{ what: string; ended: How; again: How[]; copies: Copies; starts: number }>("repetir");
	const head = ["Veces", "Entró una sola vez", "La repetida dice cómo terminó", "Corrió más de una vez"];
	if (all.length > 0)
		table(
			"Repetir el mismo envío",
			["Caso", ...head],
			[...new Set(all.map(({ what }) => what))].sort().map((what) => {
				const mine = all.filter((r) => r.what === what);
				return [
					...[
						what,
						mine.length,
						share(mine, once),
						share(mine, (r) => r.again.slice(-3).every((a) => same(a, r.ended))),
					],
					mine.filter((r) => r.starts > 1).length,
				];
			}),
		);
	type Dead = { role: string; first: How; ended: How; last: How; end: How | null; copies: Copies; starts: number };
	const dead = rows<Dead>("repetir-al-morir");
	if (dead.length > 0)
		table(
			"Repetir con el servidor muerto en medio",
			["Estaba", ...head, "Igual que antes de morir"],
			[...new Set(dead.map(({ role }) => role))].sort().map((role) => {
				const mine = dead.filter((r) => r.role === role);
				const known = mine.filter((r) => r.end !== null);
				return [
					...[role, mine.length, share(mine, once), share(mine, (r) => same(r.last, r.ended))],
					...[
						mine.filter((r) => r.starts > 1).length,
						known.length === 0 ? "—" : share(known, (r) => same(r.end!, r.last)),
					],
				];
			}),
		);
	const other = rows<{ way: string; same: boolean; copies: Copies }>("repetir-en-otra");
	if (other.length > 0)
		table(
			"Repetir cuando la sesión ya tiene otra conversación principal",
			["Se repite", "Veces", "Entró una sola vez", "Contestó lo de aquel"],
			[...new Set(other.map(({ way }) => way))].sort().map((way) => {
				const mine = other.filter((r) => r.way === way);
				return [way, mine.length, share(mine, once), share(mine, (r) => r.same)];
			}),
		);
}

function resto() {
	const after = rows<{ foreignInRun: number; foreignByOrder: number }>("ajena-despues");
	console.log(
		`\nUn mensaje después de una corrida nuestra cancelada, ${after.length} veces. Contado como de ella, con la nota: ${after.filter((r) => r.foreignInRun > 0).length}; solo por el orden: ${after.filter((r) => r.foreignByOrder > 0).length}.`,
	);
	const kinds = rows<{ tanda: string; kind: string }>("errores").map(({ tanda, kind }) => `${tanda}: ${kind}`);
	table(
		"Errores que reportaron los servidores",
		["Tanda y clase", "Veces"],
		[...new Set(kinds)].sort().map((kind) => [kind, kinds.filter((each) => each === kind).length]),
	);
}

if (import.meta.main) {
	for (const print of [arranque, crear, cancelar, ajenas, carrera, archivar, repetir, resto]) print();
	// Not awaited: it imports this file, which would wait for itself.
	void import("./cifras.ts").then(({ cifras, leeme }) => {
		console.log("\n### Cada número del README\n");
		for (const [name, value] of Object.entries(cifras())) console.log(`- ${name}: ${value}`);
		if (!process.argv.includes("--escribir")) return;
		writeFileSync(fileURLToPath(new URL("./README.md", import.meta.url)), leeme());
	});
}
