// The rules by themselves, without a machine: each has a case that only it keeps, and a folder with nothing against it.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { finishedOf, isOver, isQuiet, type Live, WAIT_MS } from "../finished.ts";
import type { Look } from "../look.ts";
import { madeOf } from "../made.ts";
import { isDue, othersOf, rowOf } from "../row.ts";
import { type Around, byContent, byPath, byRealPath, placesOf } from "../rules.ts";
import type { Told } from "../script.ts";
import type { Note } from "../store.ts";
import { ID } from "./repos.ts";

const HOME = "/home/ana";
const SCRATCH = `${HOME}/.local/share/pi/scratch`;
const FOLDER = `${SCRATCH}/${ID}`;
const OTHER = "01a2c27f-4b23-767c-bff9-000000000002";
const AROUND: Around = { home: HOME, scratchRoot: SCRATCH, projects: [`${HOME}/code/app`], others: [] };
const keys = (folder: string, around: Partial<Around> = {}, session = ID) =>
	byPath(folder, session, { ...AROUND, ...around }).map(({ key }) => key);
const TOLD: Told = {
	...{ gone: false, real: FOLDER, places: [HOME, `${HOME}/code/app`], inside: true, programs: [], unseen: [] },
	...{ mounted: false, failed: [], sizeKb: 4, repos: [], loose: [] },
};

describe("which folder", () => {
	it("has nothing against the scratch folder of its session", () => {
		assert.deepEqual(keys(FOLDER), []);
		assert.deepEqual(byRealPath(FOLDER, ID, TOLD, AROUND), []);
		assert.deepEqual(byContent(FOLDER, TOLD), []);
	});
	it("keeps one with no path, or that isn't a full one", () => {
		for (const path of [
			"",
			" ",
			".",
			"scratch",
			`scratch/${ID}`,
			`~/${ID}`,
			`${SCRATCH}/../${ID}`,
			`${FOLDER}/`,
			`/${ID}//${ID}`,
		])
			assert.deepEqual(keys(path), ["noPath"], path);
	});
	it("keeps the root", () => assert.ok(keys("/").includes("root")));
	it("keeps the home, and what holds it", () => {
		for (const path of [HOME, "/home", "/"]) assert.ok(keys(path).includes("home"), path);
		// One named as the session: nothing else would keep it.
		assert.deepEqual(keys(FOLDER, { home: `${FOLDER}/me` }), ["home"]);
	});
	it("keeps a project's folder, and what holds one", () => {
		assert.deepEqual(keys(FOLDER, { projects: [FOLDER] }), ["project"]);
		assert.deepEqual(keys(FOLDER, { projects: [`${FOLDER}/app`] }), ["project"]);
		assert.deepEqual(keys(FOLDER, { projects: [SCRATCH, `${FOLDER}2`] }), []);
	});
	it("keeps one where another session works, or inside it", () => {
		const others = (folder: string) => ({ others: [{ name: "Otra", folder }] });
		assert.deepEqual(byPath(FOLDER, ID, { ...AROUND, ...others(FOLDER) }), [
			{ key: "otherSession", names: ["Otra"] },
		]);
		assert.deepEqual(keys(FOLDER, others(`${FOLDER}/app`)), ["otherSession"]);
		assert.deepEqual(keys(FOLDER, others(`${SCRATCH}/${OTHER}`)), []);
	});
	it("keeps all while it isn't known where projects are or others work", () => {
		assert.deepEqual(keys(FOLDER, { projects: null }), ["placesUnknown"]);
		assert.deepEqual(keys(FOLDER, { others: null }), ["placesUnknown"]);
	});
	it("keeps what Pi didn't make for that session", () => {
		assert.deepEqual(keys(FOLDER, {}, OTHER), ["notMade"]);
		assert.deepEqual(keys(FOLDER, {}, ""), ["notMade"]);
		assert.deepEqual(keys(`${HOME}/code/${ID}`), ["notMade"]);
		assert.deepEqual(keys(`${SCRATCH}/x/${ID}`), ["notMade"]);
		assert.equal(madeOf(FOLDER, ID), "scratch");
		assert.equal(madeOf(HOME, ID), "other");
	});
	it("keeps one whose real path is another, or isn't known", () => {
		const real = (real: string) => byRealPath(FOLDER, ID, { ...TOLD, real }, AROUND).map(({ key }) => key);
		assert.ok(real(HOME).includes("moved"));
		assert.ok(real(HOME).includes("home"));
		assert.ok(real(`/mnt/${ID}`).includes("moved"));
		assert.deepEqual(real(""), ["moved"]);
	});
	it("follows the links of the home, of projects and of where others work", () => {
		const around: Around = { ...AROUND, projects: ["/link/p"], others: [{ name: "Otra", folder: "/link/o" }] };
		assert.deepEqual(placesOf(around), [HOME, "/link/p", "/link/o"]);
		const real = (...places: string[]) => byRealPath(FOLDER, ID, { ...TOLD, places }, around).map(({ key }) => key);
		assert.deepEqual(real(HOME, "", ""), []);
		assert.deepEqual(real(`${FOLDER}/me`, "", ""), ["home"]);
		assert.deepEqual(real(HOME, `${FOLDER}/p`, ""), ["project"]);
		assert.deepEqual(real(HOME, "", FOLDER), ["otherSession"]);
		assert.deepEqual(real("", "", ""), ["placesUnknown"]);
	});
});

describe("what is said of a folder", () => {
	const NOW = 1_800_000_000_000;
	const ended = NOW - 3 * WAIT_MS;
	const pulls = [{ url: "u", merged: true, open: false, endedAt: ended }];
	const seen: Look = { folder: FOLDER, gone: false, reasons: [], sizeKb: 7, pulls };
	const note = (change: Partial<Note> = {}, look: Partial<Look> = {}): Note => ({
		...{ session: ID as never, machine: "m", folder: FOLDER, name: "Una", since: ended, made: "scratch" },
		...{ archivedAt: ended, deleted: false, lookedAt: NOW - 1_000, look: JSON.stringify({ ...seen, ...look }) },
		...change,
	});
	const live = (touchedAt: number, busy = false): Live => ({ name: "Una", busy, touchedAt });
	const state = (one: Note, who?: Live) => rowOf(one, who, NOW, "")?.state;
	const again = { againMs: 1_000_000, retryMs: 10_000, roundMs: 100, askedAt: 0 };

	it("is that it could go only by a look that holds", () => {
		assert.equal(state(note()), "go");
		assert.equal(state(note({}, { reasons: [{ key: "stash", names: [] }] })), "keep");
		assert.equal(state(note({ look: "", lookedAt: 0 })), "soon");
	});
	it("isn't by one from before its session went on, though it has been quiet for a day since", () => {
		const open = { archivedAt: 0 };
		const worked = NOW - WAIT_MS - 60_000;
		assert.equal(state(note(open), live(worked)), "go");
		const before = note({ ...open, lookedAt: worked - 1 });
		const row = rowOf(before, live(worked), NOW, "")!;
		assert.deepEqual([row.state, row.sizeKb, row.lookedAt], ["soon", -1, 0]);
		assert.equal(isDue(before, live(worked), NOW, again), true);
		// The very moment is no proof of which came first.
		assert.equal(state(note({ ...open, lookedAt: worked }), live(worked)), "soon");
	});
	it("isn't by one from before it was archived, from a time to come, or of another folder", () => {
		assert.equal(state(note({ lookedAt: ended })), "soon");
		assert.equal(state(note({ lookedAt: NOW + 1 })), "soon");
		assert.equal(state(note({}, { folder: `${SCRATCH}/${OTHER}` })), "soon");
	});
	it("is nothing while it works, or once it is gone", () => {
		assert.equal(state(note({ archivedAt: 0 }), live(ended, true)), undefined);
		assert.equal(state(note({}, { gone: true })), undefined);
	});
	it("is asked for again at its time, sooner where something didn't answer, and when a person says so", () => {
		const due = (ago: number, key?: "github" | "placesUnknown" | "failed", askedAt = 0) => {
			const reasons = key === undefined ? [] : [{ key, names: [] }];
			return isDue(note({ lookedAt: NOW - ago }, { reasons }), undefined, NOW, { ...again, askedAt });
		};
		assert.deepEqual([due(999_999), due(1_000_001)], [false, true]);
		assert.deepEqual([due(9_999, "github"), due(10_001, "github"), due(10_001, "failed")], [false, true, true]);
		assert.deepEqual([due(99, "placesUnknown"), due(101, "placesUnknown")], [false, true]);
		assert.deepEqual([due(500, undefined, NOW - 400), due(500, undefined, NOW - 600)], [true, false]);
	});
	it("isn't known of any while it isn't known where one session works", () => {
		const who = new Map([ID, OTHER, "x"].map((id) => [id, { name: `n ${id}` }]));
		const at = (folder: string) => ({ places: [{ folder }] });
		const works = new Map<string, { places: { folder: string }[] | null }>([
			[OTHER, at("/o")],
			["x", at("/x")],
		]);
		assert.deepEqual(othersOf(ID, who, works), [
			{ name: `n ${OTHER}`, folder: "/o" },
			{ name: "n x", folder: "/x" },
		]);
		assert.equal(othersOf(ID, who, new Map([...works, ["x", { places: null }]])), null);
		assert.equal(othersOf(ID, who, new Map([[OTHER, at("/o")]])), null);
	});
});

describe("when it is finished", () => {
	const NOW = 1_800_000_000_000;
	const live = { name: "Una", busy: false, touchedAt: NOW - 2 * WAIT_MS };
	const pull = { url: "u", merged: true, open: false, endedAt: NOW - WAIT_MS - 1 };
	const seen = (...pulls: NonNullable<Look["pulls"]>): Look => ({
		folder: FOLDER,
		gone: false,
		reasons: [],
		sizeKb: 1,
		pulls,
	});
	const none = { archivedAt: 0, deleted: false };
	it("is once archived, and over a day later", () => {
		const at = (archivedAt: number) => finishedOf({ archivedAt, deleted: false }, undefined, undefined)!;
		assert.deepEqual(at(NOW), { why: "archived", since: NOW });
		assert.equal(isOver(at(NOW - WAIT_MS), NOW), false);
		assert.equal(isOver(at(NOW - WAIT_MS - 1), NOW), true);
		assert.equal(isOver(at(NOW + WAIT_MS), NOW), false);
	});
	it("isn't once restored, nor before Pi says it was archived", () => {
		assert.equal(finishedOf({ archivedAt: 5, deleted: false }, live, undefined), undefined);
		assert.equal(finishedOf(none, undefined, undefined), undefined);
	});
	it("is once its pull requests ended, over a day later", () => {
		assert.deepEqual(finishedOf(none, live, seen(pull)), { why: "merged", since: pull.endedAt });
		assert.equal(finishedOf(none, live, seen({ ...pull, merged: false }))?.why, "closed");
		assert.equal(finishedOf(none, live, seen()), undefined);
		assert.equal(finishedOf(none, live, seen(pull, { ...pull, open: true, merged: false })), undefined);
	});
	it("isn't while it works or waits for someone, and going on starts the wait over", () => {
		assert.equal(finishedOf(none, { ...live, busy: true }, seen(pull)), undefined);
		const again = finishedOf(none, { ...live, touchedAt: NOW - 5 }, seen(pull))!;
		assert.equal(isOver(again, NOW), false);
		assert.equal(isQuiet(live, NOW), true);
		assert.equal(isQuiet({ ...live, busy: true }, NOW), false);
		assert.equal(isQuiet({ ...live, touchedAt: NOW - 5 }, NOW), false);
	});
});
