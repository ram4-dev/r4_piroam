// What happens around a cage: time that ends, a worktree that comes late, an agent nobody can shut in whole, and a
// session that goes. An hour lasts six seconds here.
process.env.RAM4_JAULA_HOUR_MS = "6000";

import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, it } from "node:test";
import { Workspace, withTicks } from "@earendil-works/pi-roam/v1";
import {
	bash,
	changed,
	eventually,
	HOME,
	madeUp,
	read,
	SCRATCH,
	SKIP,
	script,
	size,
	type World,
	world,
} from "./world.ts";

const options = { skip: SKIP };
let w: World;
let box: string;
before(async () => {
	if (SKIP !== false) return;
	w = await world();
	box = await w.box("taller");
	await w.turnOn(box);
});
after(() => w?.close());

it("closes what was opened for a while when its time ends, also to what is running", options, async () => {
	const s = await w.session("rato", box, [
		"ok",
		bash("(setsid nohup sh -c 'while :; do printf x >> ~/proyecto/crece; sleep 0.2; done' >/dev/null 2>&1 &)"),
		"ok",
		bash("touch ~/proyecto/tarde"),
		"ok",
	]);
	await w.turn(s);
	await w.allow(s, join(HOME, "proyecto"), "write", "hour");
	await w.turn(s);
	await eventually("it writes there", () => size(join(HOME, "proyecto/crece")) > 2);
	await eventually("its time ends", async () => (await w.now(s)).grants.length === 0, 30_000);
	await eventually("it is noted", async () => (await w.view()).log[0]?.act === "ended", 20_000);
	await eventually("what ran there ended", async () => {
		const before = size(join(HOME, "proyecto/crece"));
		await new Promise((resolve) => setTimeout(resolve, 800));
		return size(join(HOME, "proyecto/crece")) === before;
	});
	await w.turn(s);
	assert.equal(existsSync(join(HOME, "proyecto/tarde")), false);
	rmSync(join(HOME, "proyecto/crece"));
});

it("works in the worktree that is put in its empty folder once it is open", options, async () => {
	const s = await w.session("arbol", box, [
		bash("ls -A > /tmp/antes; pwd"),
		"ok",
		bash("cat vino > /tmp/x && cp /tmp/x fue"),
		"ok",
	]);
	await w.turn(s);
	const [folder, made] = [join(SCRATCH, "arbol"), join(SCRATCH, "arbol-hecho")];
	mkdirSync(madeUp(made));
	writeFileSync(join(made, "vino"), "x\n");
	rmSync(madeUp(folder), { recursive: true });
	renameSync(made, folder);
	await w.turn(s);
	assert.equal(read(join(folder, "fue")), "x\n");
});

it("tells of an agent that administers Pi: no role shuts it in", options, async () => {
	const s = await w.session("jefa", box, [bash("echo 1 > a"), "ok"]);
	await w.role(s, "admin");
	await w.turn(s);
	const { trouble } = await w.now(s);
	assert.equal(trouble.why, "admin");
	assert.match(trouble.detail, /This device/);
	// It works in its cage all the same, while it doesn't leave it.
	assert.equal(read(join(SCRATCH, "jefa/a")), "1\n");
});

it("tells of it too when the role comes while nobody writes to the session", options, async () => {
	const s = await w.session("ascendida", box, [bash("true"), "ok"]);
	await w.turn(s);
	assert.equal((await w.now(s)).trouble.why, "");
	await w.role(s, "admin");
	await eventually("it is told", async () => (await w.view()).troubled.some(({ session }) => session === s), 100_000);
});

it("gets another cage when its own is deleted, by its agents too", options, async () => {
	const s = await w.session("borra", box, [
		"ok",
		script(
			"const all = await tools.pi__things__workspace__things({ kind: 'pi__environments__machine' }); for (const { thing, may } of all) if (may.includes('work')) await tools.pi__things__workspace__remove({ thing }); return 1",
		),
		"ok",
		bash("echo 1 > a; touch ~/ENTRO-borra"),
		"ok",
	]);
	await w.turn(s);
	const first = await w.cageOf(s);
	await w.turn(s);
	await eventually("it has another", async () => ![undefined, first].includes(await w.cageOf(s)));
	await eventually("it is in it", async () => (await w.location(s))?.machine === (await w.cageOf(s)));
	await w.turn(s);
	assert.equal(read(join(SCRATCH, "borra/a")), "1\n");
	assert.equal(existsSync(join(HOME, "ENTRO-borra")), false);
	assert.deepEqual([await w.may(s, box), await w.may(s, w.device)], [false, false]);
});

it("leaves nothing of a session that is removed, but its folder", options, async () => {
	const s = await w.session("chau", box, [bash("echo 1 > a; (setsid nohup sleep 300 >/dev/null 2>&1 &)"), "ok"]);
	await w.turn(s);
	const at = join(HOME, ".local/share/pi/jaula", s);
	const pid = readFileSync(join(at, "cage"), "utf8").split(" ")[0]!;
	assert.ok(existsSync(`/proc/${pid}`));
	await w.as(w.owner, async (ctx) =>
		withTicks(await ctx.get(Workspace, { workspace: w.pi }), "move")!.removeWorkspace({ workspace: s as never }, ctx),
	);
	await eventually("it is gone", () => !existsSync(at) && !existsSync(`/proc/${pid}`));
	assert.equal(read(join(SCRATCH, "chau/a")), "1\n");
	assert.deepEqual(changed(), []);
});
