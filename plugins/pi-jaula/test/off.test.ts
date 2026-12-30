// The ways out: a machine turned off, and on again before everybody left; what can't be given back; and the whole plugin
// turned off in Plugins. And what a session breaks by accident, seen from Pi. Nobody may be left stuck, or let out.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { cp } from "node:fs/promises";
import { join } from "node:path";
import { after, before, it } from "node:test";
import {
	BACKGROUND_CONTEXT as context,
	type SessionId,
	type ThingId,
	Workspace,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { ControlPlugins } from "@earendil-works/pi-roam/v1/control";
import { testServer } from "@earendil-works/pi-roam/v1/testing";
import { bash, eventually, HOME, madeUp, pause, read, SCRATCH, SKIP, script, type World, world } from "./world.ts";

const options = { skip: SKIP };
let w: World;
let box: string;
before(async () => {
	if (SKIP !== false) return;
	// Installed as a person does, so that it can be turned off as a person does.
	w = await world([], async ([own, ...others]) => {
		const t = await testServer({ plugins: others, idleMs: 300_000 }, context);
		await cp(own!, join(t.userRoot, "pi-jaula"), { recursive: true });
		await t.apply(context);
		return t;
	});
	await flip(true);
	box = await w.box("taller");
});
after(() => w?.close());

const flip = async (on: boolean) => {
	await w.as(w.owner, async (ctx) =>
		(await ctx.get(ControlPlugins, {})).switch({ plugins: ["ram4.jaula" as never], on }, ctx),
	);
	if (on) await eventually("the plugin is on", () => w.view().then(Boolean, () => false));
};
const git = (...args: string[]) =>
	execFileSync("git", args, { encoding: "utf8", env: { ...process.env, HOME: madeUp(HOME) } });
/** A session that says each time that it worked, and tries to leave its folder. */
const worker = (name: string) =>
	w.session(
		name,
		box,
		[1, 2, 3, 4, 5, 6, 7].flatMap((i) => [bash(`echo ${i} >> n; touch ~/suelta-${name}-${i}`), "ok"]),
	);
const lines = (name: string) => read(join(SCRATCH, name, "n")).split("\n").length - 1;
const isLoose = async (s: SessionId) =>
	(await w.cageOf(s)) === undefined && (await w.location(s))?.machine === box && (await w.may(s, box));
const works = async (s: SessionId, name: string, loose: boolean) => {
	const turn = lines(name) + 1;
	await w.turn(s);
	assert.equal(lines(name), turn, `${name} doesn't work`);
	assert.equal(existsSync(join(HOME, `suelta-${name}-${turn}`)), loose, `${name}, turn ${turn}`);
};

it("off, on again before everybody left, and off: nobody is stuck, however fast", options, async () => {
	for (const wait of [0, 700, 1_500]) {
		const name = `vaiven-${wait}`;
		const s = await worker(name);
		await w.turnOn(box);
		await works(s, name, false);
		await w.turnOn(box, false);
		await pause(wait);
		await w.turnOn(box);
		await works(s, name, false);
		assert.equal(await w.may(s, box), false);
		await w.turnOn(box, false);
		await eventually(`it is out (${wait})`, () => isLoose(s), 20_000);
		await works(s, name, true);
	}
	assert.equal((await w.view()).machines.find(({ machine }) => (machine as string) === box)?.sessions, 0);
});

it("gives back what it can, though another machine that was closed is gone", options, async () => {
	const other = await w.box("otra");
	const [s, t] = [await worker("una"), await worker("dos")];
	await w.turnOn(box);
	await works(s, "una", false);
	await works(t, "dos", false);
	await w.as(w.owner, async (ctx) =>
		withTicks(await ctx.get(Workspace, { workspace: w.pi }), "move")!.removeThing({ thing: other as ThingId }, ctx),
	);
	await w.turnOn(box, false);
	await eventually("both are out", async () => (await isLoose(s)) && (await isLoose(t)), 20_000);
	await works(s, "una", true);
	await works(t, "dos", true);
	assert.equal(await w.may(s, w.device), true);
});

it(
	"the whole plugin is turned off with a machine on: its sessions work, and are shut in once it is back",
	options,
	async () => {
		const s = await worker("plugin");
		await w.turnOn(box);
		await works(s, "plugin", false);
		await flip(false);
		await eventually("it is out", () => isLoose(s), 20_000);
		await works(s, "plugin", true);
		const late = await worker("nueva");
		await works(late, "nueva", true);
		await flip(true);
		for (const [each, name] of [
			[s, "plugin"],
			[late, "nueva"],
		] as const) {
			await eventually(
				`${name} is in`,
				async () => (await w.location(each))?.machine === (await w.cageOf(each)),
				30_000,
			);
			await works(each, name, false);
			assert.equal(await w.may(each, box), false);
		}
		await w.turnOn(box, false);
		await eventually("both are out", async () => (await isLoose(s)) && (await isLoose(late)), 20_000);
		await works(s, "plugin", true);
	},
);

it(
	"rm -rf of the home folder leaves the repository behind a worktree whole; emptied by its other path, it is told, and put back when a person says so",
	options,
	async () => {
		await w.turnOn(box);
		const repo = madeUp(join(HOME, "tienda"));
		git("init", "-q", repo);
		writeFileSync(join(repo, "a"), "a\n");
		git("-C", repo, "add", "a");
		git("-C", repo, "commit", "-qm", "sin subir");
		const at = madeUp(join(SCRATCH, "sola"));
		git("-C", repo, "worktree", "add", "-q", "-b", "sola", at);
		const s = await w.session("sola", box, [
			bash("echo b > b; git add b; git commit -qm suyo"),
			"ok",
			bash('test -n "$HOME" && rm -rf "$HOME"'),
			"ok",
			bash("git checkout -q . && git log --oneline | wc -l > cuantos"),
			"ok",
			bash("rm -rf /run/jaula/repo"),
			"ok",
		]);
		await w.turn(s);
		const refs = git("-C", repo, "for-each-ref");
		await w.turn(s);
		assert.equal(existsSync(join(at, "b")), false);
		assert.equal(git("-C", repo, "for-each-ref"), refs);
		git("-C", repo, "fsck", "--strict");
		await w.turn(s);
		assert.equal(read(join(at, "cuantos")).trim(), "2");
		await pause(11_000);
		await w.turn(s);
		// The only session, and nobody touches it again: it is told, and nothing else is done.
		await eventually("it is told", async () => (await w.view()).emptied.length === 1, 30_000);
		const [found] = (await w.view()).emptied;
		assert.deepEqual([found?.repo, found?.name], [join(repo, ".git"), "sola"]);
		await pause(6_000);
		assert.equal(existsSync(join(repo, ".git/refs")), false);
		await assert.rejects(
			w.jaula((edit, ctx) => edit.restore({ machine: found!.machine, copy: found!.copy }, ctx), {
				kind: "worker",
				session: s,
			}),
		);
		await w.jaula((edit, ctx) => edit.restore({ machine: found!.machine, copy: found!.copy }, ctx));
		assert.deepEqual([(await w.view()).emptied, (await w.view()).log[0]?.act], [[], "mended"]);
		assert.equal(git("-C", repo, "for-each-ref"), refs);
		git("-C", repo, "fsck", "--strict");
		assert.equal(git("-C", at, "log", "--format=%s"), "suyo\nsin subir\n");
		await w.turnOn(box, false);
	},
);

/** Every byte of what a repository goes by. */
const bytesOf = (repo: string): Record<string, string> => {
	const all: Record<string, string> = {};
	const walk = (at: string) => {
		if (!existsSync(at)) return;
		if (statSync(at).isDirectory()) for (const name of readdirSync(at)) walk(join(at, name));
		else all[at] = readFileSync(at, "base64");
	};
	for (const part of ["HEAD", "config", "packed-refs", "refs", "logs", "worktrees"]) walk(join(repo, ".git", part));
	return all;
};
const removeSession = (session: SessionId) =>
	w.as(w.owner, async (ctx) =>
		withTicks(await ctx.get(Workspace, { workspace: w.pi }), "move")!.removeWorkspace(
			{ workspace: session as never },
			ctx,
		),
	);

for (const [how, packs, out] of [
	["its session deleted", true, removeSession],
	["its session deleted", false, removeSession],
	["the machine turned off", true, () => w.turnOn(box, false)],
] as const)
	it(
		`a finished task cleaned up${packs ? ", with git gc" : ""}, and ${how}: the repository stays byte by byte`,
		options,
		async () => {
			await w.turnOn(box);
			const name = `tarea-${how.length}-${packs}`;
			const repo = madeUp(join(HOME, `repo-${name}`));
			const commit = (text: string) => {
				writeFileSync(join(repo, "a"), text);
				git("-C", repo, "add", "a");
				git("-C", repo, "commit", "-qm", text);
			};
			git("init", "-q", repo);
			commit("base");
			git("-C", repo, "branch", "de-la-persona");
			const at = madeUp(join(SCRATCH, name));
			git("-C", repo, "worktree", "add", "-q", "-b", name, at);
			const s = await w.session(
				name,
				box,
				[bash("echo b > b; git add b; git commit -qm trabajo"), "ok", bash("true"), "ok"],
				at,
			);
			await w.turn(s);
			// Its copy is made once it is quiet.
			await pause(12_000);
			git("-C", repo, "merge", "-q", "--no-ff", "-m", "merge", name);
			commit("persona 1");
			commit("persona 2");
			if (packs) git("-C", repo, "gc", "-q");
			git("-C", repo, "worktree", "remove", "--force", at);
			git("-C", repo, "branch", "-q", "-D", name, "de-la-persona");
			const before = bytesOf(repo);
			await w.turn(s);
			await pause(12_000);
			assert.deepEqual(bytesOf(repo), before, "while it works");
			await out(s);
			await pause(8_000);
			assert.deepEqual(bytesOf(repo), before);
			assert.equal(git("-C", repo, "log", "--format=%s", "-3"), "persona 2\npersona 1\nmerge\n");
			assert.equal(git("-C", repo, "status", "--short"), "");
			assert.deepEqual((await w.view()).emptied, []);
		},
	);

it("made anew many times while its agent works, it is never told as one that can't be made", options, async () => {
	await w.turnOn(box);
	const s = await w.session("rehecha", box, [
		bash("echo 1"),
		"ok",
		...Array.from({ length: 12 }, (_, i) => bash(`echo ${i}; sleep 0.1`)),
		"ok",
	]);
	await w.turn(s);
	await w.say(s);
	const seen = new Set<string>();
	for (let i = 0; i < 12; i++) {
		await w.allow(s, `${4_000 + i}`, "port");
		seen.add((await w.now(s)).trouble.why);
		await pause(120);
		seen.add((await w.now(s)).trouble.why);
	}
	await w.idle(s);
	assert.deepEqual([...seen], [""]);
});

it("says at once what can't be opened, and counts whose cage couldn't be made", options, async () => {
	await w.turnOn(box);
	const s = await w.session("pide", box, [
		script(
			'return await tools.ask_to_open({ what: "/no/hay/nada", mode: "read", why: "x" }).catch((error) => tools.write({ path: "dijo", content: String(error) }))',
		),
		"ok",
	]);
	await w.turn(s);
	assert.match(read(join(SCRATCH, "pide/dijo")), /\/no\/hay\/nada/);
	await assert.rejects(w.allow(s, "proyecto", "read"), /full path/);
	await w.allow(s, join(HOME, "proyecto"), "read", "machine");
	assert.deepEqual(
		[(await w.view()).log[0]?.name, (await w.view()).log[0]?.what.endsWith("(machine)")],
		["taller", true],
	);
	const before = (await w.view()).machines.find(({ machine }) => (machine as string) === box)!.sessions;
	assert.ok(before > 0);
	const broken = await w.session("rota", box, [bash("touch ~/suelta-rota"), "ok"]);
	const { rmSync } = await import("node:fs");
	rmSync(madeUp(join(SCRATCH, "rota")), { recursive: true });
	await w.turn(broken);
	const view = await w.view();
	// The one without a cage isn't counted as shut in.
	const inside = view.machines.find(({ machine }) => (machine as string) === box)!.sessions;
	assert.equal(inside, before);
	assert.deepEqual(
		view.troubled.map(({ name, trouble }) => [name, trouble.why]),
		[["rota", "folder"]],
	);
	assert.equal(existsSync(join(HOME, "suelta-rota")), false);
});
