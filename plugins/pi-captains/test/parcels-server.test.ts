// What a session is to work on goes to it by itself: one that takes no message yet holds up nobody, and its collie hears
// of what is late and of what never arrived. On a real server with real processes, held as Pi's backup holds them.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { cp, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	BACKGROUND_CONTEXT as context,
	type SessionId,
	type Static,
	Workspace,
	withCancel,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, ROOT_MAIN } from "@earendil-works/pi-roam/v1/sessions";

import { ids, testModelProvider } from "@earendil-works/pi-roam/v1/testing";
import { LogbookKind } from "../contract.ts";

// Before anything of the plugin is read: its minutes are short here, so late is after 3 s.
process.env.RAM4_COLLIES_MINUTE_MS = "300";
const world = await import("./world.ts");
const { as, asServer, close, crew, machine, machines, open, restart } = world;

let beside: string;
let file: string;
type Placer = { says: unknown; asked: unknown[]; before?: () => Promise<void>; after?: () => Promise<void> };
const placer: Placer = { says: "off", asked: [] };
(globalThis as { captainsTestPlacer?: unknown }).captainsTestPlacer = placer;

beforeEach(async () => {
	beside = await realpath(await mkdtemp(join(tmpdir(), "captains-held-")));
	file = join(beside, "held-now");
	process.env.CAPTAINS_TEST_HELD = file;
	for (const name of ["held", "placer"])
		await cp(fileURLToPath(new URL(`./${name}/`, import.meta.url)), join(beside, name), { recursive: true });
	Object.assign(placer, { says: "off", before: undefined, after: undefined });
	await open([join(beside, "held"), join(beside, "placer")]);
});
afterEach(async () => {
	await close();
	await rm(beside, { recursive: true, force: true });
	delete process.env.CAPTAINS_TEST_HELD;
});

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const when = async (ready: () => Promise<boolean> | boolean, what: string) => {
	for (let tries = 0; !(await ready()); tries++) {
		assert.ok(tries < 300, what);
		await pause(100);
	}
};
/** From now on what starts is held; not the collie, at work since before. */
const hold = async (how = "") => {
	await said(world.one.captain);
	// Its process may sleep and start again meanwhile.
	await writeFile(file, `${world.one.captain} ${how}`);
};
const free = () => rm(file);
/** All that is in the conversation of `session`, oldest first. */
const said = async (session: SessionId): Promise<string[]> => {
	const { items } = await world.t.host.root(
		async (ctx) => {
			const held = await ctx.get(AgentConversation, { session, conversation: ROOT_MAIN });
			return withTicks(held, "read")!.entries({ limit: 100, order: "ascending" }, ctx);
		},
		context,
		{ principal: world.owner },
	);
	return items.map((item) => JSON.stringify(item));
};
const has = async (session: SessionId, text: string) => (await said(session)).filter((each) => each.includes(text));
/** What `session` said or did. */
const answers = async (session: SessionId) =>
	(await has(session, '"kind":"pi.assistant"')).filter((each) => !each.includes('"aborted"'));
const start = async (name: string, more: { reviews?: SessionId; model?: Static<typeof ModelChoice> } = {}) => {
	const began = Date.now();
	const asked = { name, brief: `Brief of ${name}.`, call: `call-${name}`, ...more };
	const { session } = await as(world.one, (book, ctx) => book.start(asked, ctx));
	return { session, ms: Date.now() - began };
};
const archive = (session: SessionId) =>
	asServer(async (ctx) =>
		withTicks(await ctx.get(Workspace, { workspace: world.one.home }), "move")!.archiveWorkspace(
			{ workspace: session, archived: true },
			ctx,
		),
	);

it("answers as soon as the session exists, and says what is late and that it arrived", async () => {
	await hold();
	const { session, ms } = await start("Slow");
	assert.ok(ms < 5_000, `it answered in ${ms} ms`);
	const [row] = await crew(world.one);
	assert.equal(row?.state, "working", "its work is on its way: it isn't free");
	assert.deepEqual(await as(world.one, async (book, ctx) => ({ ...(await book.readCrew({ session }, ctx)) })), {
		state: "working",
		answers: [],
	});
	await when(
		async () => (await has(world.one.captain, "Pi hasn't said yet that it has your message")).length > 0,
		"told it is late",
	);
	await as(world.one, (book, ctx) => book.tell({ session, message: "And this too.", call: "more" }, ctx));
	await free();
	await when(
		async () => (await has(world.one.captain, "has now the message that was late")).length > 0,
		"told it came",
	);
	await when(async () => (await has(session, "And this too.")).length > 0, "the second one too");
	const all = (await said(session)).join("\n");
	assert.equal(all.split("Brief of Slow.").length, 2, "once, however often it was sent");
	assert.ok(all.indexOf("Brief of Slow.") < all.indexOf("And this too."), "in order");
	assert.equal((await has(world.one.captain, "Pi hasn't said yet that it has your message")).length, 1);
});

it("goes on after a restart, and gives it once", async () => {
	await hold();
	const { session } = await start("Cut");
	await free();
	await restart();
	await when(async () => (await has(session, "Brief of Cut.")).length > 0, "it has it");
	await pause(500);
	assert.equal((await has(session, "Brief of Cut.")).length, 1);
});

it("tells of one that never arrives, and keeps quiet of one its collie let go", async () => {
	await hold();
	const [gone, dropped] = [await start("Gone"), await start("Dropped")];
	await as(world.one, (book, ctx) => book.letGo({ session: dropped.session }, ctx));
	await archive(gone.session);
	await when(
		async () => (await has(world.one.captain, "was archived before Pi said that it had your message")).length > 0,
		"told it is lost",
	);
	const [text, ...more] = await has(world.one.captain, "was archived before Pi said that it had your message");
	assert.match(text!, /Gone.*may have begun before/);
	assert.equal(more.length, 0);
});

const stateOf = async (session: SessionId) => (await crew(world.one)).find((each) => each.session === session)?.state;
const pendingOf = async (session: SessionId) =>
	(await crew(world.one)).find((each) => each.session === session)?.pending?.kind;
/** One whose report the collie has. */
const reported = async (name: string) => {
	const { session } = await start(name);
	await when(async () => (await has(world.one.captain, `"session":"${session}"`)).length > 0, "it reported");
	await when(async () => (await pendingOf(session)) === "open", "the collie has it to see to");
	return session;
};

it("keeps in review the work of one whose reviewer is late, and gives it back as that one ends", async () => {
	const worker = await reported("Worker");
	await hold();
	const { session } = await start("Reviewer", { reviews: worker });
	// Twice as long as a review nobody is at lasts.
	for (const from = Date.now(); Date.now() - from < 7_000; await pause(500))
		assert.equal(await pendingOf(worker), "review");
	assert.equal((await has(world.one.captain, "waits for you to see to it")).length, 0);
	await free();
	await when(
		async () => (await has(world.one.captain, "See to its report now")).length > 0,
		"it comes with the other",
	);
	const [text] = await has(world.one.captain, "See to its report now");
	assert.ok(text!.includes(session) && text!.includes(worker));
	assert.equal(await pendingOf(worker), "open");
});

it("gives back the work to review as its reviewer is stopped before it began", async () => {
	const worker = await reported("Worker");
	await hold();
	const { session } = await start("Reviewer", { reviews: worker });
	assert.equal(await pendingOf(worker), "review");
	await as(world.one, (book, ctx) => book.stopCrew({ session }, ctx));
	assert.equal(await pendingOf(worker), "open");
	await free();
});

it("looks for signs of a session from when it has its work, not before", async () => {
	const pi = await asServer(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx));
	const by = world.owner;
	const provider = await testModelProvider(world.t, { workspace: pi, by, script: [" "], name: "Mute" }, context);
	const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
	await world.t.host.root(
		async (ctx) => {
			const held = await ctx.get(LogbookKind.contract, { workspace: world.one.home, thing: world.one.logbook });
			await withTicks(held, "edit")!.setOwed({ silent: 15 }, ctx);
		},
		context,
		{ principal: by },
	);
	await hold();
	const { session } = await start("Mute", { model });
	await pause(10_000);
	assert.equal((await has(world.one.captain, "No signs from")).length, 0, "it has nothing to give signs of");
	const freed = Date.now();
	await free();
	await when(async () => (await has(world.one.captain, "No signs from")).length > 0, "told of it, once it had it");
	assert.ok(Date.now() - freed > 4_000, "a whole wait after it had it");
	assert.ok((await has(world.one.captain, "No signs from"))[0]!.includes(session));
});

it("withdraws what a session it stops didn't have yet", async () => {
	await hold();
	const { session } = await start("Stopped");
	const began = Date.now();
	await as(world.one, (book, ctx) => book.stopCrew({ session }, ctx));
	assert.ok(Date.now() - began < 5_000, "nobody waits for it to answer");
	const [row] = await crew(world.one);
	assert.deepEqual([row?.state, row?.report?.outcome], ["idle", "stopped"]);
	await as(world.one, (book, ctx) => book.tell({ session, message: "Do this instead.", call: "instead" }, ctx));
	assert.ok(Date.now() - began < 5_000, "nor for what it is told next");
	await free();
	await when(async () => (await crew(world.one))[0]?.report?.outcome === "answered", "it does what it was told next");
	assert.equal((await has(session, "Do this instead.")).length, 1);
	assert.equal((await has(session, "Brief of Stopped.")).length, 0);
});

for (const again of [false, true])
	it(`never works on what was taken back once Pi had it queued${again ? ", with Pi started again" : ""}`, async () => {
		await hold("queued");
		const { session } = await start("Queued");
		await pause(4_000);
		const from = Date.now();
		for (let times = 0; times < 2; times++) await as(world.one, (book, ctx) => book.stopCrew({ session }, ctx));
		const read = await as(world.one, async (book, ctx) => ({ ...(await book.readCrew({ session }, ctx)) }));
		assert.deepEqual(read, { state: "idle", answers: [] });
		assert.ok(Date.now() - from < 3_000, "each answers at once");
		// Longer than a stop used to be tried.
		await pause(again ? 500 : 16_000);
		await as(world.one, (book, ctx) => book.tell({ session, message: "Do this instead.", call: "instead" }, ctx));
		await free();
		if (again) await restart();
		await when(async () => (await has(session, "Do this instead.")).length > 0, "it has what it was told next");
		await when(async () => (await crew(world.one))[0]?.report?.outcome === "answered", "and did it");
		const all = await said(session);
		const at = all.findIndex((each) => each.includes("Do this instead."));
		const isAnswer = (each: string) => each.includes('"kind":"pi.assistant"') && !each.includes('"aborted"');
		assert.deepEqual(all.slice(0, at).filter(isAnswer), [], "it answered nothing before");
		assert.equal(all.slice(at).filter(isAnswer).length, 1);
	});

it("goes on by itself once its collie's place is restored, also after Pi started again meanwhile", async () => {
	const pi = await asServer(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx));
	const place = (archived: boolean) =>
		asServer(async (ctx) =>
			withTicks(await ctx.get(Workspace, { workspace: pi }), "move")!.archiveWorkspace(
				{ workspace: world.one.home, archived },
				ctx,
			),
		);
	for (const [name, again] of [
		["Away", false],
		["Far", true],
	] as const) {
		await hold();
		const { session } = await start(name);
		await pause(1_000);
		await place(true);
		// Whoever carried it gives up by then.
		await pause(6_000);
		if (again) await restart();
		await free();
		await place(false);
		await when(async () => (await has(session, `Brief of ${name}.`)).length > 0, `${name} has its brief`);
	}
});

it("gives up after two hours with Pi on, says so once, and what comes of it later is no work", async () => {
	await hold();
	const { session } = await start("Never");
	// 36 s of these minutes.
	await pause(25_000);
	assert.equal((await has(world.one.captain, "hasn't said in 2 hours")).length, 0);
	await when(async () => (await has(world.one.captain, "hasn't said in 2 hours")).length > 0, "told that it gave up");
	assert.equal(await stateOf(session), "idle");
	await free();
	await pause(6_000);
	assert.deepEqual(await answers(session), []);
	assert.equal((await has(world.one.captain, "did nothing of your message")).length, 1, "certain only then");
	assert.equal((await has(world.one.captain, "hasn't said in 2 hours")).length, 1);
});

it("says of one moved away only what is known: it may work on it all the same", async () => {
	await hold("queued");
	const { session } = await start("Moved");
	await pause(4_000);
	const pi = await asServer(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx));
	await asServer(async (ctx) =>
		withTicks(await ctx.get(Workspace, { workspace: world.one.home }), "move")!.moveWorkspace(
			{ workspace: session, to: pi },
			ctx,
		),
	);
	await when(async () => (await has(world.one.captain, "was moved out of your flock")).length > 0, "it is told");
	await free();
	await when(async () => (await answers(session)).length > 0, "nobody there took it back");
	await pause(2_000);
	assert.equal((await has(world.one.captain, "was moved out of your flock")).length, 1);
	assert.equal((await has(world.one.captain, "It is certain now")).length, 0);
});

it("tells of one deleted", async () => {
	await hold();
	const { session } = await start("Deleted");
	await asServer(async (ctx) =>
		withTicks(await ctx.get(Workspace, { workspace: world.one.home }), "move")!.removeWorkspace(
			{ workspace: session },
			ctx,
		),
	);
	await when(async () => (await has(world.one.captain, "was deleted before Pi said")).length > 0, "it is told");
});

it("says that what a collie took back is not certain while the session doesn't answer, and then that it is", async () => {
	await hold("queued");
	const { session } = await start("Unsure");
	await pause(1_000);
	await as(world.one, (book, ctx) => book.stopCrew({ session }, ctx));
	await when(
		async () => (await has(world.one.captain, "hasn't answered yet that it leaves your message")).length > 0,
		"it isn't certain",
	);
	assert.equal((await has(world.one.captain, "It is certain now")).length, 0);
	await free();
	await when(async () => (await has(world.one.captain, "did nothing of your message")).length > 0, "it is certain");
	assert.deepEqual(await answers(session), []);
});

it("undoes one whose machine failed once it was made", async () => {
	await machine("taller");
	placer.says = { machine: machines.get("taller")!, folder: world.folder };
	placer.after = () => Promise.reject(new Error("no more room"));
	const asked = { name: "Undone", brief: "Work.", call: "undone" };
	await assert.rejects(
		as(world.one, (book, ctx) => book.startOrWait(asked, ctx)),
		/no more room/,
	);
	await when(async () => (await crew(world.one)).length === 0, "nothing is left of it");
});

it("leaves nothing of a call cut off before the session is made, and all of one cut off after", async () => {
	await machine("taller");
	placer.says = { machine: machines.get("taller")!, folder: world.folder };
	const cutAt = async (name: string, at: "before" | "after") => {
		const { context: calling, cancel } = withCancel(context);
		let gone = () => {};
		const held = new Promise<void>((resolve) => {
			gone = resolve;
		});
		Object.assign(placer, { before: undefined, after: undefined });
		placer[at] = async () => {
			cancel(new Error("cut"));
			await pause(200);
			gone();
		};
		const call = world.t.host.root(
			async (ctx) =>
				(await world.workOf(world.one, ctx)).startOrWait({ name, brief: `Brief of ${name}.`, call: name }, ctx),
			calling,
			{ principal: { kind: "worker", session: world.one.captain } },
		);
		await assert.rejects(call);
		await held;
	};
	await cutAt("Early", "before");
	await pause(1_000);
	assert.deepEqual(await crew(world.one), []);
	await cutAt("Late", "after");
	await when(
		async () => (await has(world.one.captain, "was cut off before its answer")).length > 0,
		"its collie is told",
	);
	const [row, ...others] = await crew(world.one);
	assert.equal(row?.name, "Late");
	assert.equal(others.length, 0);
	assert.ok((await has(world.one.captain, row!.session)).length > 0, "and of which it is");
	await when(async () => (await has(row!.session, "Brief of Late.")).length > 0, "it has its brief");
	assert.ok(!existsSync(file));
});
