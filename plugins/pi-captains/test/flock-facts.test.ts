// What the sidebar gets of a flock: enough for each session's sheep, live, of that logbook alone, for who may read it.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context, until } from "@earendil-works/pi-roam/v1";
import { within } from "@earendil-works/pi-roam/v1/testing";
import { type FlockFact, FlockFacts } from "../contract.ts";
import { type Aboard, as, captain, close, one, open, owner, restart, start, t } from "./world.ts";

beforeEach(() => open());
afterEach(close);

const factsWhen = (who: Aboard, ready: (facts: readonly FlockFact[]) => boolean, thing: string = who.logbook) =>
	t.host.root(
		async (ctx) => {
			const { facts } = await ctx.get(FlockFacts, { workspace: who.home, thing });
			return until(facts, ready, within("the facts", ctx));
		},
		context,
		{ principal: owner },
	);

it("says of each session its role, how its report came and its issues, as they change", async () => {
	const two = await captain("Two");
	const session = await start(one, { role: "verifier" });
	const other = await start(two);
	const reported = (facts: readonly FlockFact[]) => facts.some(({ report }) => report === "answered");
	const [first] = await factsWhen(one, reported);
	assert.equal(first?.pending?.kind, "open", "its collie has not seen to it yet");
	const done = async () =>
		(await as(one, (book, ctx) => book.attend({ reports: [{ session, state: "done", note: "ok" }] }, ctx)))[0]!.ok;
	while (!(await done())) await new Promise((resolve) => setTimeout(resolve, 100));
	const free = (facts: readonly FlockFact[]) => facts[0]?.pending === null;
	assert.deepEqual(await factsWhen(one, free), [
		{ session, role: "verifier", report: "answered", issues: [], pending: null },
	]);
	assert.deepEqual(
		(await factsWhen(two, reported)).map((each) => each.session),
		[other],
	);

	const issue = await as(one, (book, ctx) => book.issue({ title: "Fix", session, status: "blocked" }, ctx));
	const on = (status: string) => (facts: readonly FlockFact[]) => facts[0]?.issues[0] === status;
	await factsWhen(one, on("blocked"));
	await as(one, (book, ctx) => book.issue({ id: issue.id, status: "done" }, ctx));
	await factsWhen(one, on("done"));
	await restart();
	assert.deepEqual(await factsWhen(one, on("done")), [
		{ session, role: "verifier", report: "answered", issues: ["done"], pending: null },
	]);
});

it("is refused to who may not read that logbook there", async () => {
	const two = await captain("Two");
	const get = (workspace: Aboard["home"], thing: string, principal: typeof owner) =>
		t.host.root(async (ctx) => ctx.get(FlockFacts, { workspace, thing }), context, { principal });
	const stranger = { ...owner, person: "somebody-else" as never, name: "Somebody else" };
	await assert.rejects(get(one.home, one.logbook, stranger));
	// A logbook of another place, and no logbook at all.
	await assert.rejects(get(one.home, two.logbook, owner));
	await assert.rejects(get(one.home, "constructor", owner));
});
