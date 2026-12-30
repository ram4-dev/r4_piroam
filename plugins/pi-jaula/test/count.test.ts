// The plugins that count each machine's sessions find those that are shut in: one that asks, beside one that doesn't yet.
// Without either is how every other test runs.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { after, before, it } from "node:test";
import { bash, eventually, HOME, ROOT, read, SCRATCH, SKIP, type World, world } from "./world.ts";

type On = (session: string, machine: string) => string | undefined;
const counted = globalThis as { jaulaCounted?: () => readonly { on: On }[] };
let w: World;
before(async () => {
	if (SKIP === false) w = await world(["counter", "counter-old"].map((name) => join(ROOT, "test", name)));
});
after(() => w?.close());

it("tells on which machine a session's cage is, and of no other", { skip: SKIP }, async () => {
	const [box, other] = [await w.box("taller"), await w.box("otra")];
	const [s, loose] = [
		await w.session("adentro", box, [bash("echo 1 > a; touch ~/ENTRO"), "ok"]),
		await w.session("afuera", other, ["ok"]),
	];
	await w.turnOn(box);
	await w.turn(s);
	assert.equal(read(join(SCRATCH, "adentro/a")), "1\n");
	assert.equal(existsSync(join(HOME, "ENTRO")), false);
	const told = counted.jaulaCounted!();
	assert.equal(told.length, 1);
	const on: On = (session, machine) => told[0]!.on(session, machine);
	const cage = (await w.cageOf(s))!;
	assert.equal(on(s, cage), box);
	assert.deepEqual([on(s, box), on(s, other), on(loose, other), on(loose, cage)], Array(4).fill(undefined));
	await w.turnOn(box, false);
	await eventually("it is out", async () => (await w.cageOf(s)) === undefined);
	assert.equal(on(s, cage), undefined);
});
