// Whose work is under review, on a real server: said with a report or as the one that reviews gets its work, and over by
// itself when that one ends.
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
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
import { AgentConversation, ROOT_MAIN, SessionControl, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { callAnswer, ids, testModelProvider } from "@earendil-works/pi-roam/v1/testing";
import { LogbookKind } from "../contract.ts";
import { type Attend, OwedDesk } from "../owed-contract.ts";
import { as, asServer, close, crew, folder, lastsUntil, one, open, owner, release, restart, t } from "./world.ts";

let asleep: object;
beforeEach(async () => {
	await open();
	const script = [callAnswer("bash", { command: lastsUntil(join(folder, "never")) })];
	const pi = await asServer(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx));
	const provider = await testModelProvider(t, { workspace: pi, by: owner, script, name: "Asleep" }, context);
	asleep = { provider, model: ids.model("faux-1"), thinking: "off" };
});
afterEach(close);

const sheep = (name: string, model = asleep) =>
	asServer(async (ctx) => {
		const by = { kind: "person", person: owner.person } as const;
		const made = { workspace: one.home, name, input: { model } as never, by };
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
const when = async (ready: () => Promise<boolean>) => {
	for (let tries = 0; !(await ready()); tries++) {
		assert.ok(tries < 300);
		await new Promise((resolve) => setTimeout(resolve, 100));
	}
};
/** The message with `words` as the collie has it, once it does. */
const heard = async (words: string): Promise<string> => {
	let found: string | undefined;
	await when(async () => {
		const { items } = await t.host.root(
			async (ctx) => {
				const held = await ctx.get(AgentConversation, { session: one.captain, conversation: ROOT_MAIN });
				return withTicks(held, "read")!.entries({ limit: 100, order: "ascending" }, ctx);
			},
			context,
			{ principal: owner },
		);
		found = items
			.map((item) => JSON.stringify(item).replaceAll('\\"', '"'))
			.find((item) => item.includes(words) && item.includes('"kind":"pi.harness.input"'));
		return found !== undefined;
	});
	return found!;
};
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

it("goes on past a report of what the one that reviews was at before", async () => {
	const [author, waiting, reviewer] = [await sheep("Author"), await sheep("Waiting"), await sheep("Reviewer")];
	for (const each of [author, waiting]) await reports(each, "PR.");
	// It is in a long command for something else, and has not read what it is given now.
	await tell(reviewer);
	await when(async () => (await crew(one)).find(({ name }) => name === "Reviewer")?.state === "working");
	await new Promise((resolve) => setTimeout(resolve, 1_000));
	await tell(reviewer, author);
	await attend({ session: waiting, state: "session", on: reviewer, note: "Its answer" });
	await reports(reviewer, "The other thing is done.");
	const still = { Author: "review Reviewer", Waiting: "session Reviewer", Reviewer: "open" };
	assert.deepEqual(await waits(), still);
	assert.doesNotMatch(await heard("The other thing is done."), /waited for this one/);
	await look(1);
	assert.deepEqual(await waits(), still);
	// It goes on, reads it, and ends that turn: now it is what they waited for.
	await asServer(async (ctx) => (await ctx.get(SessionControl, { session: reviewer })).stop({}, ctx));
	await tell(reviewer, author);
	await attend({ session: waiting, state: "session", on: reviewer, note: "Its answer" });
	await when(async () => (await crew(one)).find(({ name }) => name === "Reviewer")?.state === "working");
	await new Promise((resolve) => setTimeout(resolve, 1_000));
	await reports(reviewer, "FAIL: two things.");
	assert.deepEqual(await waits(), { Author: "open", Waiting: "open", Reviewer: "open" });
	assert.match(await heard("FAIL: two things."), /"Waiting" \(session[^)]*\) waited for this one/);
});

for (const how of ["answers", "is stopped"])
	it(`ends with the turn it was asked in, or with what was to begin it, where the one before ${how}`, async () => {
		const [before, after] = [join(folder, "before"), join(folder, "after")];
		const script = [
			callAnswer("bash", { command: lastsUntil(before) }),
			"The other thing is done.",
			callAnswer("bash", { command: lastsUntil(after) }),
			"PASS.",
		];
		const pi = await asServer(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx));
		const provider = await testModelProvider(t, { workspace: pi, by: owner, script, name: "Busy" }, context);
		const author = await sheep("Author");
		const reviewer = await sheep("Reviewer", { provider, model: ids.model("faux-1"), thinking: "off" });
		await reports(author, "PR.");
		await tell(reviewer);
		const row = async () => (await crew(one)).find(({ name }) => name === "Reviewer")!;
		await when(async () => (await row()).state === "working");
		await new Promise((resolve) => setTimeout(resolve, 1_500));
		await tell(reviewer, author);
		assert.equal((await waits()).Author, "review Reviewer");
		if (how === "answers") await writeFile(before, "");
		else await asServer(async (ctx) => (await ctx.get(SessionControl, { session: reviewer })).stop({}, ctx));
		await when(async () => (await row()).report !== null);
		await new Promise((resolve) => setTimeout(resolve, 3_000));
		if (how === "is stopped") {
			// Pi takes what waited out of its queue with the Stop: nobody reads it, so nobody reviews.
			assert.equal((await waits()).Author, "open");
			return;
		}
		assert.equal((await waits()).Author, "review Reviewer");
		await writeFile(after, "");
		await when(async () => (await waits()).Author === "open");
		assert.match(await heard("PASS."), /"Author" \(session[^)]*\) waited for this one/);
	});

it("lasts until the last of those that review ends", async () => {
	const [author, first, second] = [await sheep("Author"), await sheep("First"), await sheep("Second")];
	await reports(author, "PR #1.");
	await attend({ session: author, state: "session", on: first, review: true, note: "Both" });
	for (const each of [first, second]) await tell(each, author);
	await new Promise((resolve) => setTimeout(resolve, 1_500));
	assert.equal((await waits()).Author, "review Second");
	await reports(second, "PASS.");
	assert.equal((await waits()).Author, "review First");
	assert.doesNotMatch(await heard("PASS."), /waited for this one/);
	await reports(first, "PASS too.");
	assert.equal((await waits()).Author, "open");
	assert.match(await heard("PASS too."), /"Author" \(session[^)]*\) waited for this one/);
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
