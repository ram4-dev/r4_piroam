// The update from 0.17.0, whose collies had no skills: one made before gets them with its next request, is not woken by
// it, and loses nothing. Needs this repository's history; skipped without it.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { it } from "node:test";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	idOf,
	type PiRoamPrincipal,
	ThingsList,
	until,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import {
	ids,
	owner as machineOwner,
	TEST_MODEL_PROVIDER,
	testModelProvider,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { LogbookKind } from "../contract.ts";
import { SKILLS } from "../skills-contract.ts";
import { ask, shown } from "./collie-talk.ts";
import { hasCommit, pluginFolder } from "./old-code.ts";

const OLD = "0a632d2";
it("gives them to a collie of 0.17.0, unwoken", { skip: hasCommit(OLD) ? false : `no commit ${OLD}` }, async () => {
	const work = mkdtempSync(join(resolve(tmpdir()), "collie-skills-"));
	const { folder, contract, putOld, putNew } = pluginFolder(work);
	putOld(OLD);
	const old = await contract();
	const t = await testServer({ plugins: [folder, TEST_MODEL_PROVIDER], bases: "installed" }, context);
	const root = <T>(fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) => t.host.root(fn, context);
	try {
		const owner = await machineOwner(t, context);
		const home = await root(async (ctx) => {
			const things = await ctx.get(Things, {});
			const pi = await things.pi({}, ctx);
			const provider = await testModelProvider(t, { workspace: pi, by: owner, script: ["ok"] }, context);
			const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
			const by = { kind: "person", person: owner.person } as const;
			const input = { mission: "Go.", model };
			return (await makeWorkspace(things, old.Captain, { workspace: pi, name: "Old", input, by }, ctx)).workspace;
		});
		const thing = await root(async (ctx) => {
			const { list } = await ctx.get(ThingsList, { workspace: home, kind: LogbookKind.name, from: "" });
			return idOf(LogbookKind, (await until(list, (all) => all.rows.length > 0, ctx)).rows[0]!)!;
		});
		const captain = await root(async (ctx) => {
			const held = withTicks(await ctx.get(old.LogbookKind.contract, { workspace: home, thing }), "read")!;
			return (await until(held.book, (book) => book.captain !== null, within("the captain", ctx))).captain!;
		});
		const collie = { captain, root };
		await ask(collie, "Before.");
		await t.host.root(
			async (ctx) => {
				const held = withTicks(await ctx.get(old.LogbookKind.contract, { workspace: captain, thing }), "work")!;
				await held.putPage({ page: "servidor", text: "Puerto 1." }, ctx);
				await held.write({ file: "rules", text: "Never on Fridays." }, ctx);
				await held.issue({ title: "Login" }, ctx);
			},
			context,
			{ principal: { kind: "worker", session: captain } },
		);
		assert.doesNotMatch((await shown(collie)).skills ?? "", /read_skill/);
		const book = () =>
			root(async (ctx) => {
				// By the older contract, which both take: the new one may have more than that version serves.
				const held = withTicks(await ctx.get(old.LogbookKind.contract, { workspace: home, thing }), "read")!;
				return until(held.book, () => true, ctx);
			});
		const said = () =>
			root(async (ctx) => (await ctx.get(SessionControl, { session: captain })).answer({ entries: 100 }, ctx));
		const [kept, answers] = [await book(), await said()];

		putNew();
		await until(t.plugins, ({ dirty }) => dirty.length > 0, context);
		const { steps } = await t.apply(context);
		assert.deepEqual(
			steps.flatMap(({ hosts }) => hosts.filter(({ kind }) => kind !== "reloaded")),
			[],
		);
		await new Promise((done) => setTimeout(done, 3_000));
		assert.deepEqual(await said(), answers, "nobody woke it");
		assert.deepEqual(await book(), kept);

		await ask(collie, "After.");
		const { skills = "", captain_rules = "", captain_index = "" } = await shown(collie);
		for (const name of SKILLS) assert.ok(skills.includes(`\n- ${name}: `), name);
		assert.match(captain_rules, /Never on Fridays/);
		assert.match(captain_index, /- servidor: /);
	} finally {
		await t.close(context);
		rmSync(work, { recursive: true, force: true });
	}
});
