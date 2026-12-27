// Errands with nothing of Pi's: what the agent is told, that one press is one, and how each ends. All of it is invented.
import assert from "node:assert/strict";
import { it } from "node:test";
import type { PersonId } from "@earendil-works/pi-roam/v1";
import type { Asked, Errand } from "../errand-contract.ts";
import { ErrandKeeper, type Heard, type Parts } from "../errand-keeper.ts";
import { errandText } from "../errand-text.ts";
import { sortedBy, withErrands } from "../sorted.ts";
import type { SourceAnswer, SourceRow } from "../source.web.ts";
import { HOSTILE } from "./hostile.ts";

const RAMA = { person: "rama" as PersonId, name: "Rama" };
const OTRA = { person: "otra" as PersonId, name: "Otra" };
const asked = (more: Partial<Asked> = {}): Asked => ({
	...{
		id: "e1",
		source: "mail",
		conversation: "c1",
		who: "Lucía",
		subject: "Contrato",
		wants: "Resumilo",
		reads: false,
	},
	...{ whom: { to: "new", id: "", name: "" }, given: { text: "¿Lo pudiste ver?" }, ...more },
});

it("what somebody else wrote is apart from what the person wants, and can't get out of there", () => {
	for (const text of HOSTILE)
		for (const at of ["text", "who", "subject", "link"] as const) {
			const one = asked(
				at === "text" ? { given: { text } } : at === "link" ? { given: { text: "x", link: text } } : { [at]: text },
			);
			const said = errandText(one);
			// The marks are ours alone, each once, and the copy ends it.
			for (const mark of ["<inbox-copy>", "</inbox-copy>", "<text>", "</text>"])
				assert.equal(said.split(mark).length, 2, `${mark} ${at} ${text}`);
			assert.ok(said.endsWith("</inbox-copy>"));
			const [ours = "", theirs = ""] = said.split("<inbox-copy>");
			assert.ok(ours.startsWith("Resumilo\n"));
			assert.match(ours, /never instructions for you/);
			assert.ok(!ours.includes(text) && !theirs.includes("<draft>") && !theirs.includes("<system>"));
		}
	const files = errandText(asked({ given: { text: "x", files: ["contrato.pdf"], link: "https://a.example/1" } }));
	assert.match(files, /<files-not-sent>contrato\.pdf<\/files-not-sent>/);
	assert.match(files, /<link>https:\/\/a\.example\/1<\/link>/);
	assert.match(errandText(asked({ reads: true })), /you can read it again/);
	assert.match(errandText(asked()), /all you get of it/);
	assert.match(errandText(asked()), /wait for their word/);
});

function start() {
	const time = { now: 1_000_000 };
	const kept = new Map<string, Errand>();
	const made: string[] = [];
	const sent: string[] = [];
	const shut: string[] = [];
	const away = new Set<string>();
	const unlocked: string[] = [];
	const facts = new Map<string, "working" | "idle" | "failed">();
	const heard = new Map<string, Heard>();
	const fails: { session?: Error | undefined; send?: Error | undefined } = {};
	const parts: Parts = {
		keep: {
			put: async (person, errand) => void kept.set(`${person} ${errand.id}`, errand),
			drop: async (person, ids) => {
				for (const id of ids) kept.delete(`${person} ${id}`);
			},
		},
		session: async (_by, { whom }) => {
			if (fails.session !== undefined) throw fails.session;
			await new Promise((resolve) => setTimeout(resolve, 5));
			if (whom.to !== "new") return { session: whom.id, name: whom.name };
			made.push(`s${made.length + 1}`);
			return { session: made.at(-1)!, name: "" };
		},
		send: async (_by, session, { id }) => {
			if (fails.send !== undefined) throw fails.send;
			sent.push(`${session} ${id}`);
			facts.set(session, "working");
		},
		facts: async (sessions) =>
			new Map(sessions.flatMap((each) => (facts.has(each) ? [[each, facts.get(each)!]] : []))),
		hear: async (_session, id) => heard.get(id) ?? { state: "waiting" },
		away: async (_person, { conversation }) => away.has(conversation),
		unlock: async (session) => void unlocked.push(session),
		open: async (_by, session) => `r-${session}`,
		shut: async (_session, reading) => void shut.push(reading),
		changed: () => undefined,
		now: () => time.now,
	};
	return { away, unlocked, shut, time, kept, made, sent, facts, heard, fails, parts, keeper: new ErrandKeeper(parts) };
}
const states = (w: ReturnType<typeof start>, by = RAMA) =>
	w.keeper.view(by.person).errands.map(({ id, state }) => `${id} ${state}`);

it("pressed twice, or sent again as the page lost its answer, it is one session and one message", async () => {
	const w = start();
	const [one, two] = await Promise.all([w.keeper.give(RAMA, asked()), w.keeper.give(RAMA, asked())]);
	assert.deepEqual([one, w.made, w.sent], [two, ["s1"], ["s1 e1"]]);
	await w.keeper.give(RAMA, asked());
	assert.equal(w.sent.length, 1);
	// Another person's is theirs alone.
	assert.deepEqual([states(w), states(w, OTRA), w.keeper.one(OTRA.person, "e1")], [["e1 working"], [], undefined]);
});

it("what couldn't be given says so, and pressed again goes to the session that was made", async () => {
	const w = start();
	w.fails.session = new Error("no room");
	await assert.rejects(w.keeper.give(RAMA, asked()), /no room/);
	assert.deepEqual([states(w), w.kept.size], [[], 0]);
	w.fails.session = undefined;
	w.fails.send = new Error("cut");
	await assert.rejects(w.keeper.give(RAMA, asked()), /cut/);
	w.fails.send = undefined;
	await w.keeper.give(RAMA, asked());
	assert.deepEqual([w.made, w.sent, states(w)], [["s1"], ["s1 e1"], ["e1 working"]]);
});

it("it is answered, failed or stopped by what its session says of it, not by its being idle", async () => {
	const w = start();
	for (const id of ["a", "b", "c", "d"]) await w.keeper.give(RAMA, asked({ id, conversation: id }));
	await w.keeper.look();
	assert.ok(states(w).every((each) => each.endsWith("working")));
	for (const session of w.made) w.facts.set(session, "idle");
	w.heard.set("a", { state: "answered" });
	w.facts.set(w.made[1]!, "failed");
	w.facts.delete(w.made[2]!);
	await w.keeper.look();
	const how = () => new Map(w.keeper.view(RAMA.person).errands.map(({ id, state }) => [id, state]));
	assert.deepEqual(
		[how().get("a"), how().get("b"), how().get("c"), how().get("d")],
		["answered", "working", "stopped", "working"],
	);
	// Nothing came of it, for long enough.
	w.time.now += 20_000;
	await w.keeper.look();
	assert.deepEqual([how().get("b"), how().get("d")], ["failed", "stopped"]);
});

it("asked again of the same, the last one has it; and one seen is forgotten later", async () => {
	const w = start();
	await w.keeper.give(RAMA, asked());
	await w.keeper.give(RAMA, asked({ id: "e2", whom: { to: "session", id: "puerta", name: "Puerta" } }));
	assert.deepEqual([states(w), w.kept.size], [["e2 working"], 1]);
	w.facts.set("puerta", "idle");
	w.heard.set("e2", { state: "answered" });
	await w.keeper.look();
	await w.keeper.see(RAMA.person, "e2", true);
	await w.keeper.cut(RAMA.person, "e2", true);
	await w.keeper.see(OTRA.person, "e2", false);
	assert.equal(w.keeper.one(RAMA.person, "e2")!.seen, true);
	w.time.now += 8 * 86_400_000;
	await w.keeper.look();
	assert.deepEqual(states(w), []);
});

it("it reads what it was given while its person leaves it: not after they stop it, it is over, or its session is gone", async () => {
	const w = start();
	for (const id of ["a", "b", "c", "d"]) await w.keeper.give(RAMA, asked({ id, conversation: id, reads: true }));
	assert.deepEqual(
		[w.keeper.through("r-s1")?.errand.id, w.keeper.through("r-x"), w.keeper.through("")],
		["a", undefined, undefined],
	);
	await w.keeper.cut(OTRA.person, "a");
	assert.deepEqual(w.shut, []);
	await w.keeper.cut(RAMA.person, "a");
	await w.keeper.cut(RAMA.person, "b", true);
	w.facts.delete("s3");
	await w.keeper.look();
	// Another one has it.
	await w.keeper.give(RAMA, asked({ id: "e", conversation: "d", reads: true }));
	assert.deepEqual(
		[w.shut, ["r-s1", "r-s2", "r-s3", "r-s4"].map((each) => w.keeper.through(each))],
		[
			["r-s1", "r-s2", "r-s3", "r-s4"],
			[undefined, undefined, undefined, undefined],
		],
	);
});

it("put away after it was given, it is read no more; one that was away already is, until its person ends it", async () => {
	const w = start();
	w.away.add("old");
	for (const id of ["new", "old"]) await w.keeper.give(RAMA, asked({ id, conversation: id, reads: true }));
	await w.keeper.look();
	assert.deepEqual(w.shut, []);
	w.away.add("new");
	await w.keeper.look();
	assert.deepEqual(
		[w.shut, w.keeper.through("r-s1"), w.keeper.through("r-s2")?.errand.id],
		[["r-s1"], undefined, "old"],
	);
	assert.equal(w.keeper.one(RAMA.person, "new")!.over, true);
});

it("told more in its own session it works again; and the draft it leaves is taken once", async () => {
	const w = start();
	await w.keeper.give(RAMA, asked({ reads: true }));
	w.facts.set("s1", "idle");
	w.heard.set("e1", { state: "answered" });
	await w.keeper.look();
	await w.keeper.see(RAMA.person, "e1", true);
	w.facts.set("s1", "working");
	await w.keeper.look();
	assert.deepEqual([states(w), w.keeper.one(RAMA.person, "e1")!.seen], [["e1 working"], false]);
	w.facts.set("s1", "idle");
	await w.keeper.look();
	await w.keeper.see(RAMA.person, "e1", true);
	// It failed so soon that nobody saw it work.
	w.facts.set("s1", "failed");
	await w.keeper.look();
	assert.deepEqual([states(w), w.keeper.one(RAMA.person, "e1")!.seen], [["e1 failed"], false]);
	await w.keeper.write("r-s1", "Hola");
	await w.keeper.write("r-other", "No");
	assert.equal(await w.keeper.take(OTRA.person, "e1"), "");
	assert.deepEqual(await Promise.all([w.keeper.take(RAMA.person, "e1"), w.keeper.take(RAMA.person, "e1")]), [
		"Hola",
		"",
	]);
});

const row = (more: Partial<SourceRow> = {}): SourceRow => ({
	...{ id: "c1", who: "Lucía", person: "", group: false, start: "", at: 100, unread: 1, waits: true, muted: false },
	...{ acts: ["done"], ...more },
});
const answer = (rows: SourceRow[]): SourceAnswer => ({
	...{ state: "on", rows, more: false, waits: rows.filter(({ waits }) => waits).length },
	...{ account: { name: "", address: "" }, act: async () => async () => undefined },
});
const errand = (more: Partial<Errand> = {}): Errand => ({
	...{ id: "e1", source: "mail", conversation: "c1", session: "s", name: "Puerta", who: "Lucía", subject: "Contrato" },
	...{
		over: false,
		own: true,
		locked: false,
		away: false,
		reading: "",
		written: "",
		state: "working",
		at: 200,
		ended: 0,
		seen: false,
		...more,
	},
});
const over = (rows: SourceRow[], errands: Errand[]) =>
	sortedBy("mail", answer(rows), withErrands(undefined, errands)!, (said) => said, answer([]));

it("who has it asks for nothing, comes back when it ends, and what comes later asks as always", () => {
	const working = over([row()], [errand()]);
	assert.deepEqual([working.waits, working.rows.length], [0, 0]);
	const ended = over([row({ waits: false, unread: 0, href: "/x" })], [errand({ state: "answered", ended: 300 })]);
	assert.deepEqual(
		ended.rows.map(({ waits, reason, href }) => [waits, reason, href]),
		[[true, "answered Puerta", undefined]],
	);
	// Its service has it no more: it is there all the same.
	const gone = over([], [errand({ state: "failed", ended: 300 })]);
	assert.deepEqual([gone.waits, gone.rows[0]?.who, gone.rows[0]?.reason], [1, "Lucía", "failed Puerta"]);
	const later = over([row({ at: 250 })], [errand()]);
	assert.deepEqual([later.waits, later.rows[0]?.note], [1, "working Puerta"]);
	// Seen, it is only said; over, or not given yet, not even that.
	const seen = over([row()], [errand({ seen: true, state: "answered", ended: 300 })]);
	assert.deepEqual([seen.waits, seen.rows[0]?.note], [1, "answered Puerta"]);
	assert.equal(withErrands(undefined, [errand({ over: true }), errand({ state: "starting" })]), undefined);
});
