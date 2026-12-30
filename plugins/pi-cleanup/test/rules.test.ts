// The rules by themselves, without a machine: each has a case that only it keeps, and a folder with nothing against it.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { finishedOf, isOver, isQuiet, WAIT_MS } from "../finished.ts";
import type { Pull } from "../github.ts";
import { madeOf } from "../made.ts";
import { type Around, byContent, byPath, byRealPath, placesOf } from "../rules.ts";
import type { Told } from "../script.ts";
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
		assert.deepEqual(byRealPath(FOLDER, ID, { real: FOLDER, links: [] }, AROUND), []);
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
		const real = (real: string) => byRealPath(FOLDER, ID, { real, links: [] }, AROUND).map(({ key }) => key);
		assert.ok(real(HOME).includes("moved"));
		assert.ok(real(HOME).includes("home"));
		assert.ok(real(`/mnt/${ID}`).includes("moved"));
		assert.deepEqual(real(""), ["moved"]);
	});
	it("follows the links of the home, of projects and of where others work", () => {
		const around: Around = { ...AROUND, projects: ["/link/p"], others: [{ name: "Otra", folder: "/link/o" }] };
		assert.deepEqual(placesOf(around), [HOME, "/link/p", "/link/o"]);
		const linksTo = (places: string[]) => placesOf(around).map((from, n) => [from, places[n]!] as const);
		const real = (...places: string[]) =>
			byRealPath(FOLDER, ID, { real: FOLDER, links: linksTo(places) }, around).map(({ key }) => key);
		assert.deepEqual(real(HOME, "", ""), []);
		assert.deepEqual(real(`${FOLDER}/me`, "", ""), ["home"]);
		assert.deepEqual(real(HOME, `${FOLDER}/p`, ""), ["project"]);
		assert.deepEqual(real(HOME, "", FOLDER), ["otherSession"]);
		assert.deepEqual(real("", "", ""), ["placesUnknown"]);
	});
});

describe("when it is finished", () => {
	const NOW = 1_800_000_000_000;
	const live = { name: "Una", busy: false, open: false, touchedAt: NOW - 2 * WAIT_MS };
	const pull = { url: "u", merged: true, open: false, endedAt: NOW - WAIT_MS - 1 };
	const seen = (...pulls: Pull[]) => pulls;
	const none = { archivedAt: 0, deleted: false, wantedAt: 0 };
	it("is once archived, and over a day later", () => {
		const at = (archivedAt: number) => finishedOf({ archivedAt, deleted: false, wantedAt: 0 }, undefined, [])!;
		assert.deepEqual(at(NOW), { why: "archived", since: NOW });
		assert.equal(isOver(at(NOW - WAIT_MS), NOW), false);
		assert.equal(isOver(at(NOW - WAIT_MS - 1), NOW), true);
		assert.equal(isOver(at(NOW + WAIT_MS), NOW), false);
	});
	it("isn't once restored, nor before Pi says it was archived", () => {
		assert.equal(finishedOf({ archivedAt: 5, deleted: false, wantedAt: 0 }, live, []), undefined);
		assert.equal(finishedOf(none, undefined, []), undefined);
	});
	it("is once its pull requests ended, over a day later", () => {
		assert.deepEqual(finishedOf(none, live, seen(pull)), { why: "merged", since: pull.endedAt });
		assert.equal(finishedOf(none, live, seen({ ...pull, merged: false }))?.why, "closed");
		assert.equal(finishedOf(none, live, seen(pull, { ...pull, merged: false }))?.why, "closed");
		assert.equal(finishedOf(none, live, seen()), undefined);
		assert.equal(finishedOf(none, live, seen(pull, { ...pull, open: true, merged: false })), undefined);
	});
	it("isn't while it works or waits for someone, and going on starts the wait over", () => {
		assert.equal(finishedOf(none, { ...live, busy: true }, seen(pull)), undefined);
		assert.equal(finishedOf(none, { ...live, open: true }, seen(pull)), undefined);
		assert.equal(finishedOf({ ...none, wantedAt: NOW - 5 }, live, seen(pull))!.since, NOW - 5);
		const again = finishedOf(none, { ...live, touchedAt: NOW - 5 }, seen(pull))!;
		assert.equal(isOver(again, NOW), false);
		assert.equal(isQuiet(live, none, NOW), true);
		assert.equal(isQuiet({ ...live, busy: true }, none, NOW), false);
		assert.equal(isQuiet({ ...live, open: true }, none, NOW), false);
		assert.equal(isQuiet(live, { wantedAt: NOW - 5 }, NOW), false);
		assert.equal(isQuiet({ ...live, touchedAt: NOW - 5 }, none, NOW), false);
	});
});
