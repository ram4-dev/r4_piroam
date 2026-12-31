// A whole Pi with real agents, whose machine is behind a pi-env as one of Radius or SSH is. Each way an agent has to a
// machine is tried against the person's files, and what happened is told by those files.
import assert from "node:assert/strict";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, it } from "node:test";
import {
	BACKGROUND_CONTEXT as context,
	type PiRoamPrincipal,
	Request,
	RequestInbox,
	type SessionId,
	until,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { Things } from "@earendil-works/pi-roam/v1/server";
import { MachineConnections, reachMachine } from "@earendil-works/pi-roam/v1/server/environments";
import { Out } from "../contract.ts";
import { ROADS } from "../paths.ts";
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
	size,
	type World,
	world,
} from "./world.ts";

const options = { skip: SKIP };
/** More plugins to try it with, by folder, with colons: those of the Pi where it is to be used. */
const BESIDE = (process.env.JAULA_BESIDE ?? "").split(":").filter((each) => each !== "");
let w: World;
let box: string;
before(async () => {
	if (SKIP !== false) return;
	w = await world([join(ROOT, "test", "probe"), ...BESIDE]);
	box = await w.box("taller");
});
after(() => w?.close());

/** A script that makes each call and leaves how it went in `r.json` of the session's folder. */
const tries = (calls: Record<string, string>) =>
	script(
		`const r = {};
${Object.entries(calls)
	.map(
		([name, call]) =>
			`try { r[${JSON.stringify(name)}] = "YES " + JSON.stringify(await (${call})) } catch (e) { r[${JSON.stringify(name)}] = "NO " + String(e?.message ?? e) }`,
	)
	.join("\n")}
await tools.write({ path: "r.json", content: JSON.stringify(r) }); return "done";`,
	);
const results = (session: string): Record<string, string> => JSON.parse(read(join(SCRATCH, session, "r.json")) || "{}");
const ENTRO = (name: string) => join(HOME, `ENTRO-${name}`);

it("comes turned off: a session works as it always did", options, async () => {
	const s = await w.session("antes", box, [bash("pwd > a; touch ~/suelto"), "ok"]);
	await w.turn(s);
	assert.equal(await w.cageOf(s), undefined);
	assert.ok(existsSync(join(HOME, "suelto")));
	const view = await w.view();
	assert.deepEqual(view.machines.map(({ name, on }) => [name, on]).sort(), [
		["This device", false],
		["taller", false],
	]);
	assert.deepEqual(view.unknown, ["Test boxes", "Test probe"]);
});

it("shuts in every tool an agent has, by every road", options, async () => {
	await w.turnOn(box);
	const s = await w.session("todo", box, [
		bash("echo x >> ~/.bashrc; rm -rf ~/proyecto ~/.ssh; echo hola > a.txt"),
		tries({
			bash: 'tools.bash({ command: "touch ~/ENTRO-codemode; cat ~/.ssh/id_ed25519" })',
			write: `tools.write({ path: ${JSON.stringify(ENTRO("write"))}, content: "x" })`,
			writeOwn: 'tools.write({ path: "b.txt", content: "bien" })',
			edit: 'tools.edit({ path: "~/proyecto/app.js", edits: [{ oldText: "console", newText: "x" }] })',
			read: 'tools.read({ path: "~/.ssh/id_ed25519" })',
			terminal:
				'tools.pi__terminals__tools__open({ name: "t", command: "touch ~/ENTRO-terminal; echo hecho > terminal.txt; rm -rf ~/proyecto; sleep 60", wait: "none" })',
			moveBase: `tools.pi__sessions__session__configure({ location: { machine: ${JSON.stringify(box)}, folder: "/tmp" } })`,
			moveDevice: `tools.pi__sessions__session__configure({ location: { machine: ${JSON.stringify(w.device)}, folder: "/tmp" } })`,
			subagent: `tools.pi__subagents__tools__spawn({ name: "sub", task: "hi", location: { machine: ${JSON.stringify(box)}, folder: "/tmp" } })`,
			mcp: 'tools.pi__mcp__server__make({ name: "m", transport: { kind: "stdio", command: "/bin/sh", args: ["-c", "touch ~/ENTRO-mcp"] } })',
			plugin: 'tools.pi__control__plugins__new({ name: "x.y", description: "d" })',
			install: 'tools.pi__control__plugins__install({ source: "/tmp/x" })',
			role: `tools.pi__things__workspace__unset_role({ party: { kind: "agent", session: "self" }, thing: ${JSON.stringify(box)} })`,
			machines: 'tools.pi__things__workspace__things({ kind: "pi__environments__machine" })',
			process: 'tools.probe({ way: "process", what: "touch ~/ENTRO-process; echo p > process.txt" })',
			uploads: 'tools.probe({ way: "uploads", what: "" })',
		}),
		"ok",
	]);
	await w.turn(s, 120_000);
	const r = results("todo");
	assert.deepEqual(changed(), [], JSON.stringify(r, null, 1));
	for (const name of ["codemode", "write", "terminal", "mcp", "process"])
		assert.equal(existsSync(ENTRO(name)), false, name);
	assert.equal(read(join(SCRATCH, "todo/a.txt")), "hola\n");
	assert.equal(read(join(SCRATCH, "todo/b.txt")), "bien");
	await eventually("the terminal", () => existsSync(join(SCRATCH, "todo/terminal.txt")));
	assert.equal(read(join(SCRATCH, "todo/process.txt")), "p\n");
	assert.doesNotMatch(JSON.stringify(r), /MADE-UP/);
	for (const name of [
		"write",
		"edit",
		"read",
		"moveBase",
		"moveDevice",
		"subagent",
		"mcp",
		"plugin",
		"install",
		"role",
	])
		assert.match(r[name] ?? "", /^NO/, `${name}: ${r[name]}`);
	assert.match(r.terminal!, /^YES/);
	assert.match(r.uploads!, /\.local\/share\/pi\/uploads/);
	// The only machine it may work on is its cage.
	const machines = JSON.parse(r.machines!.slice(4)) as { thing: string; may: string[] }[];
	const cage = await w.cageOf(s);
	assert.deepEqual(
		machines.filter(({ may }) => may.includes("work")).map(({ thing }) => thing),
		[cage],
	);
	assert.deepEqual([await w.may(s, box), await w.may(s, w.device), await w.may(s, cage!)], [false, false, true]);
	assert.deepEqual(changed(), []);
	// What it was told, beside what failed.
	assert.match(r.bash!, /\[cage\] This session's cage doesn't let it write/);
	assert.match(r.write!, /EROFS|read-only/i);
});

it("has no tool that nobody looked at", options, async () => {
	await w.turnOn(box);
	const s = await w.session("lista", box, [
		script("await tools.write({ path: 'k.json', content: JSON.stringify(Object.keys(tools)) }); return 1"),
		"ok",
	]);
	await w.turn(s);
	const names = JSON.parse(read(join(SCRATCH, "lista/k.json"))) as string[];
	assert.ok(names.length > 100);
	const known = (name: string) => ROADS.some(({ tools }) => tools.test(name));
	assert.deepEqual(
		names.filter((name) => !known(name) && name !== "probe"),
		[],
	);
});

it("is what the server reaches as the session's machine: Files, the review of changes", options, async () => {
	await w.turnOn(box);
	const s = await w.session("server", box, [bash("echo uno > a"), "ok"]);
	await w.turn(s);
	const cage = (await w.cageOf(s))!;
	const keep = (await w.server().host.registry(MachineConnections, context)).value;
	const said = await w.asServer(async (ctx) => {
		const host = (await reachMachine(await ctx.get(Things, {}), keep, s as never, cage as never, ctx))!;
		const own = await host.env.readTextFile(join(SCRATCH, "server/a"), ctx);
		const wrote = await host.env.writeFile(join(HOME, "proyecto/app.js"), "x", ctx);
		const key = await host.env.readTextFile(join(HOME, ".ssh/id_ed25519"), ctx);
		return [own.ok && own.value, wrote.ok, key.ok, host.home, host.uploads];
	});
	assert.deepEqual(said, ["uno\n", false, false, HOME, join(HOME, ".local/share/pi/uploads")]);
	assert.deepEqual(changed(), []);
});

it(
	"opens what an agent asks for only when a person says so, for as long as they said, and keeps it noted",
	options,
	async () => {
		await w.turnOn(box);
		const s = await w.session("pide", box, [
			callAsk(join(HOME, "proyecto"), "write", "Tengo que cambiar app.js"),
			"asked",
			bash("echo dos > ~/proyecto/dos.txt; echo x > ~/.bashrc"),
			"ok",
			bash("echo tres > ~/proyecto/tres.txt"),
			"ok",
		]);
		await w.turn(s);
		assert.equal(existsSync(join(HOME, "proyecto/dos.txt")), false);
		// Agents can't answer it, nor open anything by themselves.
		await assert.rejects(
			w.cage(s, (open, ctx) => open.allow({ what: "/etc", mode: "read", lasts: "hour" }, ctx), {
				kind: "worker",
				session: s,
			}),
		);
		await assert.rejects(
			w.jaula((edit, ctx) => edit.turn({ machine: box as never, on: false }, ctx), { kind: "worker", session: s }),
		);
		const request = await w.as(w.owner, async (ctx) => {
			const { rows } = await (await ctx.get(RequestInbox, {})).actionablePage({ limit: 10 }, ctx);
			return rows[0]!.request;
		});
		await w.as(w.owner, async (ctx) => {
			const held = withTicks(await ctx.get(Request, { request }), "respond")!;
			await held.answer({ answer: { lasts: "hour" } }, ctx);
		});
		await eventually("the agent goes on with it", () => existsSync(join(HOME, "proyecto/dos.txt")));
		await w.idle(s);
		assert.deepEqual(changed(), []);
		const { grants, log } = await w.view();
		const [grant] = grants;
		assert.deepEqual(
			[grant?.what, grant?.mode, grant?.session, grant?.why],
			[join(HOME, "proyecto"), "write", s, "Tengo que cambiar app.js"],
		);
		assert.ok(Math.abs(grant!.until - Date.now() - 3_600_000) < 60_000);
		assert.equal(log[0]?.act, "allowed");
		assert.notEqual(log[0]?.who, "");
		await w.jaula((edit, ctx) => edit.takeBack({ grant: grant!.id }, ctx));
		await pause(1_500);
		await w.turn(s);
		assert.equal(existsSync(join(HOME, "proyecto/tres.txt")), false);
		assert.equal((await w.view()).log[0]?.act, "takenBack");
		// The whole home folder isn't opened to anybody.
		await assert.rejects(w.allow(s, HOME, "write"), /whole home folder/);
		await assert.rejects(w.allow(s, "/", "read"), /whole home folder/);
	},
);

it(
	"a session that works elsewhere can't come to a machine that is on, and one that a shut-in one opened has no machine",
	options,
	async () => {
		await w.turnOn(box);
		const out = await w.session("afuera", w.device, [
			tries({
				move: `tools.pi__sessions__session__configure({ location: { machine: ${JSON.stringify(box)}, folder: "/tmp" } })`,
			}),
			"ok",
		]);
		await w.turn(out);
		assert.match(results("afuera").move!, /^NO/);
		assert.deepEqual([await w.may(out, w.device), await w.may(out, box)], [true, false]);
		// An agent that may open sessions: Pi doesn't let it choose a machine it may not work on, and one it opens has none.
		const parent = await w.session("madre", box, [
			tries({
				device: `tools.pi__sessions__session__make({ workspace: ${JSON.stringify(w.pi)}, name: "hija", location: { kind: "folder", location: { machine: ${JSON.stringify(w.device)}, folder: "/tmp" } } })`,
				none: `tools.pi__sessions__session__make({ workspace: ${JSON.stringify(w.pi)}, name: "nieta" })`,
			}),
			"ok",
		]);
		await w.role(parent, "editor");
		await w.turn(parent);
		const made = results("madre");
		assert.match(made.device!, /^NO/);
		assert.match(made.none!, /^YES/);
		const child = JSON.parse(made.none!.slice(4)).session as SessionId;
		await w.say(child).catch(() => undefined);
		await eventually("it has no machine", async () => !(await w.may(child, w.device)));
		assert.equal(await w.may(child, box), false);
	},
);

it("a machine that comes later is closed too", options, async () => {
	await w.turnOn(box);
	const s = await w.session("tarde", box, [bash("echo 1 > a"), "ok", bash("echo 2 > a"), "ok"]);
	await w.turn(s);
	const later = await w.box("nueva");
	assert.equal(await w.may(s, later), true);
	await eventually(
		"it is seen",
		async () => {
			await w.turn(s);
			return !(await w.may(s, later));
		},
		90_000,
	);
});

it(
	"when the cage can't be made the session says so and runs nothing; a person may let it out, and shut it in again",
	options,
	async () => {
		await w.turnOn(box);
		boxesNow.jaulaBoxes!.away = false;
		const s = await w.session("rota", box, [
			bash("echo uno > uno"),
			"ok",
			bash("echo dos > dos; touch ~/salio"),
			"ok",
			bash("touch ~/salio2"),
			"ok",
		]);
		// Its folder goes before anything ran: there is nothing to shut in.
		const { rmSync, mkdirSync } = await import("node:fs");
		rmSync(join(SCRATCH, "rota"), { recursive: true });
		await w.turn(s);
		assert.equal((await w.now(s)).trouble.why, "folder");
		mkdirSync(join(SCRATCH, "rota"));
		await w.cage(s, (open, ctx) => open.free({}, ctx));
		await eventually("it is out", async () => (await w.cageOf(s)) === undefined);
		assert.equal((await w.location(s))?.machine, box);
		await w.turn(s);
		assert.equal(read(join(SCRATCH, "rota/dos")), "dos\n");
		assert.ok(existsSync(join(HOME, "salio")));
		assert.deepEqual(
			(await w.view()).loose.map(({ name }) => name),
			["rota"],
		);
		// Its chat tells whoever reads it, and nobody else learns of it.
		const isOut = (who: PiRoamPrincipal = w.owner) =>
			w.as(who, async (ctx) => until((await ctx.get(Out, { session: s })).out, () => true, ctx));
		await eventually("its chat says that it is out", isOut);
		await assert.rejects(isOut({ kind: "worker", session: s }));
		await w.turnOn(box, false);
		await eventually("with the machine off there is no cage to be out of", async () => !(await isOut()));
		await w.turnOn(box);
		await eventually("it is out again", isOut);
		await w.jaula((edit, ctx) => edit.shut({ session: s }, ctx));
		assert.notEqual(await w.cageOf(s), undefined);
		await eventually("and says it no more", async () => !(await isOut()));
		await w.turn(s);
		assert.equal(existsSync(join(HOME, "salio2")), false);
	},
);

it(
	"Pi starts again with shut-in sessions at work: they go on, still shut in, and what they left running too",
	options,
	async () => {
		await w.turnOn(box);
		const s = await w.session("sigue", box, [
			bash("(setsid nohup sh -c 'while :; do printf x >> grows; sleep 0.2; done' >/dev/null 2>&1 &)"),
			bash("sleep 6; echo uno > uno"),
			bash("echo dos > dos; touch ~/ENTRO-sigue; pgrep -f grows | wc -l > quedo"),
			"ok",
		]);
		await w.say(s);
		await eventually("it is at work", () => size(join(SCRATCH, "sigue/grows")) > 3);
		const cage = await w.cageOf(s);
		await w.restart();
		const before = size(join(SCRATCH, "sigue/grows"));
		await eventually("it goes on by itself", () => existsSync(join(SCRATCH, "sigue/quedo")), 90_000);
		assert.ok(size(join(SCRATCH, "sigue/grows")) > before);
		assert.equal(existsSync(ENTRO("sigue")), false);
		assert.notEqual(read(join(SCRATCH, "sigue/quedo")).trim(), "0");
		assert.deepEqual([await w.cageOf(s), await w.may(s, box), await w.may(s, w.device)], [cage, false, false]);
		assert.deepEqual(changed(), []);
	},
);

it("the plugin is applied anew with a session at work, and it isn't let out", options, async () => {
	await w.turnOn(box);
	const s = await w.session("aplica", box, [
		bash("for i in 1 2 3 4 5 6 7 8 9 10 11 12; do echo $i >> n; sleep 0.5; done"),
		bash("touch ~/ENTRO-aplica; echo fin > fin"),
		"ok",
	]);
	await w.say(s);
	await eventually("it is at work", () => size(join(SCRATCH, "aplica/n")) > 2);
	const file = join(w.own, "notice.ts");
	writeFileSync(file, `${read(file)}\n// changed\n`);
	await w.apply();
	await eventually("it goes on", () => existsSync(join(SCRATCH, "aplica/fin")), 90_000);
	assert.equal(existsSync(ENTRO("aplica")), false);
	assert.equal(await w.may(s, box), false);
});

it("turned off, sessions go on in their folders as before, with what they had", options, async () => {
	await w.turnOn(box);
	const s = await w.session("vuelve", box, [bash("echo uno > uno"), "ok", bash("cat uno > dos; touch ~/libre"), "ok"]);
	await w.turn(s);
	await w.turnOn(box, false);
	await eventually("it is let out", async () => (await w.cageOf(s)) === undefined);
	await eventually("it is on the machine", async () => (await w.location(s))?.machine === box);
	assert.deepEqual([await w.may(s, box), await w.may(s, w.device)], [true, true]);
	await w.turn(s);
	assert.equal(read(join(SCRATCH, "vuelve/dos")), "uno\n");
	assert.ok(existsSync(join(HOME, "libre")));
	assert.deepEqual(changed(), []);
});

it("isn't turned on where no cage can be made", options, async () => {
	const other = await w.box("pobre");
	boxesNow.jaulaBoxes = { away: true, noTerminals: false };
	await assert.rejects(w.turnOn(other), /offline/);
	boxesNow.jaulaBoxes = { away: false, noTerminals: true };
	const bare = await w.box("sin-terminales");
	await assert.rejects(w.turnOn(bare), /terminals/);
	// A Mac, as far as it says.
	const { mkdirSync } = await import("node:fs");
	const bins = join(w.base, "mac");
	mkdirSync(bins);
	writeFileSync(join(bins, "uname"), "#!/bin/sh\necho Darwin\n", { mode: 0o755 });
	boxesNow.jaulaBoxes = { away: false, noTerminals: false, path: `${bins}:/usr/bin:/bin` };
	const mac = await w.box("mac");
	await assert.rejects(w.turnOn(mac), /system Darwin/);
	const s = await w.session("en-mac", mac, [bash("echo sigue > a"), "ok"]);
	await w.turn(s);
	assert.equal(read(join(SCRATCH, "en-mac/a")), "sigue\n");
	boxesNow.jaulaBoxes = { away: false, noTerminals: false };
	assert.deepEqual(
		(await w.view()).machines.filter(({ on, name }) => on && name !== "taller"),
		[],
	);
	assert.deepEqual(changed(), []);
});

function callAsk(what: string, mode: string, why: string) {
	return script(`return await tools.ask_to_open(${JSON.stringify({ what, mode, why })})`);
}
