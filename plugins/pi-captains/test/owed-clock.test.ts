// The clock itself, its minute a fifth of a second: it tells a collie again with nobody asking it to, goes on after a
// restart, and is still once nothing waits.
import assert from "node:assert/strict";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context, type SessionId, sessionOf, withTicks } from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, ROOT_MAIN, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { callAnswer, ids, testModelProvider } from "@earendil-works/pi-roam/v1/testing";
import { LogbookKind } from "../contract.ts";
import { type Aboard, as, asServer, captain, close, one, open, owner, restart, t } from "./world.ts";

const MINUTE = 200;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
/** How often the collie was told again. */
const again = async (who: Aboard = one) => {
	const { items } = await t.host.root(
		async (ctx) => {
			const held = await ctx.get(AgentConversation, { session: who.captain, conversation: ROOT_MAIN });
			return withTicks(held, "read")!.entries({ limit: 100, order: "ascending" }, ctx);
		},
		context,
		{ principal: owner },
	);
	return items.filter((item) => JSON.stringify(item).includes("of your flock waits for you to see to it")).length;
};
const reportsTo = (who: Aboard, session: SessionId, text: string) =>
	t.host.root(
		async (ctx) =>
			withTicks(await ctx.get(LogbookKind.contract, { workspace: session, thing: who.logbook }), "work")!.report(
				{ run: `${session}:1`, outcome: "answered", text },
				ctx,
			),
		context,
		{ principal: { kind: "worker", session } },
	);
const toldWhen = async (many: number) => {
	for (let tries = 0; (await again()) < many; tries++) {
		assert.ok(tries < 300, `told ${await again()} times, not ${many}`);
		await pause(100);
	}
};

it("tells again by itself, across a restart, until it is seen to", async () => {
	process.env.RAM4_COLLIES_MINUTE_MS = String(MINUTE);
	await open();
	try {
		const session = await asServer(async (ctx) => {
			const by = { kind: "person", person: owner.person } as const;
			const made = { workspace: one.home, name: "A", input: {}, by };
			return sessionOf((await makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, made, ctx)).workspace);
		});
		await reportsTo(one, session, "Done.");
		await toldWhen(1);
		await restart();
		await toldWhen(2);
		await as(one, (book, ctx) => book.attend({ reports: [{ session, state: "done", note: "ok" }] }, ctx));
		const told = await again();
		await pause(70 * MINUTE);
		assert.equal(await again(), told, "still");
	} finally {
		await close();
		delete process.env.RAM4_COLLIES_MINUTE_MS;
	}
});

it("keeps no collie waiting for the sessions of another", async () => {
	process.env.RAM4_COLLIES_MINUTE_MS = "500";
	await open();
	try {
		const pi = await asServer(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx));
		const run = callAnswer("bash", { command: "sleep 300" });
		const script = [run, run, run, run];
		const provider = await testModelProvider(t, { workspace: pi, by: owner, script, name: "Slow" }, context);
		const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
		const { session } = await as(one, (book, ctx) =>
			book.start({ name: "Slow", brief: "Work.", model, call: "slow" }, ctx),
		);
		const pidOf = async () => {
			const worker = (await t.workers(context))[session];
			return worker?.status === "running" ? worker.pid : undefined;
		};
		const works = async () =>
			(await as(one, (book, ctx) => book.listCrew({}, ctx))).some(
				(each) => each.session === session && each.lastEntryAt !== null && each.state === "working",
			);
		for (let tries = 0; !(await works()) && tries < 300; tries++) await pause(100);
		await pause(1_000);
		const first = await pidOf();
		process.kill(first!, "SIGKILL");
		// The clock starts it again; from there on it answers nothing, and its collie's look waits for it.
		let pid: number | undefined;
		for (let tries = 0; pid === undefined || pid === first; tries++) {
			assert.ok(tries < 600, "it is started again");
			await pause(50);
			pid = await pidOf();
		}
		process.kill(pid, "SIGSTOP");
		try {
			await pause(2_000);
			const other = await captain("Other");
			const its = await asServer(async (ctx) => {
				const by = { kind: "person", person: owner.person } as const;
				const made = { workspace: other.home, name: "B", input: {}, by };
				return sessionOf((await makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, made, ctx)).workspace);
			});
			await reportsTo(other, its, "Done.");
			const from = Date.now();
			for (; (await again(other)) === 0; await pause(100))
				assert.ok(Date.now() - from < 20_000, "it is told in time");
		} finally {
			process.kill(pid, "SIGCONT");
		}
	} finally {
		await close();
		delete process.env.RAM4_COLLIES_MINUTE_MS;
	}
});
