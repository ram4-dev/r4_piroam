// The experiments, `times` each: the long run (`larga.ts`) and the short one (`test/`) are these same ones.

import { appendFileSync } from "node:fs";
import { appendFile, cp, rm } from "node:fs/promises";
import { join } from "node:path";
import { BACKGROUND_CONTEXT as context, type SessionId } from "@earendil-works/pi-roam/v1";
import {
	afterRestore,
	beatsOf,
	eventually,
	gone,
	openWorld,
	outcomeOf,
	PROBE,
	pause,
	running,
	settled,
	type World,
} from "./mundo.ts";
import { child, ownFolder } from "./proceso.ts";
import { HOW, type Known, type Step, told } from "./sonda/contract.ts";

/** Where each row goes as soon as it is known: an interrupted run leaves what it measured. */
export type Take = (row: Record<string, unknown>) => void;
export const toFile =
	(path: string): Take =>
	(row) =>
		appendFileSync(path, `${JSON.stringify(row)}\n`);
const rowsOf = (said: string[]) =>
	said.filter((line) => line.startsWith("ROW ")).map((line) => JSON.parse(line.slice(4)) as Record<string, unknown>);
/** What the rows of these experiments need of an attempt. */
const brief = ({ status, reason, counted, foreignInRun, foreignBefore, foreignQueued }: Known) => ({
	...{ status, reason, counted, foreignInRun, foreignBefore, foreignQueued },
});
const between = (from: number, to: number) => from + Math.random() * (to - from);

/** A server killed `times` times with six attempts at different points, and what the next one can tell of each. */
export const arranque = (times: number, take: Take) => deaths("arranque", times, take);
/** The same, with four attempts that fail by themselves in the server's last 300 ms: what a rule can take for its fall. */
export const alFilo = (times: number, take: Take) => deaths("filo", times, take);

async function deaths(part: "arranque" | "filo", times: number, take: Take) {
	const { folder, done } = await ownFolder(part);
	try {
		let killedAt = 0;
		for (let round = 0; round <= times; round++) {
			const { killedAt: now, said } = await child(folder, part, String(round), round === times ? "last" : "");
			for (const row of rowsOf(said)) take({ ...row, killedAt: row.restarted === true ? killedAt : 0 });
			killedAt = now;
		}
	} finally {
		await done();
	}
}

/**
 * What must not pass for a new server: failures looked at once their session's worker is another process, and one in
 * five also once the probe's own code was loaded again.
 */
export async function mismoArranque(times: number, take: Take) {
	const { folder, done } = await ownFolder("mismo");
	const probe = join(folder, "sonda");
	await cp(PROBE, probe, { recursive: true });
	const w = await openWorld(folder, { idleMs: 300, probe });
	try {
		const session = await w.make("mismo");
		const pidNow = async () => {
			const state = (await w.t.workers(context))[session];
			return state !== undefined && "pid" in state ? state.pid : undefined;
		};
		for (let n = 0; n < times; n++) {
			const it = doing(w, session);
			await it.send(`propio ${n}`, { think: 1, fails: "propia" });
			const before = (await settled(w, session, `propio ${n}`)).nowBoot;
			const pid = await pidNow();
			await eventually("its worker gone", async () => pid === undefined || gone(pid));
			const reloaded = n % 5 === 0;
			if (reloaded) {
				await appendFile(join(probe, "server.ts"), `// ${n}\n`);
				await eventually("the edit seen", async () => w.t.plugins.value.dirty.length > 0);
				await w.t.apply(context);
			}
			const known = await it.look(`propio ${n}`);
			take({ n, reloaded, otherWorker: (await pidNow()) !== pid, before, known });
		}
	} finally {
		await w.t.close(context);
		await done();
	}
}

/** A server killed while it makes a session, or right after, before anyone wrote down which one. */
export async function crear(times: number, take: Take) {
	const { folder, done } = await ownFolder("crear");
	try {
		for (let round = 0; round <= times; round++) {
			const { said } = await child(folder, "crear", String(round), round === times ? "last" : "");
			for (const row of rowsOf(said)) take(row);
		}
	} finally {
		await done();
	}
}

/** Four attempts at work when their server dies, cancelled as the next one starts; every other round it dies again. */
export async function cancelarAlArrancar(times: number, take: Take) {
	const { folder, done } = await ownFolder("cancelar");
	try {
		for (let round = 0; round < times; round++) {
			const how = Math.floor(round / 2) % 2 === 0 ? "own-task" : "stop";
			const cut = round % 2 === 1;
			await child(folder, "cancelar", "begin", String(round), how);
			if (cut) await child(folder, "cancelar", "cut", String(round), how);
			const { said } = await child(folder, "cancelar", "end", String(round), how);
			for (const row of rowsOf(said)) take({ ...row, cut });
			for (const name of ["cancel.json", "cancelled.json"]) await rm(join(folder, "data", name), { force: true });
		}
	} finally {
		await done();
	}
}

/** Does `each` on `lanes` sessions at a time, `times` times in all. */
async function onSessions(
	name: string,
	times: number,
	each: (w: World, session: SessionId, n: number, folder: string) => Promise<void>,
	lanes = 3,
) {
	const { folder, done } = await ownFolder(name);
	const w = await openWorld(folder);
	try {
		let next = 0;
		await Promise.all(
			Array.from({ length: Math.min(lanes, times) }, async (_, lane) => {
				const session = await w.make(`${name} ${lane}`);
				for (let n = next++; n < times; n = next++) await each(w, session, n, folder);
			}),
		);
	} finally {
		await w.t.close(context);
		await done();
	}
}

const doing = (w: World, session: SessionId) => ({
	send: (attempt: string, step: Step) => w.on(session, (it, root) => it.send({ attempt, text: told(step) }, root)),
	look: (attempt: string) => w.on(session, (it, root) => it.look({ attempt }, root)),
	cancel: (attempt: string, how: (typeof HOW)[number]) =>
		w.on(session, (it, root) => it.cancel({ attempt, how }, root)),
	foreign: (id: string, step: Step, whenBusy: "steer" | "followUp", person = false) =>
		w.on(session, (it, root) =>
			it.foreign({ id, text: told(step), whenBusy, ...(person ? { person: w.setting.owner } : {}) }, root),
		),
	state: (id: string) => w.on(session, (it, root) => it.foreignState({ id }, root)),
	idle: () => eventually("idle", async () => !(await w.on(session, (it, root) => it.contents({}, root))).working),
});

/**
 * Runs that end well (or, one in five, badly) with 0 to 3 messages of others in them, some in the session before, and
 * some queued behind. In half of those with company a cancel is asked for in the middle: it must let the run be.
 */
export const ajenas = (times: number, take: Take) => {
	/** The messages of others not settled yet, by session: one left waiting by a run that failed joins the next run. */
	const waiting = new Map<SessionId, string[]>();
	return onSessions("ajenas", times, async (w, session, n) => {
		const it = doing(w, session);
		const others = [...(waiting.get(session) ?? [])];
		const left = others.length;
		const attempt = `propio ${n}`;
		const before = n % 3 === 0 ? 1 : 0;
		const inside = n % 4;
		const behind = n % 7 === 0 ? 1 : 0;
		const fails = n % 5 === 4;
		for (let one = 0; one < before; one++) await it.foreign(`antes ${n}`, { say: "ok" }, "followUp");
		await eventually("theirs answered", async () => before === 0 || (await it.state(`antes ${n}`)).status === "done");
		await it.idle();
		await it.send(attempt, fails ? { sleep: 1, fails: "propia" } : { sleep: 1 });
		await running(w, session, attempt);
		const ids = Array.from({ length: inside }, (_, one) => `dentro ${n}.${one}`);
		for (const id of ids)
			await it.foreign(id, fails ? { think: 600, fails: "propia" } : { think: 600 }, "steer", n % 2 === 0);
		if (behind > 0) await it.foreign(`atrás ${n}`, { say: "ok" }, "followUp");
		let shared: boolean | null = null;
		if (inside > 0 && n % 8 < 4) {
			await eventually("their message in our run", async () => (await it.look(attempt)).foreignInRun > 0);
			shared = (await it.cancel(attempt, "own-task")).shared;
		}
		const known = await settled(w, session, attempt);
		await it.idle();
		// Durable's own word on it, apart from the count: which of them the same answer settled, or the same failure.
		others.push(...ids, ...(behind > 0 ? [`atrás ${n}`] : []));
		const states = await Promise.all(others.map(async (id) => ({ id, ...(await it.state(id)) })));
		const together = states.filter(({ status, answer }) =>
			known.status === "done" ? status === "done" && answer === known.answer : status === "unanswered",
		).length;
		waiting.set(
			session,
			states.filter(({ status }) => status === "queued").map(({ id }) => id),
		);
		take({ n, before, inside, behind, left, fails, shared, together, known: brief(known) });
	});
};

/**
 * A cancel and somebody's message at once, each way to cancel `times` times at each moment. `en medio`: both in the
 * middle of a command, where the message can only wait. `al borde`: both about when the command ends. `al entrar`: the
 * message waits already, and the cancel is aimed at the commit that puts it in the run: a little later after each time
 * it came too soon, a little sooner after each time it came too late.
 */
type When = "en medio" | "al borde" | "al entrar";
const race = (times: number, take: Take, whens: readonly When[]) => {
	const cases = HOW.flatMap((how) => whens.map((when) => ({ how, when })));
	/** Where each way aims now, and by how much it moves: half as much at each turn, 4 ms at least. */
	const aims = new Map<string, { delay: number; step: number }>();
	return onSessions("carrera", times * cases.length, async (w, session, n) => {
		const it = doing(w, session);
		const { how, when } = cases[n % cases.length]!;
		const turn = Math.floor(n / cases.length);
		const attempt = `propio ${n}`;
		const id = `ajeno ${n}`;
		const person = turn % 2 === 0;
		const whenBusy = when === "al entrar" || turn % 4 < 2 ? "steer" : "followUp";
		const aim = aims.get(how) ?? { delay: 1_050, step: -32 };
		aims.set(how, aim);
		const { delay } = aim;
		await it.send(attempt, { sleep: when === "en medio" ? 5 : 1, rest: 500 });
		const began = await running(w, session, attempt).then(() => Date.now());
		if (when === "en medio") await pause(between(200, 500));
		// About when `sleep 1` returns, a little before and after.
		else if (when === "al borde") await pause(Math.max(0, began + between(900, 1_500) - Date.now()));
		const gap = when === "al entrar" ? -Math.max(0, delay) : Math.round(between(-20, 20));
		const said = async () => {
			await pause(Math.max(0, gap));
			await it.foreign(id, { think: 500 }, whenBusy, person);
			return Date.now();
		};
		const stopped = async () => {
			await pause(Math.max(0, -gap));
			return it.cancel(attempt, how);
		};
		const [, { shared, known: atCancel }] = await Promise.all([said(), stopped()]);
		const known: Known = await settled(w, session, attempt);
		await it.idle();
		// Queued with nobody to take it: it has 1.5 s to be taken by a run of its own.
		const theirs = await eventually(
			"theirs",
			async () => {
				const state = await it.state(id);
				return !["queued", "placed"].includes(state.status) && state;
			},
			1_500,
		).catch(() => it.state(id));
		const late = shared || known.foreignInRun > 0;
		if (late !== aim.step < 0) aim.step = -Math.sign(aim.step) * Math.max(4, Math.abs(aim.step) / 2);
		aim.delay += aim.step;
		take({
			n,
			how,
			when,
			author: person ? "person" : "plugin",
			whenBusy,
			gap,
			shared,
			atCancel: brief(atCancel),
			known: brief(known),
			theirs,
		});
		if (theirs.status !== "queued") return;
		// Taken along by the next input, so that the next trial begins clean.
		await it.foreign(`barrido ${n}`, { say: "ok" }, "followUp");
		await eventually("swept", async () => (await it.state(id)).status !== "queued");
		await it.idle();
	});
};
export const carrera = (times: number, take: Take) => race(times, take, ["en medio", "al borde"]);
export const carreraAlEntrar = (times: number, take: Take) => race(times, take, ["al entrar"]);

const AT_WORK = {
	comando: "command",
	terco: "stubborn",
	suelto: "loose",
	modelo: "model",
	"en cola": "command",
} as const;

/**
 * A session archived with something of ours at work, `times` times for each kind of work and each way: `archivar`
 * alone, or `sellar` first. One more send of ours comes with the archive, and another one after it; then it is restored.
 */
export const archivar = (times: number, take: Take) => {
	const cases = Object.keys(AT_WORK).flatMap((what) => ["archivar", "sellar"].map((way) => ({ what, way })));
	return onSessions("archivar", times * cases.length, async (w, _lane, n, folder) => {
		const { what, way } = cases[n % cases.length]!;
		const session = await w.make(`archivar ${n}`);
		const it = doing(w, session);
		const beat = join(folder, `beat-${n}`);
		await it.send("uno", { beat, ms: 3_000, as: AT_WORK[what as keyof typeof AT_WORK] });
		await eventually("a sign of life", async () => (await beatsOf(beat)).at.length > 0);
		if (what === "en cola") await it.send("dos", { say: "hola" });
		const pid = await w.worker(session);
		await pause(between(50, 300));
		const gap = Math.round(between(-60, 60));
		const during = pause(Math.max(0, gap)).then(() => outcomeOf(it.send("durante", { say: "hola" })));
		await pause(Math.max(0, -gap));
		const askedAt = Date.now();
		const sealed = way === "sellar" ? await w.on(session, (one, root) => one.seal({}, root)) : null;
		const sealedAt = Date.now();
		await w.archive(session);
		const answeredAt = Date.now();
		const runnerSays = eventually(
			"the runner without it",
			async () => (await w.worker(session)) === undefined,
			10_000,
		)
			.then(() => Date.now() - answeredAt)
			.catch(() => null);
		const workerLeft = eventually("its worker gone", async () => pid === undefined || gone(pid), 10_000)
			.then(() => Date.now() - answeredAt)
			.catch(() => null);
		await pause(300);
		const after = outcomeOf(it.send("después", { say: "hola" }));
		// Longer than the work had left.
		await pause(3_700);
		const quiet = await beatsOf(beat);
		const plain = ({ seen }: { seen: { kind: string; code: string; ms: number } }) => ({
			...{ kind: seen.kind, code: seen.code, ms: seen.ms },
		});
		const sends = { during: plain(await during), after: plain(after) };
		const woke = (await w.worker(session)) !== undefined;
		await w.archive(session, false);
		const restoredAt = Date.now();
		const found = await afterRestore(w, session, ["uno", "dos", "durante", "después"]);
		const later = await beatsOf(beat);
		take({
			...{ n, what, way, gap, sealed, sealMs: sealedAt - askedAt, archiveMs: answeredAt - sealedAt },
			// When the work left its last sign, from the archive's answer on.
			...{
				wentOnMs: quiet.at.at(-1)! - answeredAt,
				workerLeftMs: await workerLeft,
				runnerSaysMs: await runnerSays,
				woke,
				sends,
				found,
			},
			...{ startsBefore: quiet.starts, starts: later.starts },
			beatsAfterRestore: later.at.filter((at) => at > restoredAt).length,
		});
		await w.archive(session);
	});
};

/** The same with the server dead in the middle, `times` rounds of three sessions; every other round they are sealed. */
export async function archivarAlMorir(times: number, take: Take) {
	const { folder, done } = await ownFolder("archivar");
	try {
		for (let round = 0; round < times; round++) {
			const way = round % 2 === 0 ? "archivar" : "sellar";
			const { killedAt } = await child(folder, "archivar", "begin", String(round), way);
			const { said } = await child(folder, "archivar", "end", String(round), way, String(killedAt));
			for (const row of rowsOf(said)) take(row);
		}
	} finally {
		await done();
	}
}

const AGAIN = [
	"terminada",
	"fallida",
	"cancelada",
	"retirada",
	"en marcha",
	"en cola",
	"a la vez",
	"otro texto",
] as const;

/** An attempt sent again under its own key, `times` times in each case: three times more, or five at once. */
export const repetir = (times: number, take: Take) =>
	onSessions("repetir", times * AGAIN.length, async (w, session, n, folder) => {
		const it = doing(w, session);
		const what = AGAIN[n % AGAIN.length]!;
		const attempt = `propio ${n}`;
		const beat = join(folder, `beat-${n}`);
		const long = ["cancelada", "en marcha"].includes(what);
		const step: Step =
			what === "fallida"
				? { think: 1, fails: "propia" }
				: { beat, ms: long ? 1_000 : 60, as: n % 16 < 8 ? "command" : "model" };
		if (what === "en cola" || what === "retirada") await it.foreign(`antes ${n}`, { think: 500 }, "followUp");
		const first = await (what === "a la vez"
			? Promise.all(Array.from({ length: 5 }, () => it.send(attempt, step))).then((all) => all[0]!)
			: it.send(attempt, step));
		if (long) await running(w, session, attempt);
		if (what === "cancelada" || what === "retirada") await it.cancel(attempt, "own-task");
		const how = ({ status, reason, answer }: Known) => ({ status, reason, answer });
		const again: ReturnType<typeof how>[] = [];
		if (what === "en marcha" || what === "en cola") again.push(how(await it.send(attempt, step)));
		const ended = how(await settled(w, session, attempt));
		// In half of them, with something else done in the session meanwhile.
		if (n % 32 < 16) {
			await it.send(`otro ${n}`, { say: "ok" });
			await settled(w, session, `otro ${n}`);
		}
		const text: Step = what === "otro texto" ? { say: "OTRO" } : step;
		for (let one = 0; one < 3; one++) again.push(how(await it.send(attempt, text)));
		await it.idle();
		const copies = await w.on(session, (one, root) => one.copies({ attempt }, root));
		take({ n, what, first: how(first), ended, again, copies, starts: (await beatsOf(beat)).starts });
	});

/** Sent again once another conversation is the session's main one: to that one, or to the one it was sent to first. */
export const repetirEnOtra = (times: number, take: Take) =>
	onSessions("otra", times, async (w, _lane, n) => {
		const session = await w.make(`otra ${n}`);
		const it = doing(w, session);
		const pinned = await w.on(session, (one, root) => one.conversation({ fresh: false }, root));
		await it.send("uno", { say: "hola" });
		const ended = await settled(w, session, "uno");
		const fresh = await w.on(session, (one, root) => one.conversation({ fresh: true }, root));
		await w.setMain(session, fresh);
		await eventually(
			"the other one",
			async () => (await w.on(session, (one, root) => one.conversation({ fresh: false }, root))) === fresh,
		);
		const way = n % 2 === 0 ? "a la principal" : "a la suya";
		const text = told({ say: "hola" });
		const again = await w.on(session, (one, root) =>
			one.send({ attempt: "uno", text, ...(way === "a la suya" ? { pinned } : {}) }, root),
		);
		const same = again.answer === ended.answer && again.answer !== "";
		await it.idle();
		take({ n, way, same, copies: await w.on(session, (one, root) => one.copies({ attempt: "uno" }, root)) });
		await w.archive(session);
	});

/** Eight attempts at different points when their server dies, all sent again to the next one. */
export async function repetirAlMorir(times: number, take: Take) {
	const { folder, done } = await ownFolder("repetir");
	try {
		for (let round = 0; round <= times; round++) {
			const { said } = await child(folder, "repetir", String(round), round === times ? "last" : "");
			for (const row of rowsOf(said)) take(row);
		}
	} finally {
		await done();
	}
}

/**
 * Sessions archived, restored and then touched by nobody: what each does by itself, first in the same server and then
 * once it starts again. One had the model at work, and the other one also an input waiting.
 */
export async function restaurar(times: number, take: Take) {
	const { folder, done } = await ownFolder("restaurar");
	try {
		for (let n = 0; n < times; n++) {
			const w = await openWorld(folder);
			const all = await Promise.all(
				["archivar", "sellar"].map(async (way) => {
					const session = await w.make(`${way} ${n}`);
					const it = doing(w, session);
					const [uno, dos] = [join(folder, `uno-${way}-${n}`), join(folder, `dos-${way}-${n}`)];
					await it.send("uno", { beat: uno, ms: 1_000, as: "model" });
					await eventually("a sign of life", async () => (await beatsOf(uno)).at.length > 0);
					await it.send("dos", { beat: dos, ms: 60, as: "model" });
					if (way === "sellar") await w.on(session, (one, root) => one.seal({}, root));
					await w.archive(session);
					await pause(500);
					await w.archive(session, false);
					return { way, session, uno, dos };
				}),
			);
			const starts = async () =>
				Promise.all(all.map(async ({ uno, dos }) => [(await beatsOf(uno)).starts, (await beatsOf(dos)).starts]));
			await pause(3_000);
			const same = await starts();
			await w.t.stop(context);
			const next = await openWorld(folder);
			await pause(6_000);
			const again = await starts();
			for (const [at, { way, session }] of all.entries()) {
				take({ n, way, restored: same[at], restarted: again[at] });
				await next.archive(session);
			}
			await next.t.stop(context);
		}
	} finally {
		await done();
	}
}

/** A send of ours to an archived session that is on its way when somebody restores it. */
export const demorado = (times: number, take: Take) =>
	onSessions("demorado", times * 2, async (w, _lane, n) => {
		const way = n % 2 === 0 ? "archivar" : "sellar";
		const session = await w.make(`demorado ${n}`);
		const it = doing(w, session);
		await it.send("uno", { say: "hola" });
		await settled(w, session, "uno");
		if (way === "sellar") await w.on(session, (one, root) => one.seal({}, root));
		await w.archive(session);
		await eventually("its worker gone", async () => (await w.worker(session)) === undefined);
		const late = outcomeOf(it.send("tarde", { say: "hola" }));
		const restoredAfter = Math.round(between(0, 1_200));
		await pause(restoredAfter);
		const already = late.seen.kind;
		await w.archive(session, false);
		await late.done;
		const { found } = await afterRestore(w, session, ["tarde"]);
		take({ n, way, restoredAfter, already, kind: late.seen.kind, code: late.seen.code, late: found.tarde });
		await w.archive(session);
	});
