// What waits for its owner's answer in a collie's chat is in Pi's Inbox too: once, closed there as it is answered here
// and the other way round, and the collie hears one answer, whoever gave it and wherever.
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
	BACKGROUND_CONTEXT as context,
	Request,
	type RequestId,
	RequestInbox,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { person } from "@earendil-works/pi-roam/v1/testing";
import { captain, close, one, open, owner, restart, start, t } from "./world.ts";
import { answer, asAgents, heard, pieceOf, pieces, say, show, talk, talkWhen } from "./you-world.ts";

const PAY = {
	...{ id: "cobro", kind: "decision", title: "¿Publico el cobro?", text: "Cuesta 40 dólares por mes." },
	actions: ["Publicar", "Todavía no"],
};

/** What Pi's Inbox has for `who`: what waits, or what is closed. */
const inbox = (closed = false, who = owner) =>
	t.host.root(
		async (ctx) => {
			const { rows } = await (await ctx.get(RequestInbox, {})).page({ closed, limit: 100 }, ctx);
			return rows.map(({ request, description, why }) => ({ request, description, why }));
		},
		context,
		{ principal: who },
	);
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
/** The Inbox once `count` wait in it. */
async function waiting(count: number, who = owner) {
	for (let tries = 0; ; tries++) {
		const rows = await inbox(false, who);
		if (rows.length === count) return rows;
		assert.ok(tries < 200, `${rows.length} wait, not ${count}: ${JSON.stringify(rows)}`);
		await pause(50);
	}
}
/** Answers, or without `text` declines, in Pi's Inbox. */
const inPi = (request: RequestId, text?: string, who = owner) =>
	t.host.root(
		async (ctx) => {
			const held = withTicks(await ctx.get(Request, { request }), "respond")!;
			return text === undefined ? held.decline({ why: "Hoy no" }, ctx) : held.answer({ answer: { text } }, ctx);
		},
		context,
		{ principal: who },
	);
/** The request as Pi has it. */
const inPiNow = (request: RequestId) =>
	t.host.root(async (ctx) => JSON.stringify(await (await ctx.get(Request, { request })).read!({}, ctx)), context, {
		principal: owner,
	});
const answeredHere = async (id: string) => {
	for (let tries = 0; ; tries++) {
		const { answer: given } = await pieceOf(id);
		if (given !== null) return given;
		assert.ok(tries < 200, `${id} has no answer`);
		await pause(50);
	}
};
const texts = async (count: number) => (await heard(count)).map(({ author, data }) => [author, data.how, data.text]);
const asOwner = () => ({ kind: "person", person: owner.person, name: owner.name });

describe("what waits in the owner's chat", () => {
	beforeEach(() => open());
	afterEach(close);

	it("is asked in Pi's Inbox once, and only what waits", async () => {
		await show(PAY);
		const [asked] = await waiting(1);
		assert.deepEqual([asked!.description, asked!.why], [PAY.title, PAY.text]);
		// The same again, or with only its card changed.
		await show(PAY);
		await show({ ...PAY, short: "el cobro" });
		await show({ id: "mal", kind: "trouble", title: "Falló el envío" });
		await show({ id: "pantallas", kind: "job", title: "Pantallas nuevas", stage: "doing" });
		await show({ id: "hola", kind: "text", text: "Ya está la agenda." });
		await pause(500);
		assert.deepEqual(await inbox(), [asked]);
		await show({ id: "color", kind: "question", title: "¿Qué color?", actions: ["Azul", "Rojo"] });
		assert.equal((await waiting(2)).length, 2);
		// Its card says nothing in the conversation: the collie hears answers, not its own questions.
		assert.deepEqual(await talk(), []);
	});

	it("answered in the chat is closed in the Inbox, as theirs", async () => {
		await show(PAY);
		const [asked] = await waiting(1);
		assert.deepEqual(await answer("cobro", "Publicar", "r1"), { kind: "taken" });
		await waiting(0);
		assert.deepEqual(
			(await inbox(true)).map(({ request }) => request),
			[asked!.request],
		);
		assert.match(await inPiNow(asked!.request), /"resolved".*{"text":"Publicar"}/);
		assert.deepEqual(await answer("cobro", "Publicar", "r1"), { kind: "taken" }, "the same click again");
		assert.deepEqual(await texts(1), [[asOwner(), "answer", "Publicar"]]);
		await pause(500);
		assert.equal((await heard(1)).length, 1, "once");
	});

	it("answered in the Inbox has its answer in the chat, and the collie hears it from there", async () => {
		const ana = await person(t, { name: "Ana", in: [one.home], role: "participant" }, context);
		await show(PAY);
		const [asked] = await waiting(1);
		await inPi(asked!.request, "Todavía no");
		const given = await answeredHere("cobro");
		assert.deepEqual([given.what, given.person, given.name], ["Todavía no", owner.person, owner.name]);
		assert.deepEqual(await texts(1), [[asOwner(), "answer", "Todavía no"]]);
		const [entry] = await heard(1);
		assert.match(entry!.read, /owner-answer piece=.{1,3}cobro/);
		// Somebody else in the chat, later: what was answered.
		const { rev } = await pieceOf("cobro");
		const late = await t.host.root(
			async (ctx) => {
				const { You } = await import("../you-contract.ts");
				const you = await ctx.get(You, { workspace: one.home, thing: one.logbook });
				return you.answer({ id: "cobro", rev, choice: "Publicar", requestId: "late" }, ctx);
			},
			context,
			{ principal: ana },
		);
		assert.equal(late.kind, "already");
		assert.equal((await heard(1)).length, 1);
	});

	it("turned down in the Inbox waits no more, and the collie is told, with why", async () => {
		await show(PAY);
		const [asked] = await waiting(1);
		await inPi(asked!.request);
		assert.equal((await answeredHere("cobro")).what, "");
		const said = await heard(2);
		assert.deepEqual(
			said.map(({ data }) => [data.how, data.text]),
			[
				["answer", ""],
				["say", "Hoy no"],
			],
		);
		assert.match(said[0]!.read, /they chose not to answer/);
	});

	it("has one answer when both come at once", async () => {
		await show(PAY);
		const [asked] = await waiting(1);
		await Promise.allSettled([inPi(asked!.request, "Todavía no"), answer("cobro", "Publicar", "r1")]);
		const { what } = await answeredHere("cobro");
		const stored = await inPiNow(asked!.request);
		assert.ok(stored.includes(`{"text":"${what}"}`), `${what}, and Pi says ${stored}`);
		await pause(500);
		assert.deepEqual(await texts(1), [[asOwner(), "answer", what]]);
	});

	it("asks anew when what it asks changes, and nothing once it is taken away", async () => {
		await show(PAY);
		const [first] = await waiting(1);
		await show({ ...PAY, text: "Cuesta 80 dólares por mes." });
		for (let tries = 0; (await inbox())[0]?.request === first!.request || (await inbox()).length !== 1; tries++) {
			assert.ok(tries < 200, "the first one is gone");
			await pause(50);
		}
		const [second] = await inbox();
		assert.equal(second!.why, "Cuesta 80 dólares por mes.");
		await assert.rejects(inPi(first!.request, "Publicar"), "nobody says yes to the old price");
		assert.equal((await pieceOf("cobro")).answer, null);
		await asAgents((you, ctx) => you.drop({ id: "cobro" }, ctx));
		await waiting(0);
		// Now a job, that asks nothing.
		await show(PAY);
		await waiting(1);
		await show({ id: "cobro", kind: "job", title: "Cobro", stage: "live" });
		await waiting(0);
	});

	it("is asked still after a restart, and not again", async () => {
		await show(PAY);
		const [asked] = await waiting(1);
		await restart();
		assert.deepEqual(await waiting(1), [asked]);
		await inPi(asked!.request, "Publicar");
		assert.equal((await answeredHere("cobro")).what, "Publicar");
		assert.deepEqual(await texts(1), [[asOwner(), "answer", "Publicar"]]);
	});

	it("is asked by each collie for its own", async () => {
		const two = await captain("Two");
		const sheep = await start(one);
		await show(PAY);
		await show({ ...PAY, title: "¿Publico el otro?" }, two);
		const rows = await waiting(2);
		await inPi(rows.find(({ description }) => description === PAY.title)!.request, "Publicar");
		await answeredHere("cobro");
		assert.equal((await pieces(two))[0]!.answer, null);
		assert.equal((await waiting(1))[0]!.description, "¿Publico el otro?");
		assert.ok(sheep);
		await say("Dale.", "r9");
		await talkWhen((all) => all.length === 2, "both said");
	});
});
