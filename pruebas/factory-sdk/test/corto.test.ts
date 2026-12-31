// Every experiment, a few times each: that what the report says still holds on the SDK this runs with.

import assert from "node:assert/strict";
import { it } from "node:test";
import {
	ajenaDespues,
	ajenas,
	archivar,
	archivarAlMorir,
	arranque,
	cancelarAlArrancar,
	carrera,
	crear,
	demorado,
	mismoArranque,
	repetir,
	repetirAlMorir,
	repetirEnOtra,
	restaurar,
	sellarEnOtra,
	type Take,
} from "../experimentos.ts";
import { byTheFall, type Fall, facts } from "../informe.ts";
import { RULES } from "../regla.ts";
import type { Known } from "../sonda/contract.ts";

async function rowsOf<T>(run: (times: number, take: Take) => Promise<void>, times: number): Promise<T[]> {
	const rows: T[] = [];
	await run(times, (row) => rows.push(row as T));
	return rows;
}

it("a killed server is seen as another one, and only its failures are taken for its fall", async () => {
	const rows = await rowsOf<Fall>(arranque, 3);
	// Whether a death takes a request in flight is chance: it is tried again, never asserted by its first try.
	for (let more = 0; more < 5 && !rows.some(byTheFall); more++) rows.push(...(await rowsOf<Fall>(arranque, 2)));
	for (const { restarted, known, boot } of rows) {
		if (known.sentBoot === "") continue;
		assert.equal(known.sentBoot, boot);
		assert.equal(known.nowBoot !== known.sentBoot, restarted);
	}
	const failed = rows.filter(({ known }) => known.status === "unanswered");
	const rule = RULES["arranque + sin tokens + sin nota del worker"];
	for (const row of failed) assert.equal(rule(facts(row)), byTheFall(row), JSON.stringify(row));
	assert.ok(failed.some(byTheFall), "no failure was the fall's");
	// What was at work goes on by itself.
	for (const { role, known } of rows.filter((row) => ["corre", "piensa"].includes(row.role)))
		assert.equal(known.status, "done", role);
});

it("another worker, or the plugin loaded again, is the same server", async () => {
	for (const row of await rowsOf<{ otherWorker: boolean; known: Known }>(mismoArranque, 3)) {
		assert.equal(row.otherWorker, true);
		assert.equal(row.known.sentBoot, row.known.nowBoot);
	}
});

it("a session a cut hid got nothing and is archived, unless somebody wrote to it", async () => {
	const rows = await rowsOf<{ how: string; found: number; wrote: boolean; marked: boolean; after: string }>(crear, 4);
	assert.ok(rows.some(({ wrote }) => wrote));
	for (const { how, found, wrote, marked, after } of rows) {
		assert.ok(found <= 1);
		if (how === "al volver") assert.equal(found, 1);
		assert.deepEqual([marked, after], found === 0 ? [false, "none"] : wrote ? [false, "live"] : [true, "archived"]);
	}
});

it("a cancel asked for while the server starts is done once, and leaves the runs with others in them", async () => {
	type Row = { role: string; shared: boolean; known: Known; theirs: { status: string } };
	for (const { role, shared, known, theirs } of await rowsOf<Row>(cancelarAlArrancar, 2)) {
		assert.equal(shared, role === "con ajeno");
		assert.equal(known.status, role === "con ajeno" ? "done" : "unanswered", role);
		if (role !== "corre" && role !== "piensa") assert.equal(theirs.status, "done", role);
	}
});

it("the messages of others in a run are counted, however it ended", async () => {
	for (const row of await rowsOf<{ together: number; known: Known; shared: boolean | null }>(ajenas, 20)) {
		assert.equal(row.known.foreignInRun, row.together, JSON.stringify(row));
		assert.notEqual(row.shared, false);
	}
});

it("a message that came after a cancelled attempt is no part of its run, though it looks so in the transcript", async () => {
	type Row = { counted: string; foreignInRun: number; foreignByOrder: number };
	for (const row of await rowsOf<Row>(ajenaDespues, 3))
		assert.deepEqual([row.counted, row.foreignInRun, row.foreignByOrder], ["end", 0, 1]);
});

it("a cancel of the own task alone stops no message of others", async () => {
	type Row = { how: string; theirs: { status: string } };
	for (const { how, theirs } of await rowsOf<Row>(carrera, 4)) {
		if (how === "own-task") assert.notEqual(theirs.status, "unanswered");
		if (how === "own-task-continue") assert.equal(theirs.status, "done");
	}
});

type Found = Record<string, { status: string; placed: number; queued: number }>;
const wentOn = (found: Found) => Object.values(found).some(({ status }) => status === "done");

it("nothing gets into an archived session, and what was in it goes on after a restore unless it was sealed", async () => {
	type Row = {
		what: string;
		way: string;
		woke: boolean;
		wentOnMs: number;
		workerLeftMs: number;
		sends: { after: { kind: string } };
		found: { found: Found };
	};
	for (const { what, way, woke, wentOnMs, workerLeftMs, sends, found } of await rowsOf<Row>(archivar, 1)) {
		assert.equal(woke, false);
		assert.equal(sends.after.kind, "refused");
		assert.equal(wentOn(found.found), way === "archivar", `${what} ${way}`);
		// A program that left its command's group outlives the archive: nothing in the SDK stops it.
		if (what === "suelto") assert.ok(wentOnMs > workerLeftMs);
	}
});

it("the same with the server dead in the middle", async () => {
	type Row = { way: string; woke: boolean; whileArchived: { kind: string }; found: { found: Found } };
	for (const { way, woke, whileArchived, found } of await rowsOf<Row>(archivarAlMorir, 2)) {
		assert.equal(woke, false);
		assert.equal(whileArchived.kind, "refused");
		assert.equal(found.found.tarde!.placed + found.found.tarde!.queued > 0 && way === "sellar", false);
		if (way === "sellar") assert.equal(wentOn(found.found), false);
	}
});

it("a restored session begins its old work once the server starts again, unless it was sealed", async () => {
	type Row = { way: string; restored: number[]; restarted: number[] };
	for (const { way, restored, restarted } of await rowsOf<Row>(restaurar, 1)) {
		assert.deepEqual(restored, [1, 0]);
		assert.deepEqual(restarted, way === "sellar" ? [1, 0] : [2, 1]);
	}
});

it("a send on its way to an archived session gets in when it is restored first, unless it was sealed", async () => {
	type Row = { way: string; restoredAfter: number | null; kind: string; ms: number; late: { status: string } };
	const rows = await rowsOf<Row>(demorado, 3);
	for (const { way, restoredAfter, kind, ms, late } of rows) {
		// Nobody but a worker of the session refuses it: until that one started, there is no answer.
		if (restoredAfter === null) assert.ok(kind === "refused" && ms >= 1_500, `${kind} in ${ms} ms`);
		assert.equal(late.status, kind === "in" ? "done" : "absent");
		if (way === "sellar") assert.equal(kind, "refused");
	}
	assert.ok(rows.some(({ way, kind }) => way === "archivar" && kind === "in"));
});

it("the seal is the session's: it holds for another main conversation, and for the one it had", async () => {
	type Row = { what: string; sealed: { stopped: number }; code: string; copies: { placed: number; queued: number } };
	for (const { what, sealed, code, copies } of await rowsOf<Row>(sellarEnOtra, 2)) {
		assert.equal(code, "forbidden", what);
		assert.deepEqual(copies, { placed: 0, queued: 0 }, what);
		assert.equal(sealed.stopped, what === "trabajando" ? 1 : 0, what);
	}
});

it("an attempt sent again under its key is in once, and says how it ended", async () => {
	type How = { status: string; reason: string; answer: string };
	type Row = { what: string; ended: How; again: How[]; copies: { placed: number; queued: number }; starts: number };
	for (const { what, ended, again, copies, starts } of await rowsOf<Row>(repetir, 2)) {
		assert.ok(copies.placed + copies.queued <= 1, what);
		assert.ok(starts <= 1, what);
		for (const one of again.slice(-3)) assert.deepEqual(one, ended, what);
	}
	type Dead = { role: string; ended: How; last: How; end: How | null; copies: { placed: number; queued: number } };
	for (const { role, ended, last, end, copies } of await rowsOf<Dead>(repetirAlMorir, 2)) {
		assert.ok(copies.placed + copies.queued <= 1, role);
		assert.deepEqual(last, ended, role);
		if (end !== null) assert.deepEqual(last, end, role);
	}
});

it("the key holds for the conversation of the first send, not for the session", async () => {
	for (const { way, same, copies } of await rowsOf<{ way: string; same: boolean; copies: { placed: number } }>(
		repetirEnOtra,
		2,
	))
		assert.deepEqual([same, copies.placed], way === "a la suya" ? [true, 1] : [false, 2]);
});
