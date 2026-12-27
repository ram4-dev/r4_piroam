// What an agent may do with its person's feed, and which agents may at all.
import assert from "node:assert/strict";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	BACKGROUND_CONTEXT as context,
	plugin,
	type SessionId,
	type ThingId,
	unknown,
	until,
	type Watchable,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import {
	fauxAssistantMessage,
	fauxText,
	fauxToolCall,
	makeThing,
	makeWorkspace,
	Things,
} from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	type PagePerson,
	person,
	TEST_MODEL_PROVIDER,
	testHarness,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { DeskKind, type PlanChange } from "../contract.ts";
import { feedTools } from "../tools.ts";
import { blue, inside, KARAOKE, outside, ROOT, type Root } from "./world.ts";

const LONG = { timeout: 150_000 };
async function start() {
	const out = outside();
	out.state.posts["ana.bsky.social"] = [blue("uno", "A secret liking of theirs"), blue("dos", "Dos", { minutes: 20 })];
	const server = await testServer({ plugins: [ROOT, TEST_MODEL_PROVIDER] }, context);
	const w = await inside(server);
	const session = (by: object, name = "Obrero") =>
		w.asServer(async (root) => {
			const made = await makeWorkspace(
				await root.get(Things, {}),
				SessionWorkspace,
				{ workspace: w.pi, name, input: {}, by: by as never },
				root,
			);
			return made.workspace as WorkspaceId;
		});
	/** As the agent of that session, whatever it is given. */
	const as = <T>(at: WorkspaceId, fn: (agent: Agent, ctx: Root) => Promise<T>): Promise<T> =>
		server.host.root(
			async (ctx) => {
				const held = await (ctx as Root).get(DeskKind.contract, { workspace: at, thing: w.desk });
				try {
					const agent = withTicks(held, "setUp");
					if (agent === undefined) throw new Error("no tick");
					assert.equal(withTicks(held, "read"), undefined, "never its person's own");
					return await fn(
						{
							...{ whose: agent.whose, plan: agent.plan, check: agent.check, lookNow: agent.lookNow },
							...{ isTheirs: agent.isTheirs },
							setPlan: (change, within, run = "") => agent.setPlan({ change, run }, within),
						},
						ctx as Root,
					);
				} finally {
					held.release();
				}
			},
			context,
			{ principal: { kind: "worker", session: at as string as SessionId } },
		) as Promise<T>;
	const whose = (at: WorkspaceId, ready: (whose: string) => boolean) =>
		as(at, (agent, ctx) => until(agent.whose as unknown as Watchable<string>, ready, within("whose", ctx)));
	return {
		...{ out: out.state, w, server, session, as, whose },
		end: async () => {
			await server.close(context);
			out.close();
		},
	};
}
const typed = (ctx: Root) => ctx.get(DeskKind.contract, {} as never);
/** Only for its type. */
const agentOf = (held: Awaited<ReturnType<typeof typed>>) => withTicks(held, "setUp");
type Given = NonNullable<ReturnType<typeof agentOf>>;
type Agent = Pick<Given, "whose" | "plan" | "check" | "lookNow" | "isTheirs"> & {
	setPlan: (change: PlanChange, ctx: Root, run?: string) => ReturnType<Given["setPlan"]>;
};

it("lets the agent of a session its person made set the feed up, and they can put it back", LONG, async () => {
	const p = await start();
	const { w, out } = p;
	try {
		const model = await w.model();
		await w.set({ ...KARAOKE, model });
		await w.looked();
		const mine = await p.session({ kind: "person", person: w.owner.person }, "Principal");
		assert.equal(await p.whose(mine, (now) => now !== ""), w.owner.person);

		const plan = await p.as(mine, (agent, ctx) => agent.plan({}, ctx));
		assert.deepEqual([plan.sources, plan.tokensMost, plan.last!.posts], [["@ana.bsky.social"], 200_000, 2]);
		assert.ok(plan.last!.tokens > 0 && plan.tokensUsed >= plan.last!.tokens);
		const ids = await w.read((own, ctx) => own.order({ tab: "you", name: "" }, ctx));
		await w.read((own, ctx) => own.mark({ id: ids[0]!, mark: "like", on: true }, ctx));
		assert.doesNotMatch(JSON.stringify(await p.as(mine, (agent, ctx) => agent.plan({}, ctx))), /secret|liked/);

		// Its limits: not among what can be said, however it is said.
		for (const part of [{ tokens: 5_000_000 }, { disk: 2_000 }, { on: false }, { theme: "dark" }])
			await assert.rejects(
				p.as(mine, (agent, ctx) => agent.setPlan(part as never, ctx)),
				JSON.stringify(part),
			);
		// Nor what isn't read, a place at home, or a model the person couldn't use.
		for (const bad of [
			"https://x.com/a",
			"https://www.reddit.com/r/a",
			"https://192.168.1.1/feed",
			"http://localhost/rss",
		]) {
			await assert.rejects(
				p.as(mine, (agent, ctx) => agent.setPlan({ sources: ["Rust", bad] }, ctx)),
				/can't be read/,
				bad,
			);
			assert.ok(
				["refused", "unknown"].includes((await p.as(mine, (agent, ctx) => agent.check({ line: bad }, ctx))).kind),
			);
		}
		await assert.rejects(
			p.as(mine, (agent, ctx) => agent.setPlan({ model: { ...model, model: "another" as never } }, ctx)),
			/can't use that model/,
		);
		await assert.rejects(
			p.as(mine, (agent, ctx) => agent.setPlan({ zone: "Marte/Olimpo" }, ctx)),
			/zone/,
		);
		await assert.rejects(p.as(mine, (agent, ctx) => agent.setPlan({ each: 400 }, ctx)));
		const same = (await w.read((own, ctx) => own.settings({}, ctx))).settings;
		assert.deepEqual(
			[same.sources, same.tokens, same.disk],
			[["@ana.bsky.social"], 200_000, 200],
			"nothing of it was kept",
		);
		assert.equal((await w.read((own, ctx) => own.helpers({}, ctx))).last, null);

		const next = await p.as(mine, (agent, ctx) =>
			agent.setPlan({ sources: ["@ana.bsky.social", "speech recognition"], times: ["09:30"], each: 10 }, ctx),
		);
		assert.deepEqual([next.sources.length, next.times, next.each, next.model], [2, ["09:30"], 10, model]);
		await p.as(mine, (agent, ctx) => agent.setPlan({ each: 12 }, ctx));
		const { last } = await w.read((own, ctx) => own.helpers({}, ctx));
		assert.deepEqual([last!.name, last!.what], ["Principal", ["each"]]);
		// One after another, back to how the person had it.
		assert.equal(await w.read((own, ctx) => own.undoHelper({ id: "another" }, ctx)), false);
		assert.equal(await w.read((own, ctx) => own.undoHelper({ id: last!.id }, ctx)), true);
		const before = (await w.read((own, ctx) => own.helpers({}, ctx))).last!;
		assert.deepEqual(before.what, ["sources", "times", "each"]);
		assert.equal(await w.read((own, ctx) => own.undoHelper({ id: before.id }, ctx)), true);
		assert.deepEqual((await w.read((own, ctx) => own.settings({}, ctx))).settings, same);
		assert.equal((await w.read((own, ctx) => own.helpers({}, ctx))).last, null);

		// It looked a moment ago: an agent doesn't ask again and again.
		const asked = out.asked.length;
		assert.equal(await p.as(mine, (agent, ctx) => agent.lookNow({}, ctx)), false);
		assert.equal(out.asked.length, asked);

		// Off: it has nothing, nor what it held.
		await w.read((own, ctx) => own.letHelpers({ on: false }, ctx));
		assert.equal(await p.whose(mine, (now) => now === ""), "");
		for (const ask of [
			(agent: Agent, ctx: Root) => agent.plan({}, ctx),
			(agent: Agent, ctx: Root) => agent.setPlan({ each: 5 }, ctx),
			(agent: Agent, ctx: Root) => agent.check({ line: "@ana.bsky.social" }, ctx),
			(agent: Agent, ctx: Root) => agent.lookNow({}, ctx),
		])
			await assert.rejects(p.as<unknown>(mine, ask), /doesn't let/);
		// An agent can't let itself in.
		await assert.rejects(
			p.as(mine, (agent, ctx) =>
				(agent as never as { letHelpers: (a: object, c: Root) => Promise<unknown> }).letHelpers({ on: true }, ctx),
			),
		);
	} finally {
		await p.end();
	}
});

it("gives each session only the feed of who made it, and none to one that is locked or nobody's", LONG, async () => {
	const p = await start();
	const { w } = p;
	try {
		await w.set(KARAOKE);
		await w.looked();
		const other: PagePerson = await person(p.server, { name: "Otra", in: [w.pi], role: "admin" }, context);
		const hers = await p.session({ kind: "person", person: other.person });
		assert.equal(await p.whose(hers, (now) => now !== ""), other.person);
		assert.deepEqual((await p.as(hers, (agent, ctx) => agent.plan({}, ctx))).sources, [], "not the owner's");
		await p.as(hers, (agent, ctx) => agent.setPlan({ sources: ["Rust"] }, ctx));
		assert.deepEqual((await w.read((own, ctx) => own.settings({}, ctx))).settings.sources, ["@ana.bsky.social"]);
		const theirs = await w.as(other, (own, ctx) => own.settings({}, ctx));
		assert.deepEqual([theirs.settings.sources, theirs.settings.tokens], [["Rust"], 200_000]);

		// Made by a plugin, or by another session's agent: nobody's.
		const nobodys = await p.session({ kind: "plugin", plugin: "test.x" });
		await assert.rejects(
			p.as(nobodys, (agent, ctx) => agent.plan({}, ctx)),
			/doesn't let/,
		);
		const agents = await p.session({ kind: "agent", session: hers as string as SessionId });
		await assert.rejects(
			p.as(agents, (agent, ctx) => agent.setPlan({ each: 5 }, ctx)),
			/doesn't let|no tick/,
		);

		// Locked as the Inbox locks a chat: the things of its place are hidden from it.
		const locked = await p.session({ kind: "person", person: w.owner.person });
		await p.as(locked, (agent, ctx) => agent.plan({}, ctx));
		await w.asServer(async (root) => {
			const hide = withTicks(await root.get(Workspace, { workspace: locked }), "hide")!;
			await hide.setShowsThings({ shown: false }, root);
		});
		await assert.rejects(p.as(locked, (agent, ctx) => agent.plan({}, ctx)));
		await assert.rejects(p.as(locked, (agent, ctx) => agent.setPlan({ each: 5 }, ctx)));
	} finally {
		await p.end();
	}
});

it("puts four short tools in the agent's hands, the main one's alone", LONG, async () => {
	const p = await start();
	const { w } = p;
	const h = await testHarness(p.server, { plugins: [ROOT] }, context);
	try {
		await w.set(KARAOKE);
		await w.looked();
		await p.whose(h.workspace as WorkspaceId, (now) => now !== "");
		await h.held(
			w.desk,
			({ ref }) => (ref as { whose?: { value: string } }).whose?.value === w.owner.person,
			context,
		);
		const runs = (code: string) =>
			fauxAssistantMessage([fauxToolCall("codemode", { code })], { stopReason: "toolUse" });
		const says = (text: string) => fauxAssistantMessage([fauxText(text)]);
		h.respond([
			runs(
				`const d = "ram4__feed__desk"; const now = await tools[d + "__change"]({ each: 9 }); const tried = await tools[d + "__check"]({ sources: ["@ana.bsky.social", "https://x.com/a"] }); let limit = "raised"; try { await tools[d + "__change"]({ tokens: 9e6 }); } catch { limit = "kept"; } return { each: now.each, tried, limit, look: await tools[d + "__look"]({}), docs: await api(d) };`,
			),
			says("Ready."),
		]);
		assert.equal((await h.ask("Set my feed up.", context)).status, "done");
		const { isError, text } = h.results()[0]!;
		assert.equal(isError, false, text);
		const said = JSON.parse(text.slice(text.indexOf("{"))) as { docs: string } & Record<string, unknown>;
		assert.deepEqual([said.each, said.limit, said.look], [9, "kept", { started: false }]);
		assert.deepEqual(said.tried, [
			{ source: "@ana.bsky.social", works: true, posts: 2 },
			{ source: "https://x.com/a", works: false, posts: 0 },
		]);
		const line = [...h.sections().values()]
			.join("\n")
			.split("\n")
			.filter((each) => each.includes("ram4__feed__desk"));
		// What every request carries, and what only who asks for it reads.
		console.log(
			`tokens: ${Math.ceil(line.join("\n").length / 4)} always, ${Math.ceil(said.docs.length / 4)} when asked`,
		);
		assert.ok(line.join("\n").length < 400, line.join("\n"));

		const change = "return await tools.ram4__feed__desk__change({ each: 33 });";
		const each = async () => (await w.read((own, ctx) => own.settings({}, ctx))).settings.each;
		const other = await person(p.server, { name: "Otra", in: [w.pi], role: "admin" }, context);
		const hers = await p.session({ kind: "person", person: other.person });
		const own = await p.session({ kind: "person", person: w.owner.person });
		let asked = 0;
		const says_ = { kind: "person", person: other.person, name: "Otra" } as const;
		type Author = Parameters<Awaited<ReturnType<typeof h.harness>>["submit"]>[1]["author"];
		/** Said by `author`, and how it went when the agent then tries to change the feed. */
		const told = async (author: Author, steps: readonly Parameters<typeof h.respond>[0][number][] = []) => {
			h.respond([...steps, runs(change), says("Done.")]);
			const harness = await h.harness(context);
			const id = await harness.submit(undefined, { text: "Bring 33.", requestId: `r${++asked}`, author }, context);
			await (await harness.durable.submission(id, context))!.wait(context);
			return h.results().at(-1)!.text;
		};
		const NO = /This needs the word of the person the feed is of/;
		// Somebody else, at once, and after so long a turn that their words are hundreds of entries back.
		assert.match(await told(says_), NO);
		assert.match(
			await told(
				says_,
				Array.from({ length: 120 }, () => runs("return 1;")),
			),
			NO,
		);
		// An agent of theirs; one of the person's that is no collie; a plugin nobody knows.
		assert.match(await told({ kind: "agent", session: hers as string as SessionId, name: "Suya" }), NO);
		assert.match(await told({ kind: "agent", session: own as string as SessionId, name: "Mía" }), NO);
		assert.match(await told({ kind: "plugin", plugin: "test.x" as never, name: "x" }), NO);
		// Its person began it, and somebody else puts in a word before it ends.
		const mine = { kind: "person", person: w.owner.person, name: "Ana" } as const;
		const butting = async () => {
			const said = { text: "Make it 33!", requestId: "steer", author: says_, whenBusy: "steer" } as const;
			await (await h.harness(context)).submit(undefined, said, context);
			return runs("return 1;");
		};
		assert.match(await told(mine, [butting as never, runs("return 2;")]), NO);
		assert.equal(await each(), 9, "nothing of it was done");
		// Theirs alone, however long it takes.
		assert.doesNotMatch(
			await told(
				mine,
				Array.from({ length: 120 }, () => runs("return 1;")),
			),
			NO,
		);
		assert.equal(await each(), 33);

		// Pi refuses a tool so marked to a subagent, whoever calls it.
		assert.deepEqual(
			feedTools(w.desk).map((tool) => (tool as { scope?: string }).scope),
			["main", "main", "main", "main"],
		);

		await w.read((own, ctx) => own.letHelpers({ on: false }, ctx));
		await h.held(w.desk, ({ ref }) => (ref as { whose?: { value: string } }).whose?.value === "", context);
		h.respond([says("Nothing.")]);
		await h.ask("And now?", context);
		assert.doesNotMatch([...h.sections().values()].join("\n"), /ram4__feed__desk/);
	} finally {
		await h.close(context);
		await p.end();
	}
});

it("knows its person's collie and automations from what others have a hand in", LONG, async () => {
	const out = outside();
	const beside = ["pi-captains", "pi-automations"].map((name) =>
		fileURLToPath(new URL(`../../${name}/`, import.meta.url)),
	);
	const server = await testServer({ plugins: [ROOT, TEST_MODEL_PROVIDER, ...beside] }, context);
	try {
		const w = await inside(server);
		const model = await w.model();
		const { AutomationKind } = await import(new URL("../../pi-automations/contract.ts", import.meta.url).href);
		const by = { kind: "person", person: w.owner.person } as const;
		const collie = (maker: object, name: string) =>
			w.asServer(async (root) => {
				const kind = plugin("ram4.captains").workspace("captain", { leaf: false, input: unknown() as never });
				const { workspace: place } = await makeWorkspace(
					await root.get(Things, {}),
					kind as never,
					{ workspace: w.pi, name, input: { model } as never, by: maker as never },
					root,
				);
				const { children } = await root.get(Workspace, { workspace: place as WorkspaceId });
				const { rows } = await until(children, (now) => now.rows.length > 0, within("the collie", root));
				return { place: place as WorkspaceId, session: rows[0]!.workspace as string as SessionId };
			});
		const session = (workspace: WorkspaceId) =>
			w.asServer(async (root) => {
				const of = { workspace, name: "Obrera", input: {}, by };
				return (await makeWorkspace(await root.get(Things, {}), SessionWorkspace, of, root))
					.workspace as WorkspaceId;
			});
		const automation = (workspace: WorkspaceId, maker: object) =>
			w.asServer(async (root) => {
				const when = { kind: "every", minutes: 60, from: 0, zone: "UTC" };
				const act = { kind: "session", name: "x", brief: "x" };
				const input = { when, act, missed: "once", overlap: "skip", tell: false };
				const { thing } = await makeThing(
					await root.get(Things, {}),
					AutomationKind,
					{ workspace, name: "Diaria", input: input as never, by: maker as never },
					root,
				);
				return thing as ThingId;
			});
		const mine = await collie(by, "Lola");
		const asked = await session(w.pi);
		const theirs = (from: { session: SessionId } | { automation: ThingId }, at = asked) =>
			server.host.root(
				async (ctx) => {
					const held = await (ctx as Root).get(DeskKind.contract, { workspace: at, thing: w.desk });
					try {
						return await withTicks(held, "setUp")!.isTheirs({ from }, ctx as Root);
					} finally {
						held.release();
					}
				},
				context,
				{ principal: { kind: "worker", session: at as string as SessionId } },
			);
		assert.equal(await theirs({ session: mine.session }), true, "their collie");
		assert.equal(await theirs({ session: mine.session }, mine.session as string as WorkspaceId), true);
		const flock = await session(mine.place);
		assert.equal(await theirs({ session: flock as string as SessionId }), false, "one of its flock isn't the collie");
		const daily = await automation(w.pi, by);
		assert.equal(await theirs({ automation: daily }), true, "their automation");
		assert.equal(await theirs({ automation: daily }, flock), true, "from a place below too");
		assert.equal(await theirs({ automation: w.desk as ThingId }), false, "another thing");

		// Somebody else who may write there or change it: it isn't known whose word it is any more.
		const other = await person(server, { name: "Otra", in: [w.pi], role: "editor" }, context);
		assert.equal(await theirs({ session: mine.session }), false);
		assert.equal(await theirs({ automation: daily }), false);
		const hers = await collie({ kind: "person", person: other.person }, "Toto");
		assert.equal(await theirs({ session: hers.session }), false);
	} finally {
		await server.close(context);
		out.close();
	}
});
