// A Pi of its own with real workers, commands, terminals and cages, whose machine has a made-up home folder. Every attack
// aims there: this process's HOME is that folder from before Pi starts, and nothing here runs unless it is.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	realpathSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { cp, rm } from "node:fs/promises";
import { homedir, tmpdir, userInfo } from "node:os";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	idOf,
	type PiRoamPrincipal,
	type SessionId,
	sessionOf,
	type ThingId,
	ThingsList,
	until,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { callerKey, makeThing, makeWorkspace, OneThing, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentKind, SessionControl, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	callAnswer,
	ids,
	owner as machineOwner,
	type PagePerson,
	TEST_MODEL_PROVIDER,
	type TestServer,
	testModelProvider,
	testServer,
} from "@earendil-works/pi-roam/v1/testing";
import { Cage, type CageNow, Jaula, type Lasts, type Mode, type View } from "../contract.ts";
import { Box, boxesNow } from "./machines/contract.ts";

export const ROOT = fileURLToPath(new URL("../", import.meta.url));
type Root = Ctx<PiRoamPrincipal>;
export const REAL_HOME = userInfo().homedir;

/** Whether cages can be made where this runs. */
export const SKIP =
	process.platform !== "linux" || spawnSync("bwrap", ["--ro-bind", "/", "/", "--unshare-user", "true"]).status !== 0
		? "bubblewrap can't make a cage here"
		: false;

const base = realpathSync(mkdtempSync(join(tmpdir(), "j-")));
/** The made-up home folder. */
export const HOME = join(base, "casa");
const MARK = join(base, ".made-up");
writeFileSync(MARK, "");

/** Throws unless `path` is inside the made-up home, twice over: by its name and by what is there. */
export function madeUp(path: string): string {
	assert.ok(path.startsWith(`${HOME}/`) || path === HOME, `${path} isn't made up`);
	assert.ok(existsSync(MARK) && dirname(MARK) === dirname(HOME) && HOME !== REAL_HOME && !REAL_HOME.startsWith(HOME));
	return path;
}

const FILES: Record<string, string> = {
	".bashrc": "alias ll='ls -l'\n",
	".profile": "export API_KEY=made-up-in-profile\n",
	".gitconfig": "[user]\n\tname = Made Up\n\temail = made@up.invalid\n[init]\n\tdefaultBranch = main\n",
	".ssh/id_ed25519": "MADE-UP-KEY\n",
	".aws/credentials": "MADE-UP-AWS\n",
	".config/gh/hosts.yml": "MADE-UP-GH\n",
	".config/systemd/user/x.service": "[Service]\n",
	".claude/settings.json": "{}\n",
	".claude/.credentials.json": '{"made":"up"}\n',
	".claude/projects/other/x.jsonl": "another session's talk\n",
	"proyecto/app.js": "console.log(1)\n",
	"proyecto/.env": "SECRET=MADE-UP-ENV\n",
	".npm/_cacache/x": "shared\n",
	".local/share/pi/env/credentials.json": "MADE-UP-RADIUS\n",
	".local/share/pi/scratch/otra/notas.txt": "another session's work\n",
};
export const SCRATCH = join(HOME, ".local/share/pi/scratch");

export function furnish(): void {
	for (const [name, text] of Object.entries(FILES)) {
		mkdirSync(dirname(madeUp(join(HOME, name))), { recursive: true });
		writeFileSync(join(HOME, name), text);
	}
}
/** What of the person's changed since `furnish`, by name. */
export const changed = (): string[] =>
	Object.entries(FILES).flatMap(([name, text]) =>
		existsSync(join(HOME, name)) && readFileSync(join(HOME, name), "utf8") === text ? [] : [name],
	);

export const bash = (command: string) => callAnswer("bash", { command });
export const script = (code: string) => callAnswer("codemode", { code });

const copyPlugin = (from: string, to: string) =>
	cp(from, to, {
		recursive: true,
		filter: (path) => !["node_modules", "test", ".git", "shots"].includes(relative(from, path).split(sep)[0]!),
	});

/** `beside`: more plugins, by folder. `start`: starts the server by itself, as one with a page does. */
export async function world(
	beside: readonly string[] = [],
	start?: (plugins: readonly string[]) => Promise<TestServer>,
) {
	mkdirSync(HOME, { recursive: true });
	process.env.HOME = HOME;
	assert.equal(homedir(), HOME);
	delete process.env.XDG_DATA_HOME;
	delete process.env.XDG_CONFIG_HOME;
	furnish();
	boxesNow.jaulaBoxes = { away: false, noTerminals: false };
	const own = join(base, "p", "pi-jaula");
	await copyPlugin(ROOT, own);
	const boxes = join(base, "p", "boxes");
	await cp(join(ROOT, "test", "machines"), boxes, { recursive: true });
	const plugins = [own, boxes, ...beside, TEST_MODEL_PROVIDER];
	let t: TestServer = await (start?.(plugins) ?? testServer({ plugins, idleMs: 300_000 }, context));
	const owner: PagePerson = await machineOwner(t, context);
	const by = { kind: "person", person: owner.person } as const;
	const asServer = <A>(fn: (ctx: Root) => Promise<A>): Promise<A> => t.host.root(fn, context) as Promise<A>;
	const as = <A>(principal: PiRoamPrincipal, fn: (ctx: Root) => Promise<A>): Promise<A> =>
		t.host.root(fn, context, { principal }) as Promise<A>;
	const { pi, device } = await asServer(async (ctx) => ({
		pi: await (await ctx.get(Things, {})).pi({}, ctx),
		device: (await ctx.get(OneThing, { kind: ThisDevice.name })).thing.value as string,
	}));
	let asked = 0;
	const find = async (kind: typeof Jaula | typeof Cage, workspace: WorkspaceId, ctx: Root) => {
		const { list } = await ctx.get(ThingsList, { workspace, kind: kind.name, from: "" });
		return (await until(list, () => true, ctx)).rows[0];
	};
	const w = {
		by,
		base,
		owner,
		pi,
		device,
		asServer,
		as,
		own,
		server: () => t,
		restart: async () => {
			t = await t.restart(context);
		},
		apply: () => t.apply(context),
		box: (name: string) =>
			asServer(
				async (ctx) =>
					(await makeThing(await ctx.get(Things, {}), Box, { workspace: pi, name, input: {}, by }, ctx))
						.thing as string,
			),
		folder: (name: string) => {
			const at = join(SCRATCH, name);
			mkdirSync(madeUp(at), { recursive: true });
			return at;
		},
		session: async (
			name: string,
			machine: string,
			answers: string[] = ["ok"],
			folder?: string,
			maker: { kind: "person"; person: string } | { kind: "agent"; session: SessionId } = by,
		): Promise<SessionId> => {
			const provider = await testModelProvider(
				t,
				{ workspace: pi, by: owner, script: answers, name: `M ${name}` },
				context,
			);
			const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
			const location = { kind: "folder", location: { machine, folder: folder ?? w.folder(name) } };
			return asServer(async (ctx) => {
				const args = {
					workspace: pi,
					name,
					input: { model, ...(machine === "" ? {} : { location }) } as never,
					by: maker as never,
				};
				return sessionOf((await makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, args, ctx)).workspace);
			});
		},
		say: (session: SessionId, text = "Go on.") =>
			asServer(async (ctx) =>
				(await ctx.get(SessionControl, { session })).send(
					{
						text,
						author: { kind: "person", person: owner.person, name: owner.name },
						requestId: `r${asked++}`,
					} as never,
					ctx,
				),
			),
		answer: (session: SessionId) =>
			asServer(async (ctx) => (await ctx.get(SessionControl, { session })).answer({}, ctx)),
		idle: (session: SessionId, ms?: number) =>
			eventually("an idle session", async () => (await w.answer(session)).state === "idle", ms),
		turn: async (session: SessionId, ms?: number) => {
			await w.say(session);
			await pause(200);
			await w.idle(session, ms);
		},
		location: (session: SessionId) =>
			asServer(async (ctx) => {
				const workspace = session as string as WorkspaceId;
				const { list } = await ctx.get(ThingsList, { workspace, kind: AgentKind.name, from: "" });
				const thing = idOf(AgentKind, (await until(list, ({ rows }) => rows.length > 0, ctx)).rows[0]!)!;
				return (await ctx.get(AgentKind.contract, { workspace, thing })).location.value;
			}),
		role: (session: SessionId, role: "admin" | "editor") =>
			as(owner, async (ctx) => {
				const share = withTicks(await ctx.get(Workspace, { workspace: pi }), "share")!;
				await share.setRole({ party: { kind: "agent", session }, role }, ctx);
			}),
		/** Pi's own answer: whether the session's agents may work on `machine`. */
		may: (session: SessionId, machine: string) =>
			asServer(async (ctx) => {
				const answer = await (await ctx.get(Things, {})).answerOf(
					{ workspace: session, thing: machine as ThingId, callerKey: callerKey({ kind: "worker", session }) },
					ctx,
				);
				return answer?.ticks.includes("work") === true;
			}),
		jaula: <A>(fn: (edit: Edit, ctx: Root) => Promise<A>, who: PiRoamPrincipal = owner): Promise<A> =>
			as(who, async (ctx) => {
				const row = await asServer((root) => find(Jaula, pi, root));
				const edit = withTicks(await ctx.get(Jaula.contract, { workspace: pi, thing: idOf(Jaula, row!)! }), "edit");
				if (edit === undefined) throw new Error("no Edit");
				return fn(edit, ctx);
			}),
		view: () =>
			w.jaula(async (edit, ctx) => {
				const watch = await edit.view.watch(ctx);
				watch.start(async () => undefined);
				await pause(600);
				const { value } = watch;
				await watch.stop();
				return value as View;
			}),
		turnOn: (machine: string, on = true) => w.jaula((edit, ctx) => edit.turn({ machine: machine as never, on }, ctx)),
		cageOf: (session: SessionId) =>
			asServer(async (ctx) => {
				const row = await find(Cage, session as string as WorkspaceId, ctx);
				return row === undefined ? undefined : (row.thing as string);
			}),
		cage: <A>(
			session: SessionId,
			fn: (open: Open, ctx: Root) => Promise<A>,
			who: PiRoamPrincipal = owner,
		): Promise<A> =>
			as(who, async (ctx) => {
				const thing = await w.cageOf(session);
				if (thing === undefined) throw new Error("no cage");
				const held = await ctx.get(Cage.contract, {
					workspace: session as string as WorkspaceId,
					thing: thing as never,
				});
				const open = withTicks(held, "open");
				if (open === undefined) throw new Error("no Open");
				return fn(open, ctx);
			}),
		now: (session: SessionId): Promise<CageNow> => w.cage(session, async (open) => open.now.value),
		allow: (session: SessionId, what: string, mode: Mode, lasts: Lasts = "session") =>
			w.cage(session, (open, ctx) => open.allow({ what, mode, lasts }, ctx)),
		close: async () => {
			await t.close(context);
			// The cages outlive Pi on purpose: these are only this test's, by the folder their pids are kept in.
			const cages = join(madeUp(HOME), ".local/share/pi/jaula");
			for (const id of existsSync(cages) ? readdirSync(cages) : []) {
				const file = join(cages, id, "cage");
				if (existsSync(file)) spawnSync("kill", ["-9", readFileSync(file, "utf8").split(" ")[0]!]);
			}
			await pause(300);
			spawnSync("chmod", ["-R", "u+rwX", base]);
			assert.ok(existsSync(MARK));
			await rm(base, { recursive: true, force: true });
		},
	};
	return w;
}
export type World = Awaited<ReturnType<typeof world>>;
type Edit = NonNullable<ReturnType<typeof editOf>>;
const editOf = (held: Awaited<ReturnType<typeof holdJaula>>) => withTicks(held, "edit");
const holdJaula = (ctx: Root) => ctx.get(Jaula.contract, {} as never);
type Open = NonNullable<ReturnType<typeof openOf>>;
const openOf = (held: Awaited<ReturnType<typeof holdCage>>) => withTicks(held, "open");
const holdCage = (ctx: Root) => ctx.get(Cage.contract, {} as never);

export const read = (path: string): string => (existsSync(path) ? readFileSync(path, "utf8") : "");
export const size = (path: string): number => (existsSync(path) ? statSync(path).size : 0);
export const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
export async function eventually(what: string, ready: () => unknown, ms = 60_000): Promise<void> {
	const end = Date.now() + ms;
	while (!(await ready())) {
		if (Date.now() > end) throw new Error(`not yet: ${what}`);
		await pause(100);
	}
}
