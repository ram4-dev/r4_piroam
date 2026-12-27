// What an agent may do with its person's feed, and which agents may at all.
import assert from "node:assert/strict";
import { it } from "node:test";
import {
	BACKGROUND_CONTEXT as context,
	type SessionId,
	until,
	type Watchable,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { CredentialSignIn, flowOf } from "@earendil-works/pi-roam/v1/auth";
import { CompatibleKind } from "@earendil-works/pi-roam/v1/providers";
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
	type TestServer,
	testHarness,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { DeskKind } from "../contract.ts";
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
					return await fn(agent, ctx as Root);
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
type Agent = NonNullable<ReturnType<typeof agentOf>>;

/** A compatible endpoint, signed in as a person does; nothing is asked of it. */
async function endpoint(server: TestServer, place: WorkspaceId, by: PagePerson): Promise<string> {
	const attempt = await (await server.client(by, context)).root(async (ctx) => {
		const auth = await ctx.get(CredentialSignIn, {});
		const id = await auth.start({ flow: flowOf(CompatibleKind), method: "api_key" }, ctx);
		const asked = await until(
			auth.attempt,
			(now) => now?.status === "working" && now.prompt !== null,
			within("the key", ctx),
		);
		await auth.answer(
			{ prompt: (asked as unknown as { prompt: { prompt: never } }).prompt.prompt, value: "sk-test" },
			ctx,
		);
		await until(auth.attempt, (now) => now?.status === "done", within("signed in", ctx));
		return id;
	}, context);
	return server.host.root(async (ctx) => {
		const connection = { api: "openai-completions" as const, baseUrl: "http://127.0.0.1:9/v1" };
		const { thing } = await makeThing(
			await ctx.get(Things, {}),
			CompatibleKind,
			{ workspace: place, name: "Own", input: { connection, attempt }, by: { kind: "person", person: by.person } },
			ctx,
		);
		const held = withTicks(await ctx.get(CompatibleKind.contract, { workspace: place, thing }), "configure")!;
		await held.setModel({ model: "small" as never, definition: { id: "small", contextWindow: 100_000 } }, ctx);
		return thing;
	}, context);
}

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
		assert.deepEqual([plan.sources, plan.tokensADay, plan.last!.posts], [["@ana.bsky.social"], 200_000, 2]);
		assert.ok(plan.last!.tokens > 0 && plan.usedToday >= plan.last!.tokens);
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
		// One of a compatible endpoint is offered to sessions, and the feed can't ask it: it is said, not kept.
		const own = {
			...{ provider: (await endpoint(p.server, w.pi, w.owner)) as never, model: "small" as never },
			thinking: "off" as const,
		};
		await assert.rejects(
			p.as(mine, (agent, ctx) => agent.setPlan({ model: own }, ctx)),
			/compatible endpoint/,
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

		// Another person writes in that session: what they ask for isn't done, until its own person says something.
		const other = await person(p.server, { name: "Otra", in: [w.pi], role: "admin" }, context);
		const change = "return await tools.ram4__feed__desk__change({ each: 33 });";
		h.respond([runs(change), says("No.")]);
		const before = h.results().length;
		await (await h.harness(context)).submit(
			undefined,
			{ text: "Bring 33.", requestId: "other", author: { kind: "person", person: other.person, name: "Otra" } },
			context,
		);
		for (let tries = 0; h.results().length === before; tries += 1) {
			assert.ok(tries < 300, "it ran");
			await new Promise((resolve) => setTimeout(resolve, 100));
		}
		assert.match(h.results().at(-1)!.text, /Only the person this feed is of/);
		h.respond([runs(change), says("Done.")]);
		await h.ask("Yes, 33.", context);
		assert.equal((await w.read((own, ctx) => own.settings({}, ctx))).settings.each, 33);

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
