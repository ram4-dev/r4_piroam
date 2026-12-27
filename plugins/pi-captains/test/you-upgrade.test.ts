// The update from 0.20.0, which had no chat of the owner's: a collie made before finds it empty, no run of it starts,
// and what is shown later outlives a step back. Needs this repository's history; skipped without it.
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
import { AgentConversation } from "@earendil-works/pi-roam/v1/sessions";
import {
	ids,
	owner as machineOwner,
	ROOT_CONVERSATION,
	TEST_MODEL_PROVIDER,
	testModelProvider,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { LogbookKind } from "../contract.ts";
import { You } from "../you-contract.ts";
import { hasCommit, pluginFolder } from "./old-code.ts";

const OLD = "3c7797e";
type Root = Ctx<PiRoamPrincipal>;

it(
	"gives a collie from 0.20.0 an empty chat and wakes nobody",
	{
		skip: hasCommit(OLD) ? false : `no commit ${OLD}`,
	},
	async () => {
		const work = mkdtempSync(join(resolve(tmpdir()), "captains-you-"));
		const { folder, contract, putOld, putNew } = pluginFolder(work);
		putOld(OLD);
		const old = await contract();
		const t = await testServer({ plugins: [folder, TEST_MODEL_PROVIDER], bases: "installed" }, context);
		const asServer = <T>(fn: (ctx: Root) => Promise<T>) => t.host.root(fn, context);
		try {
			const owner = await machineOwner(t, context);
			const by = { kind: "person", person: owner.person } as const;
			const workspace = await asServer(async (ctx) => {
				const things = await ctx.get(Things, {});
				const pi = await things.pi({}, ctx);
				const provider = await testModelProvider(t, { workspace: pi, by: owner, script: ["Ready."] }, context);
				const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
				// It has worked already: its first run is of its mission.
				const input = { mission: "Look after the shop.", model };
				return (await makeWorkspace(things, old.Captain, { workspace: pi, name: "Old", input, by }, ctx)).workspace;
			});
			const thing = await asServer(async (ctx) => {
				const list = await ctx.get(ThingsList, { workspace, kind: LogbookKind.name, from: "" });
				return idOf(LogbookKind, (await until(list.list, (all) => all.rows.length > 0, ctx)).rows[0]!)!;
			});
			const captain = await asServer(async (ctx) => {
				const book = withTicks(await ctx.get(old.LogbookKind.contract, { workspace, thing }), "read")!.book;
				return (await until(book, (now) => now.captain !== null, within("the collie", ctx))).captain!;
			});
			const heard = () =>
				asServer(async (ctx) => {
					const conversation = await ctx.get(AgentConversation, {
						session: captain,
						conversation: ROOT_CONVERSATION,
					});
					const { items } = await withTicks(conversation, "read")!.entries(
						{ limit: 100, order: "ascending" },
						ctx,
					);
					return JSON.stringify(items);
				});
			for (let tries = 0; !(await heard()).includes("Ready."); tries++) {
				assert.ok(tries < 300, "the collie never answered its mission");
				await new Promise((resolve) => setTimeout(resolve, 100));
			}
			// What ends a run is written after its answer.
			await new Promise((resolve) => setTimeout(resolve, 1_000));
			const before = await heard();
			const apply = async (put: () => void) => {
				put();
				await until(t.plugins, ({ dirty }) => dirty.length > 0, context);
				const { steps } = await t.apply(context);
				assert.deepEqual(
					steps.flatMap(({ hosts }) => hosts.filter(({ kind }) => kind !== "reloaded")),
					[],
				);
			};
			const chat = () =>
				t.host.root(
					async (ctx) => {
						const you = await ctx.get(You, { workspace, thing });
						const [pieces, talk] = [
							await until(you.pieces, () => true, ctx),
							await until(you.talk, () => true, ctx),
						];
						return { pieces: pieces.map(({ piece }) => piece.id), talk: talk.length };
					},
					context,
					{ principal: owner },
				);

			await apply(putNew);
			assert.deepEqual(await chat(), { pieces: [], talk: 0 });
			// Looking at it, and some time with nothing asked.
			await new Promise((resolve) => setTimeout(resolve, 5_000));
			assert.equal(await heard(), before, "nothing was sent to it and no run of it started");

			await t.host.root(
				async (ctx) => {
					const piece = { id: "shop", kind: "text", title: "The shop is up" };
					await (await ctx.get(You, { workspace: captain, thing })).show({ piece }, ctx);
				},
				context,
				{ principal: { kind: "worker", session: captain } },
			);
			assert.deepEqual(await chat(), { pieces: ["shop"], talk: 0 });
			await apply(() => putOld(OLD));
			await apply(putNew);
			assert.deepEqual(await chat(), { pieces: ["shop"], talk: 0 }, "a step back and on again loses nothing");
			assert.equal(await heard(), before);
		} finally {
			await t.close(context);
			rmSync(work, { recursive: true, force: true });
		}
	},
);
