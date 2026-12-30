// On a real Pi with made-up sessions: what it notes, when it says one is finished, what it says of its folder, who is told.
import assert from "node:assert/strict";
import { mkdirSync, readdirSync, rmdirSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { after, before, it } from "node:test";
import { ArchivedList, type SessionId } from "@earendil-works/pi-roam/v1";
import type { MachineHost, MachineKeep } from "@earendil-works/pi-roam/v1/server/environments";
import { AgentKind, SessionDefaultsKind } from "@earendil-works/pi-roam/v1/sessions";
import { AllDefaults, type Keeper, LiveSessions } from "../keeper.ts";
import { SOURCES, type Source } from "../sources.ts";
import { type Note, Store } from "../store.ts";
import { fakeGithub } from "./fake-github.ts";
import { git, put, repo } from "./repos.ts";
import { type Cut, DAY, eventually, pause, rowOf, type World, world } from "./world.ts";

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
		assert.deepEqual([note!.archivedAt, note!.lookedAt, note!.facts], [0, 0, ""]);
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
	const through = (change: (output: string) => string, fails = false) => {
		// As Pi's: one for as long as the connection lasts.
		let same: MachineHost | undefined;
		return (real: MachineKeep): MachineKeep => ({
			status: (machine) => real.status(machine),
			reach: async (...args) => {
				if (same !== undefined) return same;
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
				same = { ...host, env: env as never };
				return same;
			},
		});
	};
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
	await again(fakeGithub({ on: { main: [main] }, pulls: [pull] }), "commits", "closed");
	await again(fakeGithub({ on: { main: [main] }, pulls: [{ ...pull, merged_at: ended }] }), undefined, "merged");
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
			await store.looked({ session: one, machine, folder, archivedAt, at: 5, facts: "{}" }, ctx);
			return (await store.all({}, ctx)).notes.find(({ session }) => session === one)!.lookedAt;
		});
	assert.equal(await looked(1_000), 0, "it was archived as the look began, and isn't now");
	assert.equal(await looked(0), 5);
});

/** One archived a day ago, with nothing that keeps it: a clean clone whose commit is on GitHub. */
async function finished(name: string) {
	const session = await w.session(name);
	const folder = await w.folderOf(session);
	await w.noted(session);
	const sha = repo(join(folder, "app"));
	await w.archive(session);
	return { session, folder, sha };
}
/** What its row says: `free` when nothing keeps it. */
const says = (keeper: Keeper, session: SessionId) => {
	const row = keeper.view.rows.find((each) => each.session === session);
	return row === undefined ? "nothing" : row.state === "soon" ? "soon" : own(row)!.join() || "free";
};
const on = (keeper: Keeper, session: SessionId, what: string) =>
	eventually(`${what}, and not ${says(keeper, session)}`, () => says(keeper, session) === what);

it("knows at once of another session that moves in, and looks again once it left", async () => {
	const { session, folder, sha } = await finished("Vieja");
	const guest = await w.session("Nueva");
	await w.keeper({ ...LATER, ask: fakeGithub({ on: { main: [sha] } }) }, async (keeper) => {
		await on(keeper, session, "free");
		await pause(1_500);
		assert.equal(says(keeper, session), "free", "it stays so while nothing changes");
		const { lookedAt } = keeper.view.rows.find((row) => row.session === session)!;
		await w.move(guest, join(folder, "app"));
		git(join(folder, "app"), "commit", "-q", "--allow-empty", "-m", "never pushed");
		await on(keeper, session, "otherSession");
		assert.deepEqual(keeper.view.rows.find((row) => row.session === session)!.reasons, [
			{ key: "otherSession", names: ["Nueva"] },
		]);
		await w.move(guest, w.at);
		await on(keeper, session, "commits");
		assert.ok(keeper.view.rows.find((row) => row.session === session)!.lookedAt > lookedAt);
	});
});

it("knows at once of a subagent that works there, and of a project made there", async () => {
	const { session, folder, sha } = await finished("Con subagente");
	const boss = await w.session("Jefa");
	await w.noted(boss);
	await w.keeper({ ...LATER, ask: fakeGithub({ on: { main: [sha] } }) }, async (keeper) => {
		await on(keeper, session, "free");
		await w.subagent(boss, join(folder, "app"));
		await on(keeper, session, "otherSession");
		await w.archive(boss);
		await on(keeper, session, "free");
		await w.project("Adentro", join(folder, "app"));
		await on(keeper, session, "project");
	});
});

it("asks GitHub again by itself: commits that left it, and a pull request opened again", async () => {
	const { session, sha } = await finished("Con push forzado");
	const open = await w.session("PR reabierta");
	await w.noted(open);
	const app = join(await w.folderOf(open), "app");
	const base = repo(app);
	git(app, "checkout", "-qb", "fix");
	const ended = new Date(Date.now() - DAY).toISOString();
	const closed = { head: "fix", commits: [base], closed_at: ended };
	let now = fakeGithub({ on: { main: [sha, base] }, pulls: [closed] });
	await w.keeper({ ...LATER, ask: (path) => now(path), pace: { askMs: 200 } }, async (keeper) => {
		await Promise.all([on(keeper, session, "free"), on(keeper, open, "free")]);
		const { lookedAt } = (await w.notes()).find((note) => note.session === session)!;
		now = fakeGithub({ on: { main: [base] }, pulls: [{ head: "fix", commits: [base] }] });
		await Promise.all([on(keeper, session, "commits"), on(keeper, open, "nothing")]);
		assert.equal(
			(await w.notes()).find((note) => note.session === session)!.lookedAt,
			lookedAt,
			"its machine wasn't",
		);
	});
});

it("takes the word of a machine only while it is the one that gave it", async () => {
	const { session, folder, sha } = await finished("Otra máquina");
	let status = "ready";
	let host: MachineHost | undefined;
	const machines = (real: MachineKeep) =>
		({
			status: () => status,
			reach: async (...args: Parameters<MachineKeep["reach"]>) => {
				if (status !== "ready") throw new Error("no route");
				host ??= { ...(await real.reach(...args))! };
				return host;
			},
		}) as never as MachineKeep;
	await w.keeper({ ...LATER, machines, ask: fakeGithub({ on: { main: [sha] } }) }, async (keeper) => {
		await on(keeper, session, "free");
		put(join(folder, "loose"));
		// Another connection: it may be to another machine.
		host = undefined;
		await on(keeper, session, "loose");
		status = "unavailable";
		await on(keeper, session, "machine");
		status = "ready";
		await on(keeper, session, "loose");
	});
});

/** How each thing that Pi tells is cut: by the contract it is read from. */
const CUTS: Record<Source, (contract: string, params: Readonly<Record<string, unknown>>) => boolean> = {
	sessions: (_contract, { selection }) => selection === LiveSessions.name,
	places: (contract) => contract === AgentKind.contract.name,
	projects: (contract) => contract === SessionDefaultsKind.contract.name,
	archive: (contract) => contract === ArchivedList.name,
	notes: (contract) => contract === Store.name,
	// It isn't read from a contract: `reach` below.
	machines: () => false,
};
const cases = [
	...SOURCES.map((source) => ({ what: source as string, source, isCut: CUTS[source] })),
	{
		...{ what: "the list of projects", source: "projects" as const },
		isCut: (_contract: string, { selection }: Readonly<Record<string, unknown>>) => selection === AllDefaults.name,
	},
];
for (const { what, source, isCut } of cases)
	for (const how of ["fails", "hangs"] as const)
		it(`says that no folder could go once ${what} ${how}, and that it can't read it`, async () => {
			const { session, folder, sha } = await finished(`Sin ${what} ${how}`);
			await w.noted(await w.session("Viva"));
			let off = false;
			let later = 0;
			let host: MachineHost | undefined;
			const machines = (real: MachineKeep) =>
				({
					status: () => "ready",
					reach: async (...args: Parameters<MachineKeep["reach"]>) => {
						if (off && source === "machines") {
							if (how === "fails") throw new Error("no route");
							await new Promise(() => {});
						}
						host ??= { ...(await real.reach(...args))! };
						return host;
					},
				}) as never as MachineKeep;
			const cut: Cut = (contract, params) => (off && isCut(contract, params) ? how : undefined);
			const ask = fakeGithub({ on: { main: [sha] } });
			await w.keeper({ ...LATER, now: () => Date.now() + later, ask, cut, machines }, async (keeper) => {
				await on(keeper, session, "free");
				assert.deepEqual(keeper.view.failing, []);
				off = true;
				// One that never answers is told by its age alone: a quarter of an hour goes by.
				if (how === "hangs") later = 15 * 60_000;
				// One that never answers keeps the look at its folder waiting, and the row says so all the while.
				if (how === "hangs" && source === "machines") {
					await on(keeper, session, "soon");
					await pause(3_000);
					assert.equal(says(keeper, session), "soon");
					return;
				}
				// Of a machine, it is said by its name: the folders of the others stand.
				const isSaid = () =>
					source === "machines" ? keeper.view.unchecked.length > 0 : keeper.view.failing.includes(source);
				await eventually("it is said", isSaid);
				assert.equal(says(keeper, session), "soon");
				put(join(folder, ".env"));
				await pause(700);
				assert.equal(says(keeper, session), "soon", "and it stays so");
				if (how === "hangs") return;
				off = false;
				await on(keeper, session, "loose");
				await eventually(
					"it reads all again",
					() => keeper.view.failing.length + keeper.view.unchecked.length === 0,
				);
			});
		});

it("says so though nothing of Pi answers, nor fails", async () => {
	const { session, sha } = await finished("Sin nada");
	let off = false;
	let later = 0;
	const cut: Cut = () => (off ? "hangs" : undefined);
	const ask = fakeGithub({ on: { main: [sha] } });
	await w.keeper({ ...LATER, now: () => Date.now() + later, ask, cut }, async (keeper) => {
		await on(keeper, session, "free");
		off = true;
		// What was under way ends.
		await pause(700);
		later = 15 * 60_000;
		// Sooner than any wait for an answer is given up.
		await eventually("it is said", () => says(keeper, session) === "soon", 4_000);
		assert.deepEqual([...keeper.view.failing].sort(), [...SOURCES].sort());
	});
});

it("keeps the follow it has while a new one fails: a session restored meanwhile leaves the list", async () => {
	const { session, sha } = await finished("Restaurada sin lista");
	let off = false;
	const cut: Cut = (contract, params) => (off && CUTS.sessions(contract, params) ? "fails" : undefined);
	await w.keeper({ ...LATER, ask: fakeGithub({ on: { main: [sha] } }), cut }, async (keeper) => {
		await on(keeper, session, "free");
		off = true;
		await on(keeper, session, "soon");
		const { live } = keeper.view;
		await w.archive(session, false);
		await eventually("it is heard of", () => keeper.view.live === live + 1);
		await on(keeper, session, "nothing");
		assert.deepEqual(keeper.view.failing, ["sessions"]);
	});
});

it("says that no folder could go once it goes over them no more", async () => {
	const { session, sha } = await finished("Sin nadie");
	let gone: Keeper | undefined;
	await w.keeper({ ...LATER, ask: fakeGithub({ on: { main: [sha] } }) }, async (keeper) => {
		await on(keeper, session, "free");
		gone = keeper;
	});
	await eventually("it is said", () => gone!.view.failing.includes("checks"));
	assert.ok(gone!.view.rows.every(({ state }) => state !== "go"));
	assert.ok(gone!.view.rows.some((row) => row.session === session));
});

it("says it couldn't go over them all, and that it could once it does", async () => {
	let down = false;
	const now = () => {
		if (down) throw new Error("words of the code");
		return Date.now();
	};
	await w.keeper({ now }, async (keeper) => {
		assert.deepEqual(keeper.view.failing, []);
		down = true;
		await eventually("it says so", () => keeper.view.failing.length > 0);
		assert.doesNotMatch(JSON.stringify(keeper.view), /words of the code/);
		down = false;
		await eventually("it goes on", () => keeper.view.failing.length === 0);
	});
});

it("tells owners alone: neither another admin nor an agent", async () => {
	assert.ok((await w.page(w.owner)).rows.length > 0);
	const ana = await w.person("Ana");
	await assert.rejects(w.page(ana));
	const agent = await w.session("Agente");
	await assert.rejects(w.page({ kind: "worker", session: agent } as never));
});

it("notes one archived a moment after it was made", async () => {
	const one = await w.session("Fugaz");
	const folder = await w.folderOf(one);
	await w.archive(one);
	await w.keeper({}, async (keeper) => {
		await eventually("it is there", () =>
			keeper.view.rows.some((row) => row.session === one && row.folder === folder),
		);
	});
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
