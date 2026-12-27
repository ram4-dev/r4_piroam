// A model of a compatible endpoint, asked by a session of the feed's own: what goes out, who can see it, and what is left
// when Pi dies, the provider hangs or the person chooses another. As the Inbox's own is tried.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	BACKGROUND_CONTEXT as context,
	idOf,
	SelectionList,
	ThingsList,
	until as untilOf,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { MessagesKind } from "@earendil-works/pi-roam/v1/agent-to-agent";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { person, testServer } from "@earendil-works/pi-roam/v1/testing";
import { Asking, EnginePlace } from "../engine.ts";
import { refusesQuiet } from "../model-request.ts";
import { setWorld, type World } from "../world.ts";
import { endpoint, KEY, MODEL, machine } from "./endpoint.ts";
import { blue, inside, KARAOKE, outside, ROOT } from "./world.ts";

const PLUGINS = fileURLToPath(new URL("../../", import.meta.url));
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const WORDS = "hormigonera prestada";
const YOU = { tab: "you", name: "" } as const;

async function start(beside: readonly string[] = []) {
	const out = outside();
	out.state.posts["ana.bsky.social"] = [blue("uno", `A post on ${WORDS}`)];
	const { provider: _, ...world } = out.world;
	const change = (part: Partial<World>) => setWorld({ ...world, ...part });
	change({});
	const ai = await machine(out.reply);
	let server = await testServer(
		{ plugins: [ROOT, ...beside.map((name) => join(PLUGINS, name))], idleMs: 120_000 } as never,
		context,
	);
	let w = await inside(server);
	const model = await endpoint(server, w.pi, w.owner, ai.host);
	const children = (workspace: WorkspaceId) =>
		server.host.root(async (ctx) => {
			const watch = await (await ctx.get(Workspace, { workspace })).children.watch(ctx);
			await watch.stop();
			return watch.value.rows;
		}, context);
	/** Its places and their sessions. */
	const engine = async (): Promise<WorkspaceId[]> => {
		const places = (await children(w.pi)).filter(({ kind }) => kind === EnginePlace.name);
		const inner = await Promise.all(
			places.map(async ({ workspace }) => [workspace, ...(await children(workspace)).map((row) => row.workspace)]),
		);
		return inner.flat() as WorkspaceId[];
	};
	/** Something new, looked for; how the look went. */
	let posts = 0;
	const look = async (text = `News ${++posts}`) => {
		out.state.posts["ana.bsky.social"] = [blue(`n${++posts}`, text, { minutes: 1 })];
		const { last } = await w.mine(() => true, "now");
		await wait(5);
		await w.read((own, ctx) => own.refresh({}, ctx));
		return w.looked(last);
	};
	const newest = async () => {
		const ids = await w.read((own, ctx) => own.order(YOU, ctx));
		return (await w.read((own, ctx) => own.posts({ ids: ids.slice(0, 1) }, ctx)))[0]!;
	};
	return {
		...{ ai, out: out.state, change, model, engine, look, newest, children },
		w: () => w,
		server: () => server,
		until: async (what: string, is: () => boolean | Promise<boolean>, ms = 25_000) => {
			for (const end = Date.now() + ms; Date.now() < end; await wait(50)) if (await is()) return;
			assert.fail(`never: ${what}; ${out.state.wrong.slice(-3).join(" | ").slice(0, 900)}`);
		},
		restart: async () => {
			server = await server.restart(context);
			w = await inside(server);
		},
		end: async () => {
			await server.close(context);
			await ai.close();
			out.close();
		},
	};
}
type P = Awaited<ReturnType<typeof start>>;
const run = (name: string, fn: (p: P) => Promise<void>, beside: readonly string[] = []) =>
	it(name, { timeout: 160_000 }, async () => {
		const p = await start(beside);
		try {
			await fn(p);
		} finally {
			await p.end();
		}
	});
const used = async (p: P) => (await p.w().read((own, ctx) => own.settings({}, ctx))).used;

run(
	"asks from a session of its own, with the key only in what goes out, and nothing of it is kept there",
	async (p) => {
		const { ai, w } = p;
		assert.deepEqual(await p.engine(), [], "none until it is needed");
		await w().set({ ...KARAOKE, model: p.model });
		assert.deepEqual([(await w().looked()).trouble, p.out.wrong], [null, []]);
		const post = await p.newest();
		assert.deepEqual([post.said, post.project], [`ES A post on ${WORDS}`, "Karaoke"]);
		// It chooses, tells, corrects and judges.
		assert.equal(ai.got.length, 4);
		assert.equal(await used(p), 4_000, "as it says it took");
		for (const { headers, raw } of ai.got) {
			assert.equal(headers.authorization, `Bearer ${KEY}`);
			const { messages, ...rest } = JSON.parse(raw) as { messages: { role: string }[] } & Record<string, unknown>;
			assert.deepEqual(
				messages.map(({ role }) => role),
				["system", "user"],
			);
			assert.deepEqual([rest.model, rest.reasoning_effort, rest.tools], [MODEL, "none", undefined]);
			assert.equal("response_format" in rest, false);
			assert.ok(Number(rest.max_completion_tokens ?? rest.max_tokens) > 0, "with an end");
		}

		const [place, session] = (await p.engine()) as [WorkspaceId, WorkspaceId];
		assert.equal((await p.engine()).length, 2);
		const row = (await p.children(place)).find(({ workspace }) => workspace === session)!.presence as unknown as {
			summary?: { answeredAt?: number };
			attention?: string;
		};
		assert.deepEqual([Number(row.summary?.answeredAt ?? 0), row.attention], [0, "none"], "nobody is woken by it");
		const { dataDir } = p.server();
		const files = readdirSync(dataDir, { recursive: true, withFileTypes: true })
			.filter((each) => each.isFile())
			.map((each) => join(each.parentPath, each.name));
		const holding = (words: string) => files.filter((file) => readFileSync(file).includes(words));
		assert.deepEqual(holding(KEY), [], "the key is nowhere as it is");
		const own = files.filter((file) => file.includes(session));
		assert.ok(own.length > 0, "its worker's own folder");
		assert.deepEqual(
			holding(WORDS).filter((file) => own.includes(file)),
			[],
		);

		// The same one again; and none once another model is chosen.
		await p.look();
		assert.deepEqual(await p.engine(), [place, session]);
		await w().set({ model: null });
		assert.deepEqual(await p.engine(), []);
		await p.until("its data gone", () => !existsSync(join(dataDir, "workers", session)));
	},
);

run("a place left by a Pi that died making it is taken away, as it starts and as one is made or ended", async (p) => {
	const left = (whole: boolean) =>
		p.server().host.root(async (ctx) => {
			const things = await ctx.get(Things, {});
			const by = { kind: "person", person: p.w().owner.person } as never;
			const at = { workspace: p.w().pi, name: "x", input: {}, by };
			const { workspace } = await makeWorkspace(things, EnginePlace, at, ctx);
			const input = { shared: false, model: null };
			if (whole) await makeWorkspace(things, SessionWorkspace, { workspace, name: "x", input, by } as never, ctx);
		}, context);
	await left(false);
	await left(true);
	await p.w().set({ ...KARAOKE, model: p.model });
	await p.w().looked();
	const own = await p.engine();
	assert.equal(own.length, 2, "its own alone");
	await left(true);
	await p.restart();
	await p.until("as it starts", async () => (await p.engine()).length === 2);
	assert.deepEqual(await p.engine(), own);
	assert.equal((await p.look()).trouble, null, "and it still asks");
	await left(false);
	await p.w().set({ model: null });
	assert.deepEqual(await p.engine(), []);

	// Its choice changed while Pi couldn't take it away.
	await p.w().set({ model: p.model });
	await p.look();
	assert.equal((await p.engine()).length, 2);
	await p.server().host.root(async (ctx) => {
		const { Store } = await import("../store.ts");
		const kept = await ctx.get(Store, {});
		const [row] = await kept.settings({}, ctx);
		await kept.change({ ...row!, value: { ...row!.value, model: null } }, ctx);
	}, context);
	await p.restart();
	await p.until("nobody's any more", async () => (await p.engine()).length === 0);
});

run("one that takes no word on thinking is asked without; any other no is not asked again", async (p) => {
	const { ai, w } = p;
	ai.state.loud = true;
	await w().set({ ...KARAOKE, model: p.model });
	assert.equal((await w().looked()).trouble, null);
	const said = ai.got.map(({ raw }) => (JSON.parse(raw) as Record<string, unknown>).reasoning_effort);
	assert.deepEqual(said, ["none", undefined, undefined, undefined, undefined], "once, and then it is known");
	ai.state.loud = false;
	for (const [status, failed] of [
		[500, "Unrecognized argument: reasoning_effort"],
		[400, "The content breaks our policy: reasoning_effort"],
		[400, "Invalid request"],
	] as const)
		assert.equal(refusesQuiet(status, failed, "some words of a post"), false, failed);

	// Out of money, it is asked once, and then left alone for a while: also by hand.
	Object.assign(ai.state, { status: 402 });
	ai.got.length = 0;
	assert.equal((await p.look()).trouble, "model");
	assert.equal(ai.got.length, 1);
	ai.state.status = 200;
	assert.equal((await p.look()).trouble, "model");
	assert.equal((await w().read((own, ctx) => own.suggest({}, ctx))).trouble, "model");
	assert.equal(ai.got.length, 1, "it rests");
	// What it says goes nowhere else.
	p.change({ now: () => Date.now() + 11 * 60_000 });
	Object.assign(ai.state, { to: "127.0.0.1:9" });
	assert.equal((await p.look()).trouble, "model");
	assert.equal(ai.got.length, 2);
	Object.assign(ai.state, { to: "" });
	p.change({ now: () => Date.now() + 22 * 60_000 });
	assert.equal((await p.look()).trouble, null, "and it is well again");
});

run("one that hangs is let go of, rests, and what may have been charged stays counted", async (p) => {
	const { ai, w } = p;
	p.change({ engineWait: 1_500 });
	ai.state.late = 30_000;
	await w().set({ ...KARAOKE, model: p.model, tokens: 20_000 });
	const from = Date.now();
	assert.equal((await w().looked()).trouble, "model");
	assert.ok(Date.now() - from < 25_000, `${Date.now() - from} ms`);
	assert.equal(ai.got.length, 1);
	const taken = await used(p);
	assert.ok(taken > 1_000, String(taken));
	await p.look();
	assert.deepEqual([ai.got.length, await used(p)], [1, taken]);

	// One that never says what it took is charged all that was put aside, and the day has an end.
	Object.assign(ai.state, { late: 0, usage: false });
	for (let round = 1; round < 12; round += 1) {
		p.change({ now: () => Date.now() + round * 11 * 60_000 });
		if ((await p.look()).trouble === "tokens") break;
	}
	const { trouble } = await w().mine(() => true, "now");
	const all = await used(p);
	assert.equal(trouble, "tokens");
	assert.ok(all <= 20_000 && all > 14_000, String(all));
});

run("killed in the middle it asks once more, from the same session, and says nothing of it", async (p) => {
	const { ai, w } = p;
	await w().set({ ...KARAOKE, model: p.model });
	await w().looked();
	const before = await p.engine();
	ai.got.length = 0;
	ai.state.late = 3_000;
	const looking = p.look("Killed in the middle");
	await p.until("out", () => ai.got.length === 1);
	const workers = Object.values(await p.server().workers(context)) as { pid?: number }[];
	const pids = workers.flatMap(({ pid }) => (pid === undefined ? [] : [pid]));
	assert.equal(pids.length, 1);
	process.kill(pids[0]!, "SIGKILL");
	ai.state.late = 0;
	assert.equal((await looking).trouble, null);
	assert.equal(ai.got.length, 5);
	assert.equal((await p.newest()).said, "ES Killed in the middle");
	assert.deepEqual(await p.engine(), before);
});

const LISTS = [
	["pi-captains", ["ram4.captains.captains", "ram4.captains.sessions"]],
	["pi-balancer", ["ram4.balancer.busy-sessions"]],
	["pi-machine-usage", ["ram4.machine-usage.working"]],
	["pi-working-sessions", ["r4code.working-sessions.active", "r4code.working-sessions.sleeping"]],
	["pi-workspaces", ["ram4.workspaces.asking"]],
	["pi-inbox", ["ram4.inbox.unseen", "ram4.inbox.captain-places"]],
] as const;
run(
	"no list or count of sessions has it while it asks, no agent reaches it, and only the Pi's owner sees it",
	async (p) => {
		const { ai, w } = p;
		await w().set({ ...KARAOKE, model: p.model });
		await w().looked();
		const [place, session] = (await p.engine()) as [WorkspaceId, WorkspaceId];
		const server = p.server();
		ai.got.length = 0;
		ai.state.late = 6_000;
		const looking = p.look();
		await p.until("out", () => ai.got.length === 1);
		const owner = await server.client(w().owner, context);
		const listed = (selection: string) =>
			owner.root(async (ctx) => {
				const held = await ctx.get(SelectionList, { screen: "test.lists", selection, workspace: w().pi });
				const watch = await held.list.watch(ctx);
				await watch.stop();
				return watch.value.rows;
			}, context);
		// The Inbox's own picker has its place, to know what to leave out of what it shows.
		assert.ok((await listed("ram4.inbox.askable")).some(({ row }) => (row as string) === place));
		const seen: string[] = [];
		for (const [, names] of LISTS)
			for (const name of names)
				if ((await listed(name)).some(({ row }) => [session, place].includes(row as never))) seen.push(name);
		assert.deepEqual(seen, []);
		const { takenNow, workplaceOf } = await import(join(PLUGINS, "pi-balancer/taken.ts"));
		assert.equal((await server.host.root((ctx) => takenNow(ctx) as Promise<Map<string, unknown>>, context)).size, 0);
		assert.equal(await server.host.root((ctx) => workplaceOf(session, ctx), context), null);
		for (const role of ["viewer", "participant", "editor"] as const) {
			const other = await person(server, { name: `Otra ${role}`, in: [w().pi], role }, context);
			const client = await server.client(other, context);
			const rows = await client.root(async (ctx) => {
				const watch = await (await ctx.get(Workspace, { workspace: w().pi })).children.watch(ctx);
				await watch.stop();
				return watch.value.rows.filter(({ presence }) => presence.kind === "present").map((each) => each.workspace);
			}, context);
			assert.equal(rows.includes(place as never), false, role);
			await assert.rejects(
				client.root((ctx) => ctx.get(Asking, { session: session as never }), context),
				role,
			);
		}
		await assert.rejects(owner.root((ctx) => ctx.get(Asking, { session: session as never }), context));
		await looking;

		// Another agent of this Pi, with the tools to talk to the rest.
		const make = (name: string) =>
			server.host.root(async (ctx) => {
				const by = { kind: "person", person: w().owner.person };
				const of = { workspace: w().pi, name, input: { shared: true, model: p.model }, by } as never;
				return (await makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, of, ctx)).workspace;
			}, context);
		const [agent, peer] = [await make("Otra"), await make("Una más")];
		type Messages = Record<"list" | "send" | "answer", (input: object, ctx: object) => Promise<unknown>>;
		const asAgent = <T>(fn: (tools: Messages, ctx: object) => Promise<T>) =>
			server.host.root(
				async (ctx) => {
					const { list } = await ctx.get(ThingsList, { workspace: agent, kind: MessagesKind.name, from: "" });
					const { rows } = await untilOf(list, (now) => now.rows.length > 0, ctx);
					const thing = idOf(MessagesKind, rows.at(-1)!)!;
					const held = await ctx.get(MessagesKind.contract, { workspace: agent, thing });
					return fn(withTicks(held as never, "use" as never) as unknown as Messages, ctx);
				},
				context,
				{ principal: { kind: "worker", session: agent } } as never,
			);
		const all = JSON.stringify(await asAgent((tools, ctx) => tools.list({}, ctx)));
		assert.ok(all.includes(peer) && !all.includes(session));
		await assert.rejects(asAgent((tools, ctx) => tools.send({ session, message: "hola", call: "z" }, ctx)));
		await assert.rejects(asAgent((tools, ctx) => tools.answer({ session, entries: 5 }, ctx)));
	},
	LISTS.map(([name]) => name),
);
