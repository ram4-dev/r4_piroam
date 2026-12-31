// Every number of the README, from `resultados/*.jsonl`: `README.plantilla.md` names them, and `leeme` fills them in.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { at, byTheFall, type Fall, facts, of, rows } from "./informe.ts";
import { RULES } from "./regla.ts";
import type { Known } from "./sonda/contract.ts";

const share = <T>(mine: readonly T[], test: (row: T) => boolean) => of(mine.filter(test).length, mine.length);
const seconds = (ms: number) => (ms / 1000).toFixed(1).replace(".", ",");
type Copies = { placed: number; queued: number };
type Found = Record<string, { status: string; reason: string } & Copies>;
const wentOn = (found: Found) => Object.values(found).some(({ status }) => status === "done");
const isIn = ({ placed, queued }: Copies) => placed + queued > 0;

export function cifras(): Record<string, string | number> {
	return {
		...delArranque(),
		...deCrear(),
		...deAjenas(),
		...deCarrera(),
		...deCancelar(),
		...deArchivar(),
		...deRepetir(),
	};
}

function delArranque() {
	const all = rows<Fall>("arranque");
	const after = all.filter((r) => r.restarted);
	const placed = after.filter((r) => r.known.sentBoot !== "");
	const same = [...all.filter((r) => !r.restarted), ...rows<{ known: Known }>("mismo-arranque")];
	const differs = ({ known }: { known: Known }) => known.sentBoot !== known.nowBoot;
	const sentAtEdge = rows<Fall>("al-filo");
	const failed = (each: Fall[]) => each.filter((r) => r.known.status === "unanswered");
	const falls = [...failed(after), ...failed(sentAtEdge)].filter(byTheFall);
	const own = failed(after).filter((r) => !byTheFall(r));
	const edge = failed(sentAtEdge).filter((r) => !byTheFall(r));
	const by = (name: keyof typeof RULES, each: Fall[]) => share(each, (r) => RULES[name](facts(r)));
	const design = "arranque + sin tokens + 10 s";
	const clock = "arranque + sin tokens + nadie arriba";
	const note = "arranque + sin tokens + sin nota del worker";
	const until = ({ known, killedAt }: Fall) => killedAt - known.endedAt;
	const wrong = edge.filter((r) => RULES[note](facts(r)));
	const working = after.filter((r) => ["corre", "piensa"].includes(r.role));
	return {
		"arranque.muertes": new Set(after.map((r) => r.round)).size,
		"arranque.visto": share(placed, differs),
		"arranque.falsos": share(same, differs),
		"regla.caidas.cambio": by("arranque", falls),
		"regla.caidas.diseno": by(design, falls),
		"regla.caidas.reloj": by(clock, falls),
		"regla.caidas.nota": by(note, falls),
		"regla.caidas.alreves": by("nota del worker", falls),
		"regla.propias.cambio": by("arranque", own),
		"regla.propias.diseno": by(design, own),
		"regla.propias.reloj": by(clock, own),
		"regla.propias.nota": by(note, own),
		"regla.filo.cambio": by("arranque", edge),
		"regla.filo.diseno": by(design, edge),
		"regla.filo.reloj": by(clock, edge),
		"regla.filo.nota": by(note, edge),
		"filo.muertes": new Set(sentAtEdge.map((r) => r.round)).size,
		"filo.envios": sentAtEdge.length,
		"filo.no-llegaron": sentAtEdge.filter((r) => r.known.status === "absent").length,
		"filo.confundidas": wrong.length,
		"filo.la-mas-lejana": Math.max(...wrong.map(until)),
		"filo.antes-de-50": share(
			edge.filter((r) => until(r) >= 50),
			(r) => RULES[note](facts(r)),
		),
		"arranque.siguieron": share(working, (r) => r.known.status === "done"),
	};
}

function deCrear() {
	type Row = {
		how: string;
		renamed: boolean;
		found: number;
		strangers: number;
		wrote: boolean;
		marked: boolean;
		after: string;
	};
	const all = rows<Row>("crear");
	const of_ = (how: string) => {
		const mine = all.filter((r) => r.how === how);
		const lost = mine.filter((r) => r.strangers > 0);
		const alone = lost.filter((r) => r.found === 1 && !r.wrote);
		return { mine, lost, alone, found: lost.filter((r) => r.found === 1) };
	};
	const [before, during] = [of_("al volver"), of_("durante")];
	const clean = (r: Row) => r.marked && r.after === "archived";
	const line = (name: string, each: ReturnType<typeof of_>) => ({
		[`crear.${name}.veces`]: each.mine.length,
		[`crear.${name}.quedo`]: each.lost.length,
		[`crear.${name}.varias`]: each.mine.filter((r) => r.strangers > 1 || r.found > 1).length,
		[`crear.${name}.hallada`]: each.found.length,
		[`crear.${name}.vacia`]: share(each.alone, clean),
	});
	return {
		"crear.muertes": all.length,
		"crear.vacias": share([...before.alone, ...during.alone], clean),
		"crear.escritas-marcadas": share(
			all.filter((r) => r.wrote && r.found === 1),
			(r) => r.marked,
		),
		"crear.renombradas-halladas": share(
			all.filter((r) => r.renamed && r.strangers > 0),
			(r) => r.found > 0,
		),
		...line("recien", before),
		...line("durante", during),
	};
}

function deAjenas() {
	type Row = { inside: number; left: number; fails: boolean; shared: boolean | null; together: number; known: Known };
	const all = rows<Row>("ajenas");
	const joined = all.filter((r) => r.left > 0);
	const after = rows<{ foreignInRun: number; foreignByOrder: number }>("ajena-despues");
	return {
		"ajenas.shared": share(
			all.filter((r) => r.shared !== null),
			(r) => r.shared === true && r.known.reason !== "aborted",
		),
		"ajenas.contadas": share(all, (r) => r.known.foreignInRun === r.together),
		"ajenas.bien": all.filter((r) => !r.fails).length,
		"ajenas.mal": all.filter((r) => r.fails).length,
		"ajenas.contexto": share(all, (r) => r.known.foreignBefore > 0),
		"ajenas.arrastradas": share(joined, (r) => r.together > r.inside),
		"ajena-despues.nota": share(after, (r) => r.foreignInRun > 0),
		"ajena-despues.orden": share(after, (r) => r.foreignByOrder > 0),
	};
}

function deCarrera() {
	type Row = { how: string; known: Known; theirs: { status: string } };
	const all = [...rows<Row>("carrera"), ...rows<Row>("carrera-al-entrar")];
	const lines = ["stop", "look-then-stop", "own-task", "own-task-continue"].map((how) => {
		const mine = all.filter((r) => r.how === how);
		const count = (test: (r: Row) => boolean) => mine.filter(test).length;
		const lost = (r: Row) => r.theirs.status === "unanswered";
		return {
			[`carrera.${how}.frenados`]: count((r) => lost(r) && r.known.foreignInRun > 0),
			[`carrera.${how}.retirados`]: count((r) => lost(r) && r.known.foreignInRun === 0),
			[`carrera.${how}.esperando`]: count((r) => r.theirs.status === "queued"),
			[`carrera.${how}.contestados`]: count((r) => r.theirs.status === "done"),
			[`carrera.${how}.perdidos`]: share(mine, lost),
			[`carrera.${how}.en-espera`]: share(mine, (r) => r.theirs.status === "queued"),
		};
	});
	return Object.assign({ "carrera.veces": all.filter((r) => r.how === "stop").length }, ...lines) as Record<
		string,
		string | number
	>;
}

function deCancelar() {
	type Row = {
		round: number;
		how: string;
		cut: boolean;
		role: string;
		ms: number;
		shared?: boolean;
		known: Known;
		theirs: { status: string };
	};
	const all = rows<Row>("cancelar-al-arrancar");
	const own = all.filter((r) => r.role === "corre" || r.role === "piensa");
	const queued = all.filter((r) => r.role === "en cola");
	const mixed = (how: string) => all.filter((r) => r.role === "con ajeno" && r.how === how);
	const stopped = (r: Row) => r.known.reason === "aborted";
	const right = (r: Row) =>
		r.role === "con ajeno" && r.how === "own-task" ? r.shared === true && r.known.status === "done" : stopped(r);
	const ms = all.map((r) => r.ms);
	return {
		"cancelar.rondas": new Set(all.map((r) => r.round)).size,
		"cancelar.bien": share(all, right),
		"cancelar.nuestras": share(own, stopped),
		"cancelar.cola": share(queued, (r) => stopped(r) && r.theirs.status === "done"),
		"cancelar.ajeno.tarea": share(mixed("own-task"), (r) => r.shared === true && r.known.status === "done"),
		"cancelar.ajeno.poc": share(mixed("stop"), (r) => stopped(r) && r.theirs.status === "unanswered"),
		"cancelar.mediana": seconds(at(ms, 0.5)),
		"cancelar.p95": seconds(at(ms, 0.95)),
	};
}

function deArchivar() {
	type Send = { kind: string; code: string; ms: number };
	type Row = {
		what: string;
		way: string;
		sealMs: number;
		wentOnMs: number;
		workerLeftMs: number;
		runnerSaysMs: number;
		observedMs: number;
		sends: { during: Send; after: Send };
		found: { found: Found };
	};
	const all = rows<Row>("archivar");
	type Dead = { way: string; whileArchived: Send; found: { found: Found } };
	const dead = rows<Dead>("archivar-al-morir");
	type Late = { way: string; restoredAfter: number | null; kind: string; late: { status: string } };
	const late = rows<Late>("demorado");
	const alone = rows<{ way: string; restored: number[]; restarted: number[] }>("restaurar");
	const begun = ([uno, dos]: number[]) => uno! > 1 || dos! > 0;
	const lines = ["archivar", "sellar"].map((way) => {
		const mine = all.filter((r) => r.way === way);
		const entered = mine.filter((r) => r.sends.during.kind === "in");
		const restored = late.filter((r) => r.way === way && r.restoredAfter !== null);
		const quiet = alone.filter((r) => r.way === way);
		return {
			[`${way}.durante`]: share(mine, (r) => r.sends.during.kind === "in"),
			[`${way}.durante.corrio`]: share(entered, (r) => r.found.found.durante?.status === "done"),
			[`${way}.despues`]: share(mine, (r) => r.sends.after.kind === "in"),
			[`${way}.en-camino`]: share(restored, (r) => r.late.status === "done"),
			[`${way}.siguio`]: share(mine, (r) => wentOn(r.found.found)),
			[`${way}.sola`]: share(quiet, (r) => begun(r.restored)),
			[`${way}.reinicio`]: share(quiet, (r) => begun(r.restarted)),
			[`${way}.muriendo`]: share(
				dead.filter((r) => r.way === way),
				(r) => wentOn(r.found.found),
			),
		};
	});
	const command = all.filter((r) => !["suelto", "modelo"].includes(r.what));
	const model = all.filter((r) => r.what === "modelo");
	const loose = all.filter((r) => r.what === "suelto");
	const worst = (each: Row[]) => Math.max(...each.map((r) => r.wentOnMs));
	const unsure = ({ kind, code }: Send) => kind === "refused" && code !== "forbidden";
	const after = all.map((r) => r.sends.after);
	type Other = { what: string; sealed: { stopped: number }; copies: Copies };
	const other = rows<Other>("sellar-en-otra");
	return Object.assign(
		{
			"archivar.veces": all.length,
			"archivar.despues.total": share(all, (r) => r.sends.after.kind === "in"),
			"archivar.muriendo.entraron": share(dead, (r) => r.whileArchived.kind === "in"),
			"archivar.quieta": share(
				late.filter((r) => r.restoredAfter === null),
				(r) => r.kind === "refused",
			),
			"archivar.durante.sin-saber": share(all, (r) => unsure(r.sends.during)),
			"archivar.despues.sin-saber": share(all, (r) => unsure(r.sends.after)),
			"archivar.sin-saber.adentro": share(
				all.filter((r) => unsure(r.sends.during) || unsure(r.sends.after)),
				(r) =>
					(unsure(r.sends.during) && isIn(r.found.found.durante!)) ||
					(unsure(r.sends.after) && isIn(r.found.found.después!)),
			),
			"archivar.rechazo.mediana": seconds(
				at(
					after.map((s) => s.ms),
					0.5,
				),
			),
			"archivar.rechazo.peor": seconds(Math.max(...after.map((s) => s.ms))),
			"sellar.mediana": at(
				all.filter((r) => r.way === "sellar").map((r) => r.sealMs),
				0.5,
			),
			"parar.modelo.veces": model.length,
			"parar.modelo.peor": worst(model),
			"parar.comando.veces": command.length,
			"parar.comando.peor": worst(command),
			"parar.comando.tarde": share(command, (r) => r.wentOnMs > 60),
			"parar.comando.tras-sdk": share(command, (r) => r.wentOnMs > r.runnerSaysMs),
			"parar.worker.mediana": at(
				all.map((r) => r.workerLeftMs),
				0.5,
			),
			"parar.worker.peor": Math.max(...all.map((r) => r.workerLeftMs)),
			"parar.suelto.sobrevive": share(
				loose,
				(r) => r.wentOnMs > r.workerLeftMs && r.observedMs - r.wentOnMs < 1_000,
			),
			"sello.otra.principal": share(
				other.filter((r) => r.what === "a la principal"),
				(r) => isIn(r.copies),
			),
			"sello.otra.suya": share(
				other.filter((r) => r.what === "a la suya"),
				(r) => isIn(r.copies),
			),
			"sello.otra.trabajando": share(
				other.filter((r) => r.what === "trabajando"),
				(r) => r.sealed.stopped === 1 && !isIn(r.copies),
			),
		},
		...lines,
	) as Record<string, string | number>;
}

function deRepetir() {
	type How = { status: string; reason: string; answer: string };
	const same = (a: How, b: How) => a.status === b.status && a.reason === b.reason && a.answer === b.answer;
	const once = ({ placed, queued }: Copies) => placed + queued <= 1;
	type Alive = { what: string; ended: How; again: How[]; copies: Copies; starts: number };
	const alive = rows<Alive>("repetir");
	type Dead = { round: number; role: string; ended: How; last: How; end: How | null; copies: Copies; starts: number };
	const dead = rows<Dead>("repetir-al-morir");
	const other = rows<{ way: string; same: boolean; copies: Copies }>("repetir-en-otra");
	const goodAlive = (r: Alive) =>
		once(r.copies) && r.starts <= 1 && r.again.slice(-3).every((one) => same(one, r.ended));
	const goodDead = (r: Dead) => once(r.copies) && same(r.last, r.ended);
	const good = alive.filter(goodAlive).length + dead.filter(goodDead).length;
	return {
		"repetir.por-caso": alive.length / new Set(alive.map((r) => r.what)).size,
		"repetir.total": of(good, alive.length + dead.length),
		"repetir.vivo": share(alive, goodAlive),
		"repetir.muerto": share(dead, goodDead),
		"repetir.muertes": new Set(dead.map((r) => r.round)).size,
		"repetir.mismo-final": share(
			dead.filter((r) => r.end !== null),
			(r) => same(r.end!, r.last),
		),
		"repetir.otro-pedido": share(dead, (r) => r.starts > 1),
		"repetir.otra.dos-veces": share(
			other.filter((r) => r.way === "a la principal"),
			(r) => !once(r.copies),
		),
		"repetir.otra.suya": share(
			other.filter((r) => r.way === "a la suya"),
			(r) => once(r.copies) && r.same,
		),
		"errores.reportados": rows("errores").length,
	};
}

const read = (name: string) => readFileSync(fileURLToPath(new URL(name, import.meta.url)), "utf8");
export const plantilla = () => read("./README.plantilla.md");
/** The README as the data has it now. */
export function leeme(): string {
	const values = cifras();
	return plantilla().replace(/\{\{([^}]+)\}\}/g, (_all, name: string) => {
		const value = values[name];
		if (value === undefined) throw new Error(`README.plantilla.md: no hay una cifra "${name}"`);
		return String(value);
	});
}
