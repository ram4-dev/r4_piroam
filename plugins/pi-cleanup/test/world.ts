// A Pi of its own, in folders of its own, with sessions whose folders are made up; and a keeper of its folders whose
// clock and GitHub the test sets. The plugin runs from a copy, as a plugin never lies beside Pi's own package.
import { readFileSync, writeFileSync } from "node:fs";
import { cp } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	idOf,
	type PiRoamPrincipal,
	type SessionId,
	sessionOf,
	ThingsList,
	until,
	Workspace,
	type WorkspaceId,
	withCancel,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { makeWorkspace, ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { MachineConnections, type MachineHost, type MachineKeep } from "@earendil-works/pi-roam/v1/server/environments";
import { AgentKind, SessionPresence, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	ids,
	owner as machineOwner,
	type PagePerson,
	person,
	TEST_MODEL_PROVIDER,
	type TestServer,
	testModelProvider,
	testServer,
} from "@earendil-works/pi-roam/v1/testing";
import { Folders } from "../contract.ts";
import type { Ask } from "../github.ts";
import { Keeper } from "../keeper.ts";
import { Store } from "../store.ts";
import { fakeGithub } from "./fake-github.ts";
import { box } from "./repos.ts";

export const ROOT = fileURLToPath(new URL("../", import.meta.url));
type Root = Ctx<PiRoamPrincipal>;
export const DAY = 24 * 60 * 60_000;

/** Copies the plugin without what is installed or tested in it. */
export const copyPlugin = (to: string) =>
	cp(ROOT, to, {
		recursive: true,
		filter: (path) => !["node_modules", "test", "docs"].includes(relative(ROOT, path).split(sep)[0]!),
	});

/** What a test does in `server`, as its owner. */
export async function over(server: TestServer, owner: PagePerson) {
	let t = server;
	const by = { kind: "person", person: owner.person } as const;
	const asServer = <A>(fn: (ctx: Root) => Promise<A>): Promise<A> => t.host.root(fn, context) as Promise<A>;
	const as = <A>(principal: PiRoamPrincipal, fn: (ctx: Root) => Promise<A>): Promise<A> =>
		t.host.root(fn, context, { principal }) as Promise<A>;
	const pi = await asServer(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx));
	const make = (kind: object, workspace: WorkspaceId, name: string, input: object) =>
		asServer(
			async (ctx) =>
				(
					await makeWorkspace(
						await ctx.get(Things, {}),
						kind as never,
						{ workspace, name, input, by } as never,
						ctx,
					)
				).workspace,
		);
	const agentOf = async (session: SessionId, ctx: Root) => {
		const { list } = await ctx.get(ThingsList, { workspace: session, kind: AgentKind.name, from: "here" });
		const { rows } = await until(list, (all) => all.rows.length > 0, ctx);
		return ctx.get(AgentKind.contract, { workspace: session, thing: idOf(AgentKind, rows[0]!)! });
	};
	const w = {
		...{ pi, owner, as, asServer },
		server: () => t,
		restart: async () => {
			t = await t.restart(context);
		},
		project: (name: string, folder: string) => make(Project, pi, name, { folder }),
		/** A session in a scratch folder of its own, or in the folder of the place it is in. */
		session: async (name: string, workspace: WorkspaceId = pi): Promise<SessionId> =>
			sessionOf(await make(SessionWorkspace, workspace, name, workspace === pi ? { location: null } : {})),
		folderOf: (session: SessionId): Promise<string> =>
			asServer(
				async (ctx) => (await until((await agentOf(session, ctx)).location, (at) => at !== null, ctx))!.folder,
			),
		rename: (session: SessionId, name: string) =>
			as(owner, async (ctx) =>
				withTicks(await ctx.get(Workspace, { workspace: session }), "rename")!.setName({ name }, ctx),
			),
		moveTo: (session: SessionId, to: WorkspaceId, from: WorkspaceId = pi) =>
			as(owner, async (ctx) =>
				withTicks(await ctx.get(Workspace, { workspace: from }), "move")!.moveWorkspace(
					{ workspace: session, to },
					ctx,
				),
			),
		/** Chooses another model for its agents. */
		remodel: async (session: SessionId) => {
			const provider = await testModelProvider(
				t,
				{ workspace: pi, by: owner, script: ["ok"], name: "Otro" },
				context,
			);
			const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
			await as(owner, async (ctx) => withTicks(await agentOf(session, ctx), "configure")!.setModel({ model }, ctx));
		},
		/** The owner's page shows `session` while `fn` runs. */
		opened: <A>(session: SessionId, fn: () => Promise<A>): Promise<A> =>
			as(owner, async (ctx) => {
				const here = await ctx.get(SessionPresence, { session });
				await until(here.count, (count) => count > 0, ctx);
				return fn();
			}),
		move: (session: SessionId, folder: string) =>
			as(owner, async (ctx) => {
				const agent = await agentOf(session, ctx);
				const machine = agent.location.value!.machine;
				await withTicks(agent, "configure")!.moveLocation({ location: { machine, folder: folder as never } }, ctx);
			}),
		/** Gives `session` a subagent that works in `folder`, as its own agents do. */
		subagent: (session: SessionId, folder: string) =>
			as({ kind: "worker", session } as never, async (ctx) => {
				const agent = await agentOf(session, ctx);
				const { machine } = agent.location.value!;
				const input = {
					conversation: "77" as never,
					name: "Ayudante",
					location: { machine, folder: folder as never },
				};
				await withTicks(agent, "spawn")!.addAgent(input, ctx);
			}),
		archive: async (session: SessionId, archived = true, from: WorkspaceId = pi) => {
			// Pi refuses while a session just made is still being set up.
			for (let tries = 0; ; tries++) {
				try {
					return await as(owner, async (ctx) =>
						withTicks(await ctx.get(Workspace, { workspace: from }), "move")!.archiveWorkspace(
							{ workspace: session, archived },
							ctx,
						),
					);
				} catch (error) {
					if (tries > 50 || !String(error).includes("still being")) throw error;
					await pause(100);
				}
			}
		},
		/** Takes a session out of the test's own Pi for good; its folder stays. */
		remove: async (session: SessionId) => {
			await w.archive(session);
			await as(owner, async (ctx) =>
				withTicks(await ctx.get(Workspace, { workspace: pi }), "move")!.removeWorkspace(
					{ workspace: session },
					ctx,
				),
			);
		},
		notes: () => asServer(async (ctx) => (await (await ctx.get(Store, {})).all({}, ctx)).notes),
		noted: (session: SessionId) =>
			eventually("the session is noted", async () => (await w.notes()).some((note) => note.session === session)),
		/** What `who` is told by the page's own object. */
		page: (who: PiRoamPrincipal) =>
			as(who, async (ctx) => until((await ctx.get(Folders, {})).view, ({ ready }) => ready, ctx)),
		person: (name: string) => person(t, { name, in: [pi], role: "admin" }, context),
		/** A keeper `ahead` of the clock, until `done`. */
		keeper: async <A>(
			{ ahead = 0, ask = fakeGithub({}), machines, now = Date.now, pace = {}, cut }: KeeperHow,
			done: (keeper: Keeper) => Promise<A>,
		): Promise<A> => {
			const runtime = (await t.host.registry(ServerRuntime, context)).value;
			const real = await t.host.registry(MachineConnections, context);
			await eventually("the machines", () => real.value !== undefined);
			const quiet = quietly(() => real.value!);
			const keeper = new Keeper({
				runtime: () =>
					({
						host: {
							root: (fn: (ctx: Root) => unknown, ...rest: [never, never]) =>
								runtime.host.root((ctx) => fn(cutting(ctx, cut)) as never, ...rest),
						},
					}) as never,
				machines: () => machines?.(quiet) ?? quiet,
				ask,
				now: () => now() + ahead,
				pace: {
					roundMs: 300,
					togetherMs: 20,
					tickMs: 200,
					saidMs: 20,
					listMs: 200,
					placeMs: 300,
					restMs: 1,
					...pace,
				},
			});
			const { context: own, cancel } = withCancel(context);
			const running = t.host.root((root) => keeper.run(cutting(root as Root, cut)), own).catch(() => undefined);
			try {
				await eventually("the first round", () => keeper.view.ready);
				return await done(keeper);
			} finally {
				cancel();
				await running;
			}
		},
	};
	return w;
}
/** The machine as it is, but for the programs that let nobody look at them: which there are is no part of any case. */
function quietly(real: () => MachineKeep): MachineKeep {
	const hosts = new WeakMap<MachineHost, MachineHost>();
	return {
		status: (machine) => real().status(machine),
		reach: async (...args) => {
			const host = await real().reach(...args);
			if (host === undefined) return undefined;
			const exec: MachineHost["env"]["exec"] = async (command, options, own) => {
				let output = "";
				const onOutput = (text: string, _own: unknown, { stream }: { stream: string }) => {
					if (stream === "stdout") output += text;
				};
				const ran = await host.env.exec(command, { ...options, onOutput }, own);
				options?.onOutput?.(output.replace(/^unseen\t.*\n/gm, ""), own, { stream: "stdout" });
				return ran;
			};
			const seen = hosts.get(host) ?? { ...host, env: { exec } as MachineHost["env"] };
			hosts.set(host, seen);
			return seen;
		},
	};
}

/** What of Pi can't be read now, by the contract's name and what it is asked for, and how it goes: it fails, or never answers. */
export type Cut = (contract: string, params: Readonly<Record<string, unknown>>) => "fails" | "hangs" | undefined;
function cutting<C extends { get: unknown }>(ctx: C, cut: Cut | undefined): C {
	if (cut === undefined) return ctx;
	const get = (ctx.get as (...args: unknown[]) => Promise<unknown>).bind(ctx);
	Object.defineProperty(ctx, "get", {
		configurable: true,
		value: (contract: { name: string }, params: Record<string, unknown>, ...rest: unknown[]) => {
			const how = cut(contract.name, params);
			if (how === "fails") return Promise.reject(new Error(`${contract.name} is cut`));
			return how === "hangs" ? new Promise(() => {}) : get(contract, params, ...rest);
		},
	});
	return ctx;
}
type KeeperHow = {
	cut?: Cut;
	pace?: { askMs?: number; idleMs?: number; perHour?: number; restMs?: number };
	now?: () => number;
	ahead?: number;
	ask?: Ask;
	machines?: (real: MachineKeep) => MachineKeep;
};

/** `alone`: the plugin's own keeper does nothing, so that the only clock is the test's. */
export async function world({ alone = false } = {}) {
	const { at, close } = await box();
	const own = join(at, "p", "pi-cleanup");
	await copyPlugin(own);
	if (alone) {
		const text = readFileSync(join(own, "server.ts"), "utf8");
		const without = text.replace("mine.run(root)", "Promise.resolve()");
		if (without === text) throw new Error("the plugin's keeper still runs");
		writeFileSync(join(own, "server.ts"), without);
	}
	const t = await testServer({ plugins: [own, TEST_MODEL_PROVIDER], idleMs: 300_000 }, context);
	const w = await over(t, await machineOwner(t, context));
	return {
		...w,
		at,
		close: async () => {
			await w.server().close(context);
			await close();
		},
	};
}
export type World = Awaited<ReturnType<typeof world>>;

export const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
export async function eventually(what: string, ready: () => unknown, ms = 40_000): Promise<void> {
	const end = Date.now() + ms;
	while (!(await ready())) {
		if (Date.now() > end) throw new Error(`not yet: ${what}`);
		await pause(50);
	}
}
export const rowOf = (keeper: Keeper, session: SessionId) =>
	keeper.view.rows.find((row) => row.session === session && row.state !== "soon");
