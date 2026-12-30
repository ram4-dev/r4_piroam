// Someone wants a finished session back, over a real Pi: what Pi tells of it, though it doesn't say that the session did
// anything. The clock is the test's alone, and goes by days.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { after, before, it } from "node:test";
import type { SessionId } from "@earendil-works/pi-roam/v1";
import type { MachineHost, MachineKeep } from "@earendil-works/pi-roam/v1/server/environments";
import type { Keeper } from "../keeper.ts";
import { fakeGithub } from "./fake-github.ts";
import { git, repo } from "./repos.ts";
import { DAY, eventually, pause, type World, world } from "./world.ts";

let w: World;
before(async () => {
	w = await world({ alone: true });
});
after(() => w?.close());

const rowIn = (keeper: Keeper, session: SessionId) => keeper.view.rows.find((row) => row.session === session);
/** Programs of the machine the tests run on that let nobody look are no part of a case. */
const isFree = (keeper: Keeper, session: SessionId) => {
	const row = rowIn(keeper, session);
	return (
		row !== undefined && row.lookedAt > 0 && row.reasons.every(({ key }) => key === "unseen") && row.state !== "wait"
	);
};

/** One that isn't archived, with its pull request merged long ago. */
async function merged(name: string) {
	const session = await w.session(name);
	const app = join(await w.folderOf(session), "app");
	const main = repo(app);
	git(app, "checkout", "-qb", "fix");
	git(app, "commit", "-q", "--allow-empty", "-m", name);
	const fix = git(app, "rev-parse", "HEAD");
	const ended = new Date(Date.now() - 9 * DAY).toISOString();
	const pull = { head: "fix", commits: [fix], closed_at: ended, merged_at: ended };
	return { session, ask: fakeGithub({ on: { main: [main] }, pulls: [pull] }) };
}

// The first here, so that no other session takes of what may be asked.
it("asks GitHub no more than so much in an hour: the rest still has to be checked", async () => {
	const { session, ask } = await merged("PR sin cupo");
	let asked = 0;
	const counted = (path: string) => {
		asked++;
		return ask(path);
	};
	let hours = 0;
	const now = () => Date.now() + 2 * DAY + hours * 60 * 60_000;
	await w.keeper({ now, ask: counted, pace: { perHour: 4 } }, async (keeper) => {
		await eventually("it asked all it may", () => asked === 4);
		await pause(1_500);
		assert.equal(asked, 4);
		assert.equal(isFree(keeper, session), false);
		assert.deepEqual([keeper.view.stuck, keeper.view.failing], [false, []]);
		for (hours = 1; hours < 12 && !isFree(keeper, session); hours++) await pause(1_200);
		assert.ok(isFree(keeper, session), "it goes on from there");
	});
});

const SIGNS: Record<string, (session: SessionId) => Promise<unknown>> = {
	restored: async (session) => {
		await w.archive(session);
		await pause(1_500);
		await w.archive(session, false);
	},
	renamed: (session) => w.rename(session, "Con otro nombre"),
	"moved to another place": async (session) => {
		const folder = join(w.at, "lugar");
		mkdirSync(folder, { recursive: true });
		await w.moveTo(session, await w.project("Otro lugar", folder));
	},
	"given another model": (session) => w.remodel(session),
	"told to work elsewhere": (session) => w.move(session, w.at),
};
for (const [how, act] of Object.entries(SIGNS))
	it(`waits a day again once it is ${how}, though its pull request was merged long ago`, async () => {
		const { session, ask } = await merged(`PR ${how}`);
		let days = 2;
		await w.keeper({ now: () => Date.now() + days * DAY, ask }, async (keeper) => {
			await eventually("it could go", () => isFree(keeper, session));
			await act(session);
			await eventually("it waits", () => !isFree(keeper, session));
			const until = Date.now() + 3 * DAY;
			// It isn't said to go for as long as a day, however often it is gone over.
			await pause(1_500);
			assert.equal(isFree(keeper, session), false);
			const [note] = (await w.notes()).filter((one) => one.session === session);
			assert.ok(Math.abs(note!.wantedAt - Date.now() - 2 * DAY) < 60_000, "since it was seen");
			days = 2.9;
			await pause(1_500);
			assert.equal(isFree(keeper, session), false, "not a day yet");
			const row = rowIn(keeper, session);
			if (row !== undefined) assert.ok(Math.abs(row.due - until) < 60_000);
			days = 3.1;
			await eventually("a day went by", () =>
				keeper.view.rows.some((one) => one.session === session && one.lookedAt > 0),
			);
		});
	});

it("counts from when it was noticed, what was done with Pi or this plugin off", async () => {
	const { session, ask } = await merged("PR a oscuras");
	const away = await merged("PR restaurada a oscuras");
	await w.keeper({ now: () => Date.now() + 2 * DAY, ask }, async (keeper) => {
		await eventually("it could go", () => isFree(keeper, session));
		await w.archive(away.session);
		await eventually("it is known to be archived", () => rowIn(keeper, away.session)?.why === "archived");
	});
	await w.rename(session, "Cambiada a oscuras");
	await w.archive(away.session, false);
	await w.keeper({ now: () => Date.now() + 5 * DAY, ask }, async (keeper) => {
		await eventually("both are noticed", async () =>
			(await w.notes())
				.filter((note) => note.session === session || note.session === away.session)
				.every(({ wantedAt }) => Math.abs(wantedAt - Date.now() - 5 * DAY) < 60_000),
		);
		await pause(1_000);
		assert.equal(isFree(keeper, session), false);
		assert.equal(rowIn(keeper, away.session), undefined);
	});
});

it("leaves the list while someone has it open, and is back once nobody does", async () => {
	const { session, ask } = await merged("PR abierta");
	await w.keeper({ now: () => Date.now() + 2 * DAY, ask }, async (keeper) => {
		await eventually("it could go", () => isFree(keeper, session));
		await w.opened(session, () => eventually("it left", () => rowIn(keeper, session) === undefined));
		await eventually("it is back", () => isFree(keeper, session));
		assert.equal((await w.notes()).find((note) => note.session === session)!.wantedAt, 0);
	});
});

it("rests between two looks at a folder of a machine that comes and goes, longer each time", async () => {
	const { session, ask } = await merged("PR en una máquina que va y viene");
	let hours = 0;
	let scripts = 0;
	const machines = (real: MachineKeep) =>
		({
			status: () => "ready",
			// Another connection each time: what the one before told is of no use.
			reach: async (...args: Parameters<MachineKeep["reach"]>) => {
				const host = (await real.reach(...args))!;
				const exec: MachineHost["env"]["exec"] = (...asked) => {
					// Each look names its session after its folder.
					if (Array.isArray(asked[0]) && asked[0][6] === session) scripts++;
					return host.env.exec(...asked);
				};
				return { ...host, env: { exec } };
			},
		}) as never as MachineKeep;
	const now = () => Date.now() + 2 * DAY + hours * 60 * 60_000;
	await w.keeper({ now, ask, machines, pace: { restMs: 60_000 } }, async (keeper) => {
		await eventually("it was looked at", () => scripts > 0);
		await pause(4_000);
		assert.equal(scripts, 1, "and not again, though all it told was taken back");
		assert.equal(rowIn(keeper, session)?.state === "go", false);
		hours = 1;
		await eventually("it is looked at again", () => scripts === 2);
		await pause(1_500);
		assert.equal(scripts, 2);
		keeper.again();
		await eventually("who asks doesn't wait", () => scripts === 3);
	});
});

it("doesn't take what never changed for a sign", async () => {
	const { session, ask } = await merged("PR quieta");
	for (const days of [2, 3])
		await w.keeper({ now: () => Date.now() + days * DAY, ask }, async (keeper) => {
			await eventually("it could go", () => isFree(keeper, session));
			await pause(1_000);
			assert.equal((await w.notes()).find((note) => note.session === session)!.wantedAt, 0);
		});
});

it("names the machine that can't be told, and leaves the folders of the others as they were", async () => {
	const { session, ask } = await merged("PR en otra máquina");
	const [mine] = (await w.notes()).filter((note) => note.session === session);
	let off = false;
	let host: MachineHost | undefined;
	const machines = (real: MachineKeep) =>
		({
			status: () => "ready",
			reach: async (...args: Parameters<MachineKeep["reach"]>) => {
				if (off) throw new Error("no route");
				host ??= { ...(await real.reach(...args))! };
				return host;
			},
		}) as never as MachineKeep;
	await w.keeper({ now: () => Date.now() + 2 * DAY, ask, machines }, async (keeper) => {
		await eventually("it could go", () => isFree(keeper, session));
		assert.deepEqual(keeper.view.unchecked, []);
		off = true;
		await eventually("it is said", () => keeper.view.unchecked.length > 0);
		assert.deepEqual([keeper.view.unchecked, keeper.view.failing], [["This device"], []]);
		assert.equal(rowIn(keeper, session)?.state, "soon");
		off = false;
		await eventually("it is told again", () => keeper.view.unchecked.length === 0 && isFree(keeper, session));
	});
	assert.ok(mine === undefined || mine.machine !== "");
});
