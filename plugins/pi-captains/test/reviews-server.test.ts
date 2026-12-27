// Whose work is under review, on a real server: said with a report or as the one that reviews gets its work, and over by
// itself when that one ends.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import {
	BACKGROUND_CONTEXT as context,
	epochNow,
	epochPlus,
	type SessionId,
	sessionOf,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { callAnswer, ids, testModelProvider } from "@earendil-works/pi-roam/v1/testing";
import { LogbookKind } from "../contract.ts";
import { type Attend, OwedDesk } from "../owed-contract.ts";
import { as, asServer, close, crew, one, open, owner, release, restart, t } from "./world.ts";

let asleep: object;
beforeEach(async () => {
	await open();
	const script = [callAnswer("bash", { command: "sleep 300" })];
	const pi = await asServer(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx));
	const provider = await testModelProvider(t, { workspace: pi, by: owner, script, name: "Asleep" }, context);
	asleep = { provider, model: ids.model("faux-1"), thinking: "off" };
});
afterEach(close);

const sheep = (name: string) =>
	asServer(async (ctx) => {
		const by = { kind: "person", person: owner.person } as const;
		const made = { workspace: one.home, name, input: { model: asleep } as never, by };
		return sessionOf((await makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, made, ctx)).workspace);
	});
let runs = 0;
const reports = (session: SessionId, text: string) =>
	t.host.root(
		async (ctx) =>
			withTicks(await ctx.get(LogbookKind.contract, { workspace: session, thing: one.logbook }), "work")!.report(
				{ run: `${session}:${++runs}`, outcome: "answered", text },
				ctx,
			),
		context,
		{ principal: { kind: "worker", session } },
	);
const attend = async (said: Attend) => {
	for (let tries = 0; tries < 200; tries++) {
		const [answer] = await as(one, (book, ctx) => book.attend({ reports: [said] }, ctx));
		if (answer!.ok) return;
		await new Promise((resolve) => setTimeout(resolve, 100));
	}
	throw new Error("the collie never had it");
};
const tell = (session: SessionId, reviews?: SessionId) =>
	as(one, (book, ctx) =>
		book.tell({ session, message: "Go.", call: `t${++runs}`, ...(reviews === undefined ? {} : { reviews }) }, ctx),
	);
const look = (minutes: number) =>
	asServer(async (ctx) =>
		(await ctx.get(OwedDesk, { thing: one.logbook })).look(
			{ home: one.home, now: epochPlus(epochNow(), minutes * 60_000) },
			ctx,
		),
	);
/** What the collie sees each wait for, as `list_crew` says it. */
const waits = async () =>
	Object.fromEntries(
		(await crew(one)).map(({ name, pending }) => [
			name,
			pending === null ? null : [pending.kind, pending.on].filter((each) => each !== null).join(" "),
		]),
	);

it("is said with the report, and changes by itself when the one that reviews ends", async () => {
	const [author, reviewer] = [await sheep("Author"), await sheep("Reviewer")];
	await reports(author, "PR #1.");
	assert.deepEqual(await waits(), { Author: "open", Reviewer: null });
	await tell(reviewer);
	await attend({ session: author, state: "session", on: reviewer, review: true, note: "Its review" });
	assert.deepEqual(await waits(), { Author: "review Reviewer", Reviewer: null });
	await restart();
	assert.equal((await waits()).Author, "review Reviewer");
	await reports(reviewer, "FAIL: two things.");
	assert.deepEqual(await waits(), { Author: "open", Reviewer: "open" });
	// The other way round: the one that reviews waits for the fixes, and reviews nothing.
	await tell(author);
	await attend({ session: reviewer, state: "session", on: author, note: "The fixes" });
	assert.deepEqual(await waits(), { Author: null, Reviewer: "session Author" });
	await attend({ session: reviewer, state: "owner", note: "Merge?" });
	assert.equal((await waits()).Reviewer, "owner");
	await attend({ session: reviewer, state: "done", note: "ok" });
	assert.equal((await waits()).Reviewer, null, "free: nothing is left");
});

it("is said as the one that reviews gets its work, and nothing is guessed without it", async () => {
	const [author, reviewer] = [await sheep("Author"), await sheep("Reviewer")];
	await reports(author, "PR #1.");
	await attend({ session: author, state: "done", note: "ok" });
	await tell(reviewer);
	assert.equal((await waits()).Author, null);
	await assert.rejects(tell(reviewer, reviewer), /doesn't review itself/);
	await tell(reviewer, author);
	assert.equal((await waits()).Author, "review Reviewer", "also where its report was seen to already");
	// Given more work, it is under review no more.
	await tell(author);
	assert.equal((await waits()).Author, null);
	await reports(author, "PR #2.");
	for (let tries = 0; (await waits()).Author !== "review Reviewer"; tries++) {
		assert.ok(tries < 100);
		await tell(reviewer, author);
		await new Promise((resolve) => setTimeout(resolve, 100));
	}
	// Its report went along: it isn't left for the collie to see to.
	await look(1);
	assert.equal((await waits()).Author, "review Reviewer");
	await release(one, reviewer);
	assert.notEqual((await waits()).Author, "review Reviewer");
});

it("is said as the one that reviews is opened", async () => {
	const author = await sheep("Author");
	await reports(author, "PR #1.");
	await attend({ session: author, state: "done", note: "ok" });
	const start = (reviews: SessionId, call: string) =>
		as(one, (book, ctx) =>
			book.start({ name: "Reviewer", brief: "Review it.", call, model: asleep as never, reviews }, ctx),
		);
	await assert.rejects(start("nobody" as SessionId, "a"), /not in this flock/);
	assert.deepEqual(Object.keys(await waits()), ["Author"], "nothing was made");
	const { session } = await start(author, "b");
	assert.equal((await waits()).Author, "review Reviewer");
	await reports(session, "PASS.");
	assert.equal((await waits()).Author, null);
});

it("is over where the one that reviews isn't at work at all", async () => {
	const [author, reviewer] = [await sheep("Author"), await sheep("Reviewer")];
	await reports(author, "PR #1.");
	await attend({ session: author, state: "session", on: reviewer, review: true, note: "Its review" });
	await look(5);
	assert.equal((await waits()).Author, "review Reviewer");
	await look(11);
	assert.equal((await waits()).Author, "open");
});
