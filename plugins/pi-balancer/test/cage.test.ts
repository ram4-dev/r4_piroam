// A session shut in works on a machine of its own, its cage: it counts on the machine the cage is on, as the plugin that
// shut it in tells (`cages/` stands in for one).
import assert from "node:assert/strict";
import { cp, rm } from "node:fs/promises";
import { afterEach, beforeEach, it, mock } from "node:test";
import { fileURLToPath } from "node:url";
import {
	BACKGROUND_CONTEXT as context,
	idOf,
	type SessionId,
	ThingsList,
	until,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { makeThing, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentKind } from "@earendil-works/pi-roam/v1/sessions";
import { cages, TestCage } from "./cages/contract.ts";
import {
	allow,
	asServer,
	close,
	eventually,
	finish,
	folder,
	machine,
	open,
	opened,
	owner,
	sessions,
	sessionsOn,
	start,
	t,
	tell,
} from "./world.ts";

const COPY = fileURLToPath(new URL("./cages-copy/", import.meta.url));

beforeEach(async () => {
	await cp(fileURLToPath(new URL("./cages/", import.meta.url)), COPY, { recursive: true });
	await start([COPY]);
	cages.testCages = { home: folder, on: new Map() };
});
afterEach(async () => {
	await close();
	await rm(COPY, { recursive: true, force: true });
	delete cages.testCages;
});

/** Shuts `session` in on `machine`, in its folder, as the Jaula does. */
async function shutIn(session: SessionId, machine: MachineId): Promise<MachineId> {
	const cage = await asServer(async (ctx) => {
		const by = { kind: "person", person: owner.person } as const;
		const made = { workspace: session, name: "Its cage", input: {}, by };
		// Known before anyone asks it.
		return (await makeThing(await ctx.get(Things, {}), TestCage, made, ctx)).thing as string as MachineId;
	});
	cages.testCages!.on.set(cage, machine);
	await t.host.root(
		async (ctx) => {
			const { list } = await ctx.get(ThingsList, { workspace: session, kind: AgentKind.name, from: "here" });
			const { rows } = await until(list, (all) => all.rows.length > 0, ctx);
			const agent = await ctx.get(AgentKind.contract, { workspace: session, thing: idOf(AgentKind, rows[0]!)! });
			const location = { machine: cage, folder: agent.location.value!.folder };
			await withTicks(agent, "configure")!.moveLocation({ location }, ctx);
		},
		context,
		{ principal: owner },
	);
	return cage;
}

const working = async (session: SessionId) =>
	(await sessions()).some(
		(row) => row.workspace === session && row.presence.kind === "present" && row.presence.attention === "working",
	);

it("counts a session that is shut in on the machine its cage is on", async () => {
	const taller = await machine("taller");
	await allow(taller, { maxSessions: 1 });
	const { session } = await opened();
	await shutIn(session, taller);
	await tell(session);
	await eventually(
		"it works and counts there",
		async () => (await sessionsOn("taller")) === 1 && (await working(session)),
	);
	const answer = await open();
	assert.equal(answer.opened, "no");
	assert.match(answer.discarded.find((each) => each.machine === "taller")!.why, /full: 1 of 1/);
	await finish();
	await eventually("its turn ended", async () => (await sessionsOn("taller")) === 0);
});

it("counts one whose cage nobody tells of on no machine of Pi's, and goes on", async () => {
	const taller = await machine("taller");
	await allow(taller, { maxSessions: 1 });
	const { session } = await opened();
	cages.testCages!.on.delete(await shutIn(session, taller));
	await tell(session);
	await eventually("it works", () => working(session));
	assert.equal(await sessionsOn("taller"), 0);
	assert.equal((await open()).opened, "yes");
});

/** How often it was noted since that a session could not be found. */
const notes = () => {
	const seen: string[] = [];
	const log = mock.method(console, "error", (...said: unknown[]) => void seen.push(said.map(String).join(" ")));
	undo.push(() => log.mock.restore());
	return () => seen.filter((line) => line.includes("where a session is shut in was not told")).length;
};
const undo: (() => void)[] = [];
afterEach(() => {
	for (const each of undo.splice(0)) each();
});

it("goes on when whoever shuts sessions in fails, and counts the others", async () => {
	const noted = notes();
	const taller = await machine("taller");
	await allow(taller, { maxSessions: 3 });
	const [one, two] = [await opened(), await opened()];
	cages.testCages!.on.set(await shutIn(one.session, taller), "fails");
	await shutIn(two.session, taller);
	for (const { session } of [one, two]) await tell(session);
	await eventually("they work", async () => (await working(one.session)) && (await working(two.session)));
	assert.equal(await sessionsOn("taller"), 1);
	assert.equal((await open()).opened, "yes");
	assert.equal(noted(), 1);
	for (let times = 0; times < 5; times++) await sessionsOn("taller");
	assert.equal(noted(), 1, "noted once, though it does well for another");
});

it("takes what is no machine here for not knowing", async () => {
	const taller = await machine("taller");
	await allow(taller, { maxSessions: 1 });
	const { session } = await opened();
	const noted = notes();
	await tell(session);
	await eventually("it works", () => working(session));
	// It works on the machine itself: what is said of it takes it out of no count.
	for (const said of ["", "nothing", "01a2c6d0-e6d6-7667-8748-0b29b349d06d"]) {
		cages.testCages!.on.set(taller, said);
		assert.equal(await sessionsOn("taller"), 1, JSON.stringify(said));
	}
	assert.equal(noted(), 1);
});
