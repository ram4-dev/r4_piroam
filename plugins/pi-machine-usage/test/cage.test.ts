// A session shut in counts on the machine its cage is on, as the plugin that shut it in tells: the stand-in for one that
// the balancer's tests have beside this one.
import assert from "node:assert/strict";
import { cpSync } from "node:fs";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	BACKGROUND_CONTEXT as context,
	idOf,
	sessionOf,
	ThingsList,
	until,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { makeThing, makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentKind, SessionControl, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	callAnswer,
	ids,
	owner,
	TEST_MODEL_PROVIDER,
	testModelProvider,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { cages, TestCage } from "../../pi-balancer/test/cages/contract.ts";
import { asPerson, asServer, MACHINES, machine, piOf, ROOT } from "./world.ts";

it("counts a session that is shut in on the machine its cage is on, and on no other", async () => {
	const standIn = join(MACHINES, "../test-cages");
	cpSync(fileURLToPath(new URL("../../pi-balancer/test/cages/", import.meta.url)), standIn, { recursive: true });
	const t = await testServer({ plugins: [ROOT, MACHINES, standIn, TEST_MODEL_PROVIDER] }, context);
	try {
		const who = await owner(t, context);
		const pi = await piOf(t);
		const by = { kind: "person", person: who.person } as const;
		const FINE = { cpu: 25, memory: 8000, left: 6000, disk: 80_000, diskLeft: 40_000 };
		const [alfa, beta] = [await machine(t, who, pi, "alfa", FINE), await machine(t, who, pi, "beta", FINE)];
		const script = [callAnswer("bash", { command: "sleep 60" }), "Done."];
		const provider = await asServer(t, () => testModelProvider(t, { workspace: pi, by: who, script }, context));
		const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
		cages.testCages = { home: MACHINES, on: new Map() };
		const session = await asServer(t, async (ctx) => {
			const things = await ctx.get(Things, {});
			const input = { workspace: pi, name: "Shut in", input: { shared: true, model }, by };
			const { workspace } = await makeWorkspace(things, SessionWorkspace, input, ctx);
			const made = await makeThing(things, TestCage, { workspace, name: "Its cage", input: {}, by }, ctx);
			const cage = made.thing as string as MachineId;
			cages.testCages!.on.set(cage, alfa);
			const { list } = await ctx.get(ThingsList, { workspace, kind: AgentKind.name, from: "here" });
			const { rows } = await until(list, (all) => all.rows.length > 0, within("its agent", ctx));
			const agent = await ctx.get(AgentKind.contract, { workspace, thing: idOf(AgentKind, rows[0]!)! });
			const location = { machine: cage, folder: agent.location.value!.folder };
			await withTicks(agent, "configure")!.moveLocation({ location }, ctx);
			return sessionOf(workspace);
		});
		await asServer(t, async (ctx) => {
			const author = { kind: "plugin", plugin: ids.plugin("test.maker"), name: "Test" } as const;
			await (await ctx.get(SessionControl, { session })).send({ text: "Work.", author, requestId: "tell:1" }, ctx);
		});
		await asPerson(t, who, pi, async (usage, ctx) => {
			await until(usage.machines, (rows) => rows.length > 0, within("rows", ctx));
			let count = 0;
			for (let tries = 0; tries < 60 && count === 0; tries++) {
				count = await usage.sessions({ machine: alfa }, ctx);
				await new Promise((resolve) => setTimeout(resolve, 250));
			}
			assert.equal(count, 1);
			assert.equal(await usage.sessions({ machine: beta }, ctx), 0);
			// One that fails is told of, and the count goes on.
			const [cage] = cages.testCages!.on.keys();
			for (const said of ["fails", "", "nothing"]) {
				cages.testCages!.on.set(cage!, said);
				assert.equal(await usage.sessions({ machine: alfa }, ctx), 0);
			}
		});
	} finally {
		await t.close(context);
		delete cages.testCages;
	}
});
