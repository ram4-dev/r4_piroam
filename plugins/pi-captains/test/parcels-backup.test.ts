// With Pi's own backup on and slow to take the server's data, and minutes as long as they are: a session is held as it is
// for real, now before it has its brief and now with it in Pi's own queue. What its collie took back it never works on.
// Which of the two depends on the moment, and it takes minutes: only with RAM4_COLLIES_REAL_BACKUP=1.
import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	BACKGROUND_CONTEXT as context,
	idOf,
	type SessionId,
	ThingsList,
	until,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { BackupKind } from "@earendil-works/pi-roam/v1/backup";
import { Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, ROOT_MAIN } from "@earendil-works/pi-roam/v1/sessions";
import * as world from "./world.ts";

const shared = globalThis as { captainsTestSlow?: (() => Promise<void>) | undefined };
let waiting: (() => void)[] = [];
/** From now on the server's data isn't taken, until `free`. */
const hold = () => {
	shared.captainsTestSlow = () => new Promise((resolve) => waiting.push(resolve));
};
const free = () => {
	shared.captainsTestSlow = undefined;
	for (const each of waiting) each();
	waiting = [];
};
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

let beside: string;
beforeEach(async () => {
	beside = await realpath(await mkdtemp(join(tmpdir(), "captains-slow-")));
	for (const name of ["slow"])
		await cp(fileURLToPath(new URL(`./${name}/`, import.meta.url)), join(beside, name), { recursive: true });
	await world.open([join(beside, "slow")]);
	await said(world.one.captain);
});
afterEach(async () => {
	free();
	await world.close();
	await rm(beside, { recursive: true, force: true });
});

const said = async (session: SessionId): Promise<string[]> => {
	const { items } = await world.t.host.root(
		async (ctx) => {
			const held = await ctx.get(AgentConversation, { session, conversation: ROOT_MAIN });
			return withTicks(held, "read")!.entries({ limit: 100, order: "ascending" }, ctx);
		},
		context,
		{ principal: world.owner },
	);
	return items.map((item) => JSON.stringify(item));
};
const piOf = () => world.asServer(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx));
async function backUp() {
	const path = join(beside, "copies");
	await mkdir(path);
	const pi = await piOf();
	await world.t.host.root(
		async (ctx) => {
			const { list } = await ctx.get(ThingsList, { workspace: pi, kind: BackupKind.name, from: "" });
			const { rows } = await until(list, (all) => all.rows.length > 0, ctx);
			const held = await ctx.get(BackupKind.contract, { workspace: pi, thing: idOf(BackupKind, rows[0]!)! });
			const backup = withTicks(held, "manage")!;
			await backup.setTarget({ type: "slow", settings: { path } }, ctx);
			await backup.setEnabled(true, ctx);
		},
		context,
		{ principal: world.owner },
	);
	await pause(6_000);
}
const start = async (name: string) =>
	(await world.as(world.one, (book, ctx) => book.start({ name, brief: `Brief of ${name}.`, call: name }, ctx)))
		.session;
const stop = (session: SessionId) => world.as(world.one, (book, ctx) => book.stopCrew({ session }, ctx));
/** Starts some until one is held with its brief on its way: which one depends on the moment. */
async function held() {
	for (let round = 0; round < 12; round++) {
		free();
		await pause(5_500 + (round % 5) * 900);
		hold();
		const some: SessionId[] = [];
		for (const each of ["a", "b", "c"]) {
			some.push(await start(`S${round}${each}`));
			await pause(700);
		}
		await pause(1_500);
		const rows = await world.crew(world.one);
		const found = rows.find(
			(row) => some.includes(row.session) && row.lastEntryAt === null && row.state === "working",
		);
		if (found !== undefined) return found;
		for (const session of some) await world.as(world.one, (book, ctx) => book.letGo({ session }, ctx));
	}
	return undefined;
}

for (const again of [false, true])
	it(
		`never works on what was taken back${again ? ", with Pi started again" : ""}`,
		{ timeout: 280_000, skip: process.env.RAM4_COLLIES_REAL_BACKUP !== "1" },
		async (test) => {
			await backUp();
			const found = await held();
			if (found === undefined) return test.skip("Pi's backup held none in time: try again");
			const { session, name } = found;
			const from = Date.now();
			await stop(session);
			await stop(session);
			await world.as(world.one, (book, ctx) => book.readCrew({ session }, ctx));
			assert.ok(Date.now() - from < 3_000, "each answers at once");
			await pause(again ? 1_000 : 25_000);
			if (again) await world.restart();
			await world.as(world.one, (book, ctx) => book.tell({ session, message: "Instead.", call: "instead" }, ctx));
			free();
			for (let tries = 0; !(await said(session)).some((each) => each.includes("Instead.")); tries++) {
				assert.ok(tries < 300, "it has what it was told next");
				await pause(200);
			}
			await pause(5_000);
			const all = await said(session);
			const brief = all.findIndex((each) => each.includes(`Brief of ${name}.`));
			const instead = all.findIndex((each) => each.includes("Instead."));
			const answers = all.flatMap((each, at) =>
				each.includes('"kind":"pi.assistant"') && !each.includes('"aborted"') ? [at] : [],
			);
			assert.ok(brief < instead, "in order");
			assert.ok(
				answers.length > 0 && answers.every((at) => at > instead),
				`it answered only that: ${all.join("\n")}`,
			);
		},
	);
