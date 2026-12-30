// On a real Pi with made-up sessions: what it notes, when it says one is finished, what it says of its folder, who is told.
import assert from "node:assert/strict";
import { mkdirSync, readdirSync, rmdirSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { after, before, it } from "node:test";
import type { MachineKeep } from "@earendil-works/pi-roam/v1/server/environments";
import { type Note, Store } from "../store.ts";
import { fakeGithub } from "./fake-github.ts";
import { git, put, repo } from "./repos.ts";
import { DAY, eventually, pause, rowOf, type World, world } from "./world.ts";

let w: World;
before(async () => {
	w = await world();
});
after(() => w?.close());
const LATER = { ahead: DAY + 60_000 };
const keysOf = (row: ReturnType<typeof rowOf>) => row?.reasons.map(({ key }) => key);
/** Programs of the machine the tests run on that let nobody look are no part of a case. */
const own = (row: ReturnType<typeof rowOf>) => keysOf(row)?.filter((key) => key !== "unseen");

it("notes where a session works while it lives, and says it is finished once archived for a day", async () => {
	const one = await w.session("Una");
	const folder = await w.folderOf(one);
	await w.noted(one);
	const [note] = (await w.notes()).filter(({ session }) => session === one);
	assert.deepEqual([note!.folder, note!.made, note!.archivedAt], [folder, "scratch", 0]);
	const sha = repo(join(folder, "app"));
	const ask = fakeGithub({ on: { main: [sha] } });
	await w.keeper({ ...LATER, ask }, async (keeper) => {
		await pause(500);
		assert.equal(rowOf(keeper, one), undefined, "it lives, with no pull request");
	});
	const before = Date.now();
	await w.archive(one);
	await w.keeper({}, async (keeper) => {
		await eventually("it waits", () => rowOf(keeper, one)?.state === "wait");
		const row = rowOf(keeper, one)!;
		assert.ok(row.since >= before - 1_000 && row.since <= Date.now(), "since Pi says");
		assert.equal(row.due, row.since + DAY);
		assert.equal((await w.notes()).find(({ session }) => session === one)!.lookedAt, 0, "nothing is looked at yet");
	});
	await w.keeper({ ...LATER, ask }, async (keeper) => {
		await eventually("it is looked at", () => rowOf(keeper, one));
		const row = rowOf(keeper, one)!;
		assert.deepEqual([own(row), row.why, row.name, row.folder], [[], "archived", "Una", folder]);
		assert.ok(row.sizeKb > 0);
		if (keysOf(row)!.length === 0) assert.equal(row.state, "go");
	});
	assert.ok(readdirSync(folder).includes("app"), "it is all there still");
});

it("cancels when it is restored, and starts over", async () => {
	const one = await w.session("Vuelve");
	await w.noted(one);
	await w.archive(one);
	await w.keeper(LATER, async (keeper) => {
		await eventually("it is looked at", () => rowOf(keeper, one));
		await w.archive(one, false);
		await eventually("it is gone from the list", () => rowOf(keeper, one) === undefined);
		const [note] = (await w.notes()).filter(({ session }) => session === one);
		assert.deepEqual([note!.archivedAt, note!.lookedAt, note!.look], [0, 0, ""]);
	});
});

it("keeps the folder of a project, and where another session works", async () => {
	const code = join(w.at, "code");
	mkdirSync(code);
	const project = await w.project("Tienda", code);
	const inIt = await w.session("En el proyecto", project);
	const alone = await w.session("Sola");
	const guest = await w.session("Visita");
	await Promise.all([w.noted(inIt), w.noted(alone), w.noted(guest)]);
	await w.move(guest, await w.folderOf(alone));
	await w.archive(inIt, true, project);
	await w.archive(alone);
	await w.keeper(LATER, async (keeper) => {
		await eventually("both are looked at", () => rowOf(keeper, inIt) && rowOf(keeper, alone));
		assert.deepEqual(keysOf(rowOf(keeper, inIt)), ["project", "notMade"]);
		assert.deepEqual(rowOf(keeper, alone)!.reasons, [{ key: "otherSession", names: ["Visita"] }]);
	});
});

it("keeps one whose folder is a link to the home by now, without a look inside", async () => {
	const one = await w.session("Enlace");
	const folder = await w.folderOf(one);
	await w.noted(one);
	await w.archive(one);
	// The empty folder Pi made, in the test's own Pi, gives its place to a link.
	assert.ok(folder.startsWith(w.server().home) && folder.endsWith(one));
	rmdirSync(folder);
	symlinkSync(w.server().home, folder);
	await w.keeper(LATER, async (keeper) => {
		await eventually("it is looked at", () => rowOf(keeper, one));
		assert.deepEqual(keysOf(rowOf(keeper, one))!.slice(0, 2), ["moved", "home"]);
		assert.equal(rowOf(keeper, one)!.sizeKb, -1);
	});
});

it("keeps all of it when the machine fails, or its answer is cut, halfway", async () => {
	const one = await w.session("Lejos");
	await w.noted(one);
	repo(join(await w.folderOf(one), "app"));
	await w.archive(one);
	const through =
		(change: (output: string) => string, fails = false) =>
		(real: MachineKeep): MachineKeep => ({
			status: (machine) => real.status(machine),
			reach: async (...args) => {
				const host = (await real.reach(...args))!;
				const env = {
					exec: async (command: never, options: { onOutput: (...told: unknown[]) => void }, context: never) => {
						let output = "";
						const onOutput = (text: string) => {
							output += text;
						};
						const ran = await host.env.exec(command, { ...options, onOutput } as never, context);
						options.onOutput(change(output), context, { stream: "stdout" });
						return fails ? { ok: false, error: new Error("the connection was lost") } : ran;
					},
				};
				return { ...host, env: env as never };
			},
		});
	const half = (output: string) => output.slice(0, output.length / 2);
	for (const [machines, key] of [
		[through(half, true), "failed"],
		[through(half), "cut"],
		[through(() => ""), "cut"],
		[() => ({ status: () => "unavailable", reach: () => Promise.reject(new Error("no route")) }) as never, "machine"],
	] as const)
		await w.keeper({ ...LATER, machines }, async (keeper) => {
			keeper.again();
			await eventually(`it says ${key}`, () => rowOf(keeper, one)?.reasons[0]?.key === key);
			assert.equal(rowOf(keeper, one)!.state, "keep");
		});
});

it("says a session's pull request ended, though nobody archived it", async () => {
	const one = await w.session("Con PR");
	const folder = await w.folderOf(one);
	await w.noted(one);
	const app = join(folder, "app");
	repo(app);
	git(app, "checkout", "-qb", "fix");
	git(app, "commit", "-q", "--allow-empty", "-m", "fixed");
	const [main, fix] = [git(app, "rev-parse", "main"), git(app, "rev-parse", "fix")];
	const ended = new Date(Date.now() - DAY).toISOString();
	const pull = { head: "fix", commits: [fix], closed_at: ended };
	const again = (ask: ReturnType<typeof fakeGithub>, key: string | undefined, why?: string) =>
		w.keeper({ ...LATER, ask }, async (keeper) => {
			keeper.again();
			await eventually(`${key}`, () => rowOf(keeper, one)?.why === why && own(rowOf(keeper, one))?.[0] === key);
		});
	await again(fakeGithub({ on: { main: [main] }, pulls: [{ ...pull, merged_at: ended }] }), undefined, "merged");
	await again(fakeGithub({ on: { main: [main] }, pulls: [pull] }), "commits", "closed");
	put(join(folder, "notes.md"));
	await again(fakeGithub({ on: { main: [main] }, pulls: [{ ...pull, merged_at: ended }] }), "loose", "merged");
	// The rest, which goes on for minutes with a real clock, is in `rules.test.ts`.
	await w.keeper({ ask: fakeGithub({ pulls: [{ ...pull, merged_at: ended }] }) }, async (keeper) => {
		await pause(300);
		assert.equal(rowOf(keeper, one)?.state, "wait", "it did something less than a day ago");
	});
});

it("keeps the folder of a session deleted from Pi for good", async () => {
	const one = await w.session("Borrada");
	await w.noted(one);
	await w.remove(one);
	await w.keeper({}, async (keeper) => {
		await eventually("it is known", () => rowOf(keeper, one)?.why === "deleted");
	});
	await w.keeper(LATER, async (keeper) => {
		await eventually("it is looked at", () => rowOf(keeper, one)?.state === "keep");
		assert.deepEqual([rowOf(keeper, one)!.why, own(rowOf(keeper, one))], ["deleted", ["deleted"]]);
	});
});

it("keeps no look at a session that was restored, or archived, while it went on", async () => {
	const one = await w.session("Mientras");
	await w.noted(one);
	const [{ machine, folder }] = (await w.notes()).filter(({ session }) => session === one) as [Note];
	const looked = (archivedAt: number) =>
		w.asServer(async (ctx) => {
			const store = await ctx.get(Store, {});
			await store.looked({ session: one, machine, folder, archivedAt, at: 5, look: "{}" }, ctx);
			return (await store.all({}, ctx)).notes.find(({ session }) => session === one)!.lookedAt;
		});
	assert.equal(await looked(1_000), 0, "it was archived as the look began, and isn't now");
	assert.equal(await looked(0), 5);
});

it("says it couldn't go over them all, and that it could once it does", async () => {
	let down = false;
	const now = () => {
		if (down) throw new Error("words of the code");
		return Date.now();
	};
	await w.keeper({ now }, async (keeper) => {
		assert.equal(keeper.view.failing, false);
		down = true;
		await eventually("it says so", () => keeper.view.failing);
		assert.doesNotMatch(JSON.stringify(keeper.view), /words of the code/);
		down = false;
		await eventually("it goes on", () => !keeper.view.failing);
	});
});

it("tells owners alone: neither another admin nor an agent", async () => {
	assert.ok((await w.page(w.owner)).rows.length > 0);
	const ana = await w.person("Ana");
	await assert.rejects(w.page(ana));
	const agent = await w.session("Agente");
	await assert.rejects(w.page({ kind: "worker", session: agent } as never));
});

it("loses nothing when Pi starts again, and finds what went by meanwhile", async () => {
	const one = await w.session("Antes");
	await w.noted(one);
	const before = (await w.notes()).filter(({ session }) => session === one);
	await w.restart();
	assert.deepEqual(
		(await w.notes()).filter(({ session }) => session === one),
		before,
	);
	await w.archive(one);
	await w.keeper(LATER, async (keeper) => {
		await eventually("it is known to be archived", () => rowOf(keeper, one)?.why === "archived");
	});
});
