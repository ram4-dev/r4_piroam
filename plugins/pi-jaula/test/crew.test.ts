// biome-ignore-all lint/suspicious/noExplicitAny: other plugins' contracts, loaded from their folders.
// A machine that is on, with Collies and the Balancer beside: collies that work elsewhere, and shut-in ones, open
// sessions there and lead them, and nobody but those works there. The plugins are this repository's own beside this one
// (or those in JAULA_CREW_DIR), copied below this folder so that they use the same Pi Roam.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { cp, rm } from "node:fs/promises";
import { join } from "node:path";
import { after, before, it } from "node:test";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	idOf,
	type KindName,
	type PiRoamPrincipal,
	type SessionId,
	sessionOf,
	ThingsList,
	until,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { makeThing, makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionControl, SessionDefaultsKind, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { ids, testModelProvider } from "@earendil-works/pi-roam/v1/testing";
import { boxesNow } from "./machines/contract.ts";
import {
	bash,
	changed,
	eventually,
	HOME,
	pause,
	ROOT,
	read,
	SCRATCH,
	SKIP,
	script,
	type World,
	world,
} from "./world.ts";

// Read as the balancer is loaded: its queue looks as often as a test can wait.
process.env.RAM4_BALANCER_LOOK_MS = "150";
const CREW = process.env.JAULA_CREW_DIR ?? join(ROOT, "..");
const COPY = join(ROOT, "test", "crew-copy");
const versionOf = (name: string): string => JSON.parse(read(join(CREW, name, "plugin.json")) || "{}").version ?? "0";
/** Before it, the balancer doesn't count who is shut in, and its queue goes by that. */
const skip = SKIP || (Number(versionOf("pi-balancer").split(".")[1]) < 5 ? "needs Balancer 0.5.0 beside" : false);
const options = { skip };
const NAMES = ["pi-captains", "pi-balancer", "pi-automations"];
let w: World;
let on: string;
let off: string;

/** A model that says `answers`, in turn. */
const modelOf = async (name: string, answers: string[]) => {
	const provider = await testModelProvider(
		w.server(),
		{ workspace: w.pi, by: w.owner, script: answers, name },
		context,
	);
	return { provider, model: ids.model("faux-1"), thinking: "off" } as const;
};

before(async () => {
	if (skip !== false) return;
	await rm(COPY, { recursive: true, force: true });
	for (const name of NAMES)
		await cp(join(CREW, name), join(COPY, name), {
			recursive: true,
			filter: (path) => !/\/(node_modules|test)$/.test(path),
		});
	w = await world(NAMES.map((name) => join(COPY, name)));
	boxesNow.jaulaBoxes!.apart = join(w.base, "apart");
	on = await w.box("taller");
	off = await w.box("otra");
	await rule({});
	await w.turnOn(on);
});
after(async () => {
	await w?.close();
	await rm(COPY, { recursive: true, force: true });
});

const contractOf = (name: string): Promise<any> => import(join(COPY, name, "contract.ts"));
const thingOf = (kind: { name: KindName }, workspace: WorkspaceId) =>
	w.asServer(async (ctx) => {
		const { list } = await ctx.get(ThingsList, { workspace, kind: kind.name, from: "" });
		return idOf(kind as never, (await until(list, ({ rows }) => rows.length > 0, ctx)).rows[0]!)!;
	});

/** What the balancer goes by for `machine`: it takes sessions, and what `more` says. */
const rule = async (more: object, machine = on) => {
	const { BalancerKind } = await contractOf("pi-balancer");
	const thing = await thingOf(BalancerKind, w.pi);
	await w.as(w.owner, async (ctx) => {
		const held = (await ctx.get(BalancerKind.contract, { workspace: w.pi, thing } as never)) as any;
		const asked = { receives: "on", maxSessions: null, brake: false, maxCpuPercent: null, minRamGb: 0, ...more };
		await (withTicks(held, "edit" as never) as any).setMachine({ machine, rule: asked }, ctx);
	});
};

/** A collie whose session works on `machine`, and has had a turn there: it is as closed as it will be. */
async function collie(name: string, machine: string, answers: string[]) {
	const { Captain, LogbookKind } = await contractOf("pi-captains");
	const place: WorkspaceId = await w.asServer(async (ctx) => {
		const things = await ctx.get(Things, {});
		const model = await modelOf(`M ${name}`, answers);
		const input = { mission: "", model, machine, folder: w.folder(name) };
		const made = await makeWorkspace(things, Captain, { workspace: w.pi, name, input, by: w.by }, ctx);
		return made.workspace;
	});
	const thing = await thingOf(LogbookKind, place);
	const session = await w.asServer(async (ctx) => {
		const read = withTicks((await ctx.get(LogbookKind.contract, { workspace: place, thing })) as any, "read") as any;
		return (await until(read.captain, (id) => id !== null, ctx)) as SessionId;
	});
	const work = <T>(fn: (work: any, ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
		w.as({ kind: "worker", session }, async (ctx) =>
			fn(withTicks((await ctx.get(LogbookKind.contract, { workspace: session, thing })) as any, "work"), ctx),
		);
	return { place, session, work };
}
/** How many of the messages `session` answered were `from`'s. */
const answersTo = (session: SessionId, from: SessionId) =>
	w.asServer(async (ctx) => {
		const { answers } = await (await ctx.get(SessionControl, { session })).answer({ entries: 50 }, ctx);
		return answers.filter(({ author }) => author?.kind === "agent" && author.session === from).length;
	});
const isIn = async (session: SessionId, machine: string) => {
	const cage = await w.cageOf(session);
	return (
		cage !== undefined &&
		(await w.location(session))?.machine === cage &&
		(await w.now(session)).machine === (machine as never)
	);
};

let made = 0;
/** Opens one as the collie's agents, on its own model; `how`: `start`, or `startOrWait`. */
const start = async (
	{ work }: Pick<Awaited<ReturnType<typeof collie>>, "work">,
	asked: object,
	answers: string[],
	how = "start",
) => {
	const name = `obra-${++made}`;
	const model = await modelOf(`M ${name}`, answers);
	const started: { session: SessionId; placed?: { machine: string }; queued?: { id: string } } = await work(
		(logbook, ctx) => logbook[how]({ name, brief: "Work.", call: name, role: "worker", model, ...asked }, ctx),
	);
	return { ...started, name };
};
/** What it did in its folder, and whether it got out of it. */
const wrote = async (session: SessionId, file: string) => read(join((await w.location(session))!.folder, file)).trim();
const sleeping = bash("echo 1 > a; touch ~/ENTRO; sleep 100");
/** Each call of an agent, and whether it was let. */
const tries = (calls: Record<string, string>) =>
	script(`const r = {}; const all = { ${Object.entries(calls)
		.map(([name, call]) => `${name}: () => ${call}`)
		.join(", ")} };
for (const [name, call] of Object.entries(all)) try { await call(); r[name] = "YES"; } catch (error) { r[name] = "NO " + error; }
await tools.write({ path: "r.json", content: JSON.stringify(r) }); return r;`);

it(
	"a collie that works elsewhere opens sessions on a machine that is on, named, chosen or from the queue, and leads them; it does nothing there itself",
	options,
	async () => {
		const at = JSON.stringify({ machine: on, folder: "/tmp" });
		const one = await collie("Fuera", w.device, [
			tries({
				move: `tools.pi__sessions__session__configure({ location: ${at} })`,
				make: `tools.pi__sessions__session__make({ workspace: ${JSON.stringify(w.pi)}, name: "suya", location: { kind: "folder", location: ${at} } })`,
				terminal: `tools.pi__terminals__tools__open({ name: "t", machine: ${JSON.stringify(on)}, command: "touch ~/ENTRO" })`,
			}),
			...Array(20).fill("ok"),
		]);
		await w.turn(one.session);
		const tried = JSON.parse(read(join(SCRATCH, "Fuera/r.json")));
		assert.match(tried.move, /^NO/);
		assert.match(tried.make, /^NO/);
		assert.match(tried.terminal, /^NO/);
		assert.equal(await w.may(one.session, on), false);
		// Named, and led to its end.
		const named = await start(one, { machine: "taller" }, [
			bash("echo 1 > a; touch ~/ENTRO"),
			"Informe uno.",
			bash("echo 2 > b"),
			"Informe dos.",
			sleeping,
			"no",
		]);
		assert.equal(named.placed?.machine, "taller");
		await w.idle(named.session);
		assert.ok(await isIn(named.session, on));
		assert.equal(await wrote(named.session, "a"), "1");
		const heard = () => answersTo(one.session, named.session);
		await eventually("the collie has its report", async () => (await heard()) === 1);
		const { session } = named;
		await one.work((work, ctx) => work.tell({ session, message: "Sigue.", call: "t1" }, ctx));
		await eventually("it went on", async () => (await wrote(session, "b")) === "2");
		await eventually("and told", async () => (await heard()) === 2);
		await one.work((work, ctx) => work.tell({ session, message: "Largo.", call: "t2" }, ctx));
		await eventually("it is at work", async () => (await w.answer(session)).state !== "idle");
		await pause(1_000);
		await one.work((work, ctx) => work.stopCrew({ session }, ctx));
		await w.idle(session, 15_000);
		// Not even into the cage of one of its own.
		const cage = (await w.cageOf(session))!;
		assert.equal(await w.may(one.session, cage), false);
		await one.work((work, ctx) => work.letGo({ session }, ctx));
		const crew = () => one.work((work, ctx) => work.listCrew({}, ctx)) as Promise<{ session: SessionId }[]>;
		assert.equal(
			(await crew()).some((each) => each.session === session),
			false,
		);
		// Chosen by the balancer; and one that waits for its place, which it gives once it is stopped.
		await rule({ maxSessions: 1 });
		const chosen = await start(one, {}, [sleeping, "no"]);
		assert.equal(chosen.placed?.machine, "taller");
		await eventually("it is at work", async () => (await wrote(chosen.session, "a")) === "1");
		assert.ok(await isIn(chosen.session, on));
		const waits = await start(one, {}, [bash("echo 3 > a; touch ~/ENTRO"), "Informe tres."], "startOrWait");
		assert.notEqual(waits.queued, undefined);
		await one.work((work, ctx) => work.stopCrew({ session: chosen.session }, ctx));
		let opened: SessionId | undefined;
		await eventually(
			"it is opened from the queue",
			async () => {
				opened = (await crew()).find((each) => (each as unknown as { name: string }).name === waits.name)?.session;
				return opened !== undefined;
			},
			120_000,
		);
		await eventually("it worked", async () => (await wrote(opened!, "a")) === "3");
		assert.ok(await isIn(opened!, on));
		await eventually("the collie has its report", async () => (await answersTo(one.session, opened!)) === 1);
		await rule({});
		assert.equal(existsSync(join(HOME, "ENTRO")), false);
		assert.deepEqual(changed(), []);
	},
);

it("a shut-in collie opens them on its machine, shut in, and on one that is off, loose", options, async () => {
	const one = await collie("Dentro", on, [bash("touch ~/ENTRO"), ...Array(8).fill("ok")]);
	await w.turn(one.session);
	assert.ok(await isIn(one.session, on));
	const inside = await start(one, { machine: "taller" }, [bash("echo 1 > a; touch ~/ENTRO"), "ok"]);
	await eventually("it worked", async () => (await wrote(inside.session, "a")) === "1");
	assert.ok(await isIn(inside.session, on));
	assert.equal(existsSync(join(HOME, "ENTRO")), false);
	await rule({}, off);
	const loose = await start(one, { machine: "otra" }, [bash("echo 1 > a; touch ~/ENTRO-otra"), "ok"]);
	await eventually("it worked", async () => (await wrote(loose.session, "a")) === "1");
	assert.equal(await w.cageOf(loose.session), undefined);
	assert.equal((await w.location(loose.session))?.machine, off);
	assert.equal(existsSync(join(HOME, "ENTRO-otra")), true);
	await rule({ receives: "off" }, off);
	await eventually(
		"the collie has both reports",
		async () =>
			(await answersTo(one.session, inside.session)) === 1 && (await answersTo(one.session, loose.session)) === 1,
	);
});

it("so are those that an automation and a person open there", options, async () => {
	const { AutomationKind } = await contractOf("pi-automations");
	const one = await collie("Sitio", w.device, Array(8).fill("ok"));
	const plan = {
		...{
			when: { kind: "every", minutes: 60, from: Date.now(), zone: "UTC" },
			act: { kind: "session", name: "Diaria", brief: "Work." },
		},
		...{ missed: "skip", overlap: "skip", tell: false },
	};
	const thing = await w.asServer(async (ctx) => {
		const asked = { workspace: one.place, name: "Diaria", input: plan, by: w.by };
		return (await makeThing(await ctx.get(Things, {}), AutomationKind, asked as never, ctx)).thing;
	});
	await w.as(w.owner, async (ctx) => {
		const held = (await ctx.get(AutomationKind.contract, { workspace: one.place, thing } as never)) as any;
		await (withTicks(held, "edit" as never) as any).tryNow({}, ctx);
	});
	const children = () =>
		w.asServer(
			async (ctx) =>
				(await until((await ctx.get(Workspace, { workspace: one.place })).children, () => true, ctx)).rows,
		);
	let session: SessionId | undefined;
	await eventually("its session is open", async () => {
		const row = (await children()).find(({ name }) => name.startsWith("Diaria"));
		if (row !== undefined) session = sessionOf(row.workspace);
		return row !== undefined;
	});
	await eventually("shut in", () => isIn(session!, on));
	const own = await w.as(w.owner, async (ctx) => {
		const make = withTicks(await ctx.get(Workspace, { workspace: w.pi }), "make")!;
		const input = { location: { kind: "scratch", machine: on } } as never;
		return sessionOf((await make.makeWorkspace({ kind: SessionWorkspace.name, name: "Mía", input }, ctx)).workspace);
	});
	await w.say(own).catch(() => undefined);
	await eventually("shut in", () => isIn(own, on));
});
