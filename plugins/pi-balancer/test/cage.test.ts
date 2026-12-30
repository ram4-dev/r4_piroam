// A session shut in by the Jaula works on a machine of its own, its cage: it counts on the machine the cage is on, by a
// stand-in for that plugin (`jaula/`).
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { cp, rm } from "node:fs/promises";
import { afterEach, beforeEach, it } from "node:test";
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
import { workingNow } from "../taken.ts";
import { cages, TestCage } from "./jaula/contract.ts";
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
	sessionsOn,
	start,
	t,
	tell,
} from "./world.ts";

const OTHER = fileURLToPath(new URL("../../pi-machine-usage/cage.ts", import.meta.url));
const COPY = fileURLToPath(new URL("./jaula-copy/", import.meta.url));

beforeEach(async () => {
	await cp(fileURLToPath(new URL("./jaula/", import.meta.url)), COPY, { recursive: true });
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

it("counts a session that is shut in on the machine its cage is on", async () => {
	const taller = await machine("taller");
	await allow(taller, { maxSessions: 1 });
	const { session, folder: at } = await opened();
	await shutIn(session, taller);
	await tell(session);
	const working = () => asServer((root) => workingNow(root));
	await eventually("it works", async () => (await working()).length === 1);
	assert.deepEqual(await working(), [{ session, machine: taller, folder: at }]);
	assert.equal(await sessionsOn("taller"), 1);
	const answer = await open();
	assert.equal(answer.opened, "no");
	assert.match(answer.discarded.find((each) => each.machine === "taller")!.why, /full: 1 of 1/);
	await finish();
	await eventually("its turn ended", async () => (await sessionsOn("taller")) === 0);
});

it("reads the Jaula as Machine usage does", { skip: !existsSync(OTHER) && "no Machine usage beside this one" }, () => {
	assert.equal(readFileSync(OTHER, "utf8"), readFileSync(new URL("../cage.ts", import.meta.url), "utf8"));
});

it("counts one whose cage doesn't tell on no machine of Pi's, and goes on", async () => {
	const taller = await machine("taller");
	await allow(taller, { maxSessions: 1 });
	const { session } = await opened();
	const cage = await shutIn(session, "?" as MachineId);
	await tell(session);
	const working = () => asServer((root) => workingNow(root));
	await eventually("it works", async () => (await working()).length === 1);
	assert.equal((await working())[0]!.machine, cage);
	assert.equal((await open()).opened, "yes");
});
