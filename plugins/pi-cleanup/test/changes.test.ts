// What may change once a folder was looked at, one case each: what its row says then, and what it is due. The same over a
// real Pi, for what Pi itself tells, is in `server.test.ts`.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type Live, WAIT_MS } from "../finished.ts";
import type { Facts } from "../look.ts";
import { type Again, dueOf, type Known, rowOf, SAID_MS, SEEN_MS, unsure } from "../row.ts";
import type { Reason } from "../rules.ts";
import { LATE_MS, type Read, SOURCES } from "../sources.ts";
import type { Note } from "../store.ts";
import { ID } from "./repos.ts";

const NOW = 1_800_000_000_000;
const MINUTE = 60_000;
const HOME = "/home/ana";
const ROOT = `${HOME}/.local/share/pi/scratch`;
const FOLDER = `${ROOT}/${ID}`;
const OTHER = "01a2c27f-4b23-767c-bff9-0000000000ff";
/** When it was looked at. */
const SEEN = NOW - 10 * MINUTE;
const ENDED = NOW - 3 * WAIT_MS;
const PULL = { url: "u", merged: false, open: false, endedAt: ENDED };

const FACTS: Facts = {
	...{ folder: FOLDER, home: HOME, scratchRoot: ROOT, gone: false, real: FOLDER, links: [], found: [], sizeKb: 7 },
	...{ repos: [], github: { at: SEEN, pulls: [PULL], found: [] } },
};
const note = (change: Partial<Note> = {}, facts: Partial<Facts> = {}): Note => ({
	...{ session: ID as never, machine: "m", folder: FOLDER, name: "Vieja", since: ENDED, made: "scratch" },
	...{ archivedAt: ENDED, deleted: false, lookedAt: SEEN, facts: JSON.stringify({ ...FACTS, ...facts }) },
	...change,
});
const READ: Read = { sessions: NOW, places: NOW, projects: NOW, archive: NOW, machines: NOW, notes: NOW };
const KNOWN: Known = {
	...{ now: NOW, since: SEEN - MINUTE, live: new Map(), works: new Map(), projects: [] },
	...{ stirs: new Map(), machines: new Map([["m", { at: 0, checked: NOW }]]), read: READ },
};
const AGAIN: Again = { againMs: 60 * MINUTE, askMs: 30 * MINUTE, retryMs: 5 * MINUTE, askedAt: 0 };
const live = (touchedAt: number, busy = false, name = "Nueva"): Live => ({ name, busy, touchedAt });
/** What its row says, and what it is due. */
const now = (known: Partial<Known> = {}, one = note()) => {
	const all = { ...KNOWN, ...known };
	const row = rowOf(one, all, "");
	return [row?.state, row?.reasons.map(({ key }) => key).join() ?? "", dueOf(one, all, AGAIN)];
};
/** Another session at `folder`, there since `came`. */
const at = (folder: string, came: number, touchedAt = 0, busy = false): Partial<Known> => ({
	live: new Map([[OTHER, live(touchedAt, busy)]]),
	works: new Map([[OTHER, [{ folder }]]]),
	stirs: new Map([[folder, came]]),
});

it("could go while nothing changed", () => {
	assert.deepEqual(now(), ["go", "", undefined]);
	assert.deepEqual(now(at(`${ROOT}/${OTHER}`, NOW - 1, NOW - 1)), ["go", "", undefined], "it came elsewhere");
	assert.deepEqual(now({ stirs: new Map([[FOLDER, SEEN - 1]]) }), ["go", "", undefined], "it was before");
});

describe("another session, or a subagent of it", () => {
	it("moves in, or inside: it is kept at once, by what Pi knows and no look", () => {
		for (const folder of [FOLDER, `${FOLDER}/app`])
			assert.deepEqual(now(at(folder, NOW - 1)), ["keep", "otherSession", undefined], folder);
		// With what was seen of before it came, or with nothing seen at all.
		assert.deepEqual(now(at(`${FOLDER}/app`, NOW - 1), note({ facts: "", lookedAt: 0 })), [
			"keep",
			"otherSession",
			undefined,
		]);
	});
	it("was there and left: what it did isn't known, so it has to be looked at", () => {
		for (const folder of [FOLDER, `${FOLDER}/app`])
			assert.deepEqual(now({ stirs: new Map([[folder, SEEN + 1]]) }), ["soon", "", "look"], folder);
		assert.deepEqual(now({ stirs: new Map([[FOLDER, SEEN]]) }), ["soon", "", "look"], "at the very moment");
	});
	it("comes to a folder above, or leaves it", () => {
		for (const folder of [ROOT, `${HOME}/.local`, HOME, "/"])
			assert.deepEqual(now(at(folder, SEEN + 1)), ["soon", "", "look"], folder);
	});
	it("goes on in one above: it may write here", () => {
		assert.deepEqual(now(at(ROOT, 0, SEEN + 1)), ["soon", "", "look"]);
		assert.deepEqual(now(at(ROOT, 0, SEEN - 1, true)), ["soon", "", "look"], "it works now");
		assert.deepEqual(now(at(ROOT, 0, SEEN - 1)), ["go", "", undefined]);
	});
	it("goes on in the home, or above: every folder is under it, and it changes nothing", () => {
		for (const folder of [HOME, "/home", "/"])
			assert.deepEqual(now(at(folder, 0, NOW, true)), ["go", "", undefined], folder);
	});
	it("can't be told where it works: nothing is said to be free of it", () => {
		const who = new Map([[OTHER, live(0)]]);
		assert.deepEqual(now({ live: who, works: new Map([[OTHER, null]]) }), ["soon", "", undefined]);
		assert.deepEqual(now({ live: who }), ["soon", "", undefined]);
	});
	it("works by a link that leads there", () => {
		const links = [["/link", `${FOLDER}/app`]] as const;
		assert.deepEqual(now(at("/link", 0), note({}, { links })), ["keep", "otherSession", undefined]);
	});
});

it("a project made there, inside, or by a link: it is kept at once", () => {
	for (const folder of [FOLDER, `${FOLDER}/app`])
		assert.deepEqual(now({ projects: [folder], stirs: new Map([[folder, NOW]]) }), ["keep", "project", undefined]);
	assert.deepEqual(now({ projects: ["/link"] }, note({}, { links: [["/link", FOLDER]] })), [
		"keep",
		"project",
		undefined,
	]);
	assert.deepEqual(now({ projects: null }), ["soon", "", undefined], "one of them can't be read");
});

describe("its own session", () => {
	const mine = (touchedAt: number, busy = false): Partial<Known> => ({
		live: new Map([[ID, live(touchedAt, busy, "Vieja")]]),
		works: new Map([[ID, [{ folder: FOLDER }]]]),
	});
	const open = (change: Partial<Note> = {}, facts: Partial<Facts> = {}) => note({ archivedAt: 0, ...change }, facts);
	it("is restored: it leaves the list", () => {
		const none = { pulls: [], at: SEEN, found: [] };
		assert.deepEqual(now(mine(ENDED), open({ facts: "", lookedAt: 0 })), [undefined, "", "look"]);
		assert.deepEqual(now(mine(ENDED), open({}, { github: none })), [undefined, "", undefined]);
	});
	it("is archived after it was looked at", () => {
		const then = ENDED + WAIT_MS + 1;
		const read = Object.fromEntries(SOURCES.map((source) => [source, then])) as Read;
		const late = { now: then, since: 1, read, machines: new Map([["m", { at: 0, checked: then }]]) };
		assert.deepEqual(now(late, note({ lookedAt: ENDED })), ["soon", "", "look"]);
	});
	it("is written to: it leaves the list, and a day later it has to be looked at again", () => {
		assert.deepEqual(now(mine(ENDED), open()), ["go", "", undefined]);
		assert.deepEqual(now(mine(NOW, true), open()), [undefined, "", undefined]);
		assert.deepEqual(now(mine(NOW - 1), open()), ["wait", "", undefined]);
		const worked = NOW - WAIT_MS - MINUTE;
		const before = open({ lookedAt: worked - 1 });
		assert.deepEqual(now({ ...mine(worked), since: 1 }, before), ["soon", "", "look"]);
	});
	it("is deleted from Pi: it is kept", () => {
		assert.deepEqual(now({}, note({ deleted: true })), ["keep", "deleted", undefined]);
	});
	it("has its pull request opened again: it leaves the list once GitHub says so", () => {
		const github = { at: SEEN, pulls: [{ ...PULL, open: true }], found: [] };
		assert.deepEqual(now(mine(ENDED), open({}, { github })), [undefined, "", undefined]);
	});
});

describe("what GitHub said", () => {
	const said = (ago: number, found: Reason[] = [], pulls: Facts["github"] = FACTS.github) =>
		note({}, { github: { ...pulls!, at: NOW - ago, found } });
	it("is asked again alone, before it is too old: commits may leave it, by a push or a branch deleted", () => {
		assert.deepEqual(now({}, said(29 * MINUTE)), ["go", "", undefined]);
		assert.deepEqual(now({}, said(31 * MINUTE)), ["go", "", "ask"]);
		assert.deepEqual(now({}, said(MINUTE, [{ key: "commits", names: ["x"] }])), ["keep", "commits", undefined]);
	});
	it("says nothing once it is too old, though nobody could ask", () => {
		assert.deepEqual(now({}, said(SAID_MS)), ["go", "", "ask"]);
		assert.deepEqual(now({}, said(SAID_MS + 1)), ["soon", "", "ask"]);
		assert.deepEqual(now({}, note({}, { github: null })), ["soon", "", "ask"]);
	});
	it("is tried again sooner when it didn't answer", () => {
		const none = { at: 0, pulls: null, found: [] };
		assert.deepEqual(now({}, said(6 * MINUTE, [{ key: "github", names: [] }], none)), ["keep", "github", "ask"]);
	});
});

describe("its machine", () => {
	it("goes, comes back or is another: what the one before said is of no use", () => {
		assert.deepEqual(now({ machines: new Map([["m", { at: SEEN + 1, checked: NOW }]]) }), ["soon", "", "look"]);
		assert.deepEqual(now({ machines: new Map([...KNOWN.machines, ["n", { at: SEEN + 1, checked: 0 }]]) }), [
			"go",
			"",
			undefined,
		]);
	});
	it("didn't answer: it is kept, and tried again sooner", () => {
		const found: Reason[] = [{ key: "machine", names: [] }];
		const none = { found, real: null, github: null, home: "", scratchRoot: "" };
		assert.deepEqual(now({}, note({ lookedAt: NOW - 4 * MINUTE }, none)), ["keep", "machine", undefined]);
		assert.deepEqual(now({}, note({}, none)), ["keep", "machine", "look"]);
	});
});

describe("something Pi doesn't know of", () => {
	const seen = (ago: number) => note({ lookedAt: NOW - ago }, { github: { ...FACTS.github!, at: NOW } });
	const since = 1;
	it("written there from outside: it isn't told until it is looked at again, and what was seen gets too old", () => {
		assert.deepEqual(now({ since }, seen(59 * MINUTE)), ["go", "", undefined]);
		assert.deepEqual(now({ since }, seen(61 * MINUTE)), ["go", "", "look"]);
		assert.deepEqual(now({ since }, seen(SEEN_MS)), ["go", "", "look"]);
		assert.deepEqual(now({ since }, seen(SEEN_MS + 1)), ["soon", "", "look"]);
	});
	it("while it wasn't followed: Pi was off, or this plugin", () => {
		assert.deepEqual(now({ since: SEEN + 1 }), ["soon", "", "look"]);
		assert.deepEqual(now({ since: 0 }), ["soon", "", undefined], "it waits to know all first");
	});
	it("its clock went back", () => {
		assert.deepEqual(now({}, note({ lookedAt: NOW + 1 })), ["soon", "", "look"]);
		assert.deepEqual(now({}, note({}, { github: { ...FACTS.github!, at: NOW + 1 } })), ["soon", "", undefined]);
	});
	it("seen of another folder", () => {
		assert.deepEqual(now({}, note({}, { folder: `${ROOT}/${OTHER}` })), ["soon", "", "look"]);
	});
});

describe("what Pi tells", () => {
	for (const source of SOURCES)
		it(`${source}: once it can't be read, or is too old, no folder is said to go`, () => {
			const at = (when: number): Partial<Known> => ({ read: { ...READ, [source]: when } });
			assert.deepEqual(now(at(NOW - LATE_MS[source])), ["go", "", undefined]);
			assert.deepEqual(now(at(NOW - LATE_MS[source] - 1)), ["soon", "", undefined], "too old");
			assert.deepEqual(now(at(0)), ["soon", "", undefined], "it failed");
			assert.deepEqual(now(at(NOW + 1)), ["soon", "", undefined], "from a time to come");
		});
	it("of its machine alone: that it is the one that was asked", () => {
		const m = (checked: number): Partial<Known> => ({ machines: new Map([["m", { at: 0, checked }]]) });
		assert.deepEqual(now(m(NOW - LATE_MS.machines)), ["go", "", undefined]);
		assert.deepEqual(now(m(NOW - LATE_MS.machines - 1))[0], "soon");
		assert.deepEqual(now(m(0))[0], "soon");
		assert.deepEqual(now({ machines: new Map() })[0], "soon");
	});
	it("nothing can be worked out: what was said before is taken back", () => {
		const go = rowOf(note(), KNOWN, "")!;
		assert.deepEqual([go.state, unsure(go).state, unsure(go).lookedAt], ["go", "soon", 0]);
		const kept = rowOf(note({ deleted: true }), KNOWN, "")!;
		assert.equal(unsure(kept), kept);
	});
});

it("isn't in the list once the folder is gone", () => {
	assert.deepEqual(now({}, note({}, { gone: true, real: null, github: null })), [undefined, "", undefined]);
});
it("tells when it was looked at only while that holds", () => {
	assert.equal(rowOf(note(), KNOWN, "")!.lookedAt, SEEN);
	const row = rowOf(note(), { ...KNOWN, stirs: new Map([[FOLDER, NOW]]) }, "")!;
	assert.deepEqual([row.lookedAt, row.sizeKb, row.pulls], [0, -1, []]);
});
it("is looked at again when a person asks", () => {
	assert.equal(dueOf(note(), KNOWN, { ...AGAIN, askedAt: SEEN + 1 }), "look");
	assert.equal(dueOf(note(), KNOWN, { ...AGAIN, askedAt: SEEN }), undefined);
});
