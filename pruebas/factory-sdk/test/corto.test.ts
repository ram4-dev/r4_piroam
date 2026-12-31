// Every experiment, a few times each: that what the report says still holds on the SDK this runs with.

import assert from "node:assert/strict";
import { it } from "node:test";
import {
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
	for (const { restarted, known, boot } of rows) {
		if (known.sentBoot === "") continue;
		assert.equal(known.sentBoot, boot);
		assert.equal(known.nowBoot !== known.sentBoot, restarted);
	}
	const failed = rows.filter(({ known }) => known.status === "unanswered");
	for (const name of ["arranque + sin tokens + nadie arriba", "arranque + sin tokens + sin nota del worker"] as const)
		for (const row of failed) assert.equal(RULES[name](facts(row)), byTheFall(row), `${name} ${JSON.stringify(row)}`);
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

it("a cancel of the own task alone stops no message of others", async () => {
	type Row = { how: string; theirs: { status: string } };
	for (const { how, theirs } of await rowsOf<Row>(carrera, 4)) {
		if (how === "own-task") assert.notEqual(theirs.status, "unanswered");
		if (how === "own-task-continue") assert.equal(theirs.status, "done");
	}
});

type Found = Record<string, { status: string; placed: number; queued: number }>;
const wentOn = (found: Found) => Object.values(found).some(({ status }) => status === "done");
const refused = { kind: "refused" };

it("nothing gets into an archived session, and what was in it goes on after a restore unless it was sealed", async () => {
	type Row = {
		what: string;
		way: string;
		woke: boolean;
		wentOnMs: number;
		runnerSaysMs: number;
		sends: { after: { kind: string } };
		found: { found: Found };
	};
	for (const { what, way, woke, wentOnMs, runnerSaysMs, sends, found } of await rowsOf<Row>(archivar, 1)) {
		assert.equal(woke, false);
		assert.equal(sends.after.kind, refused.kind);
		assert.equal(wentOn(found.found), way === "archivar", `${what} ${way}`);
		// A program that left its command's group outlives the archive: nothing in the SDK stops it.
		if (what === "suelto") assert.ok(wentOnMs > runnerSaysMs);
	}
});

it("the same with the server dead in the middle", async () => {
	type Row = { way: string; woke: boolean; whileArchived: { kind: string }; found: { found: Found } };
	for (const { way, woke, whileArchived, found } of await rowsOf<Row>(archivarAlMorir, 2)) {
		assert.equal(woke, false);
		assert.equal(whileArchived.kind, refused.kind);
		if (way === "sellar") assert.equal(wentOn(found.found), false);
	}
});

it("a restored session begins its old work once the server starts again, unless it was sealed", async () => {
	for (const { way, restored, restarted } of await rowsOf<{ way: string; restored: number[]; restarted: number[] }>(
		restaurar,
		1,
	)) {
		assert.deepEqual(restored, [1, 0]);
		assert.deepEqual(restarted, way === "sellar" ? [1, 0] : [2, 1]);
	}
});

it("a send on its way to a sealed session doesn't get in with the restore", async () => {
	for (const { way, late } of await rowsOf<{ way: string; late: { status: string } }>(demorado, 3))
		if (way === "sellar") assert.equal(late.status, "absent");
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
