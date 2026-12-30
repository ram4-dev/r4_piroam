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
	Workspace,
	withCancel,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { AgentConversation, ROOT_MAIN } from "@earendil-works/pi-roam/v1/sessions";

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
const hold = async () => {
	await said(world.one.captain);
	await writeFile(file, "");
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
const start = async (name: string, brief = `Brief of ${name}.`) => {
	const began = Date.now();
	const { session } = await as(world.one, (book, ctx) => book.start({ name, brief, call: `call-${name}` }, ctx));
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
		async () => (await has(world.one.captain, "hasn't taken your message yet")).length > 0,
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
	assert.equal((await has(world.one.captain, "hasn't taken your message yet")).length, 1);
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
	await when(async () => (await has(world.one.captain, "never got your message")).length > 0, "told it is lost");
	const [text, ...more] = await has(world.one.captain, "never got your message");
	assert.match(text!, /Gone.*it was archived/);
	assert.equal(more.length, 0);
});

it("withdraws what a session it stops didn't have yet", async () => {
	await hold();
	const { session } = await start("Stopped");
	await as(world.one, (book, ctx) => book.stopCrew({ session }, ctx));
	await free();
	const [row] = await crew(world.one);
	assert.deepEqual([row?.state, row?.report?.outcome], ["idle", "stopped"]);
	assert.equal((await has(session, "Brief of Stopped.")).length, 0);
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
