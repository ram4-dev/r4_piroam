// What the person answers, through the real Mail and WhatsApp on this machine. Everybody in it is invented.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { type PagePerson, person, testServer } from "@earendil-works/pi-roam/v1/testing";
import { type Answer, DAYS, DEFAULTS, Feedback, MOST } from "../feedback.contract.ts";
import { countsOf, isTired, keptOf, past, VERSION, without } from "../feedback.server.ts";
import { linesOf } from "../feedback-lines.ts";
import type { Incoming } from "../incoming.ts";
import { nameOf } from "../sorter.ts";

const PLUGINS = fileURLToPath(new URL("../../", import.meta.url));
const phone = await import(join(PLUGINS, "pi-whatsapp/test/world.ts"));
const { ANA, HISTORY, message } = phone;
const NOW = Date.now();
const DAY = 86_400_000;
const row = (id: string, of: Partial<Answer> = {}): Answer => ({
	...{ id, at: NOW, came: NOW, source: "mail", marked: "yes", rule: "direct", reason: "", by: "rule", model: "" },
	...{ version: VERSION, important: true, sender: "s", conversation: "c", kept: "text", from: "Ana", subject: "" },
	...{ text: "Hola, ¿venís?", raised: "", ...of },
});

it("says its own version", () => {
	const { version } = JSON.parse(readFileSync(new URL("../plugin.json", import.meta.url), "utf8")) as {
		version: string;
	};
	assert.equal(VERSION, version);
});
it("what is too old goes, and the oldest of what is over", () => {
	const all = [row("new"), row("old", { at: NOW - 91 * DAY }), row("mid", { at: NOW - 2 * DAY })];
	assert.deepEqual(past(all, { most: 10, days: 90 }, NOW), ["old"]);
	assert.deepEqual(past(all, { most: 1, days: 90 }, NOW), ["mid", "old"]);
});
it("counts only what it is known how it was marked", () => {
	const all = [
		row("1"),
		row("2", { important: false }),
		row("3", { marked: "no" }),
		row("4", { marked: "no", important: false }),
		row("5", { marked: "" }),
	];
	assert.deepEqual(countsOf(all), { all: 5, right: 2, extra: 1, missed: 1 });
});
it("the same three times of a sender, and it is asked now and then", () => {
	const three = ["1", "2", "3"].map((id) => row(id));
	const messages = Array.from({ length: 200 }, (_, n) => nameOf(String(n)));
	const asked = (all: readonly Answer[], sender = "s") =>
		messages.filter((each) => !isTired(all, sender, each)).length;
	assert.equal(asked(three.slice(1)), 200);
	assert.equal(asked(three, "another"), 200);
	assert.equal(asked([...three.slice(1), row("4", { important: false })]), 200);
	const some = asked(three);
	assert.ok(some > 10 && some < 80, `${some} of 200`);
});
it("of whom is left out later, the answer stays and its words go", () => {
	const all = [row("1"), row("2", { sender: "other" }), row("3", { conversation: "muted" })];
	const now = without(all, { conversations: new Set(["muted"]), who: new Set(["other"]) });
	assert.deepEqual(
		now.map(({ id, kept, from, text, important }) => [id, kept, from, text, important]),
		[
			["2", "out", "", "", true],
			["3", "out", "", "", true],
		],
	);
});
it("its words are those that sorting would send, and none where it would send none", () => {
	const one = (of: Partial<Incoming>): Incoming => ({
		...{ conversation: "c", message: "m", at: NOW, who: "w", said: "", older: false, from: "Lucía Paz" },
		...{ site: "cliente.example", subject: "Contrato", text: "¿Lo ves antes del 14?", sure: true, near: "" },
		...{ mail: true, group: false, proved: false, ...of },
	});
	assert.deepEqual(keptOf(one({}), false), {
		...{ kept: "text", from: "Lucía Paz (cliente.example)", subject: "Contrato", text: "¿Lo ves antes del #?" },
	});
	const kept = (of: Partial<Incoming>, out = false) => {
		const { kept, ...words } = keptOf(one(of), out);
		assert.deepEqual(Object.values(words), ["", "", ""], JSON.stringify(of));
		return kept;
	};
	assert.equal(kept({}, true), "out");
	assert.equal(kept({ said: "never" }), "out");
	assert.equal(kept({ said: "always" }), "always");
	assert.equal(kept({ text: "Tu código es 482913" }), "private");
	// What it answers says what it is about, though it doesn't.
	assert.equal(kept({ near: "¿me pasás la clave del panel?" }), "private");
	assert.equal(kept({ sure: false }), "none");
	assert.equal(kept({ mail: false, subject: "", text: "jaja" }), "none");
	assert.equal(keptOf(undefined, false).kept, "none");
});
it("the file has one answer in each line, whatever the words, and says nothing of who wrote but a number", () => {
	const all = [
		row("1", { text: 'dijo "sí"\ny\u2028otra' }),
		row("2", { kept: "private", from: "", text: "", sender: "z", important: false }),
		row("3"),
	];
	const lines = linesOf(all).trimEnd().split("\n");
	assert.equal(lines.length, 3);
	const read = lines.map((each) => JSON.parse(each));
	assert.deepEqual(
		read.map(({ sender, words, decided, answer }) => [sender, words, decided, answer]),
		[
			[1, "text", "important", "important"],
			[2, "private", "important", "not_important"],
			[1, "text", "important", "important"],
		],
	);
	assert.equal(read[1].message, null);
	assert.equal(read[0].message.text, 'dijo "sí"\ny\u2028otra');
	assert.ok(!linesOf(all).includes(nameOf("x")) && !("id" in read[0]));
});

it("is kept masked, for whoever answered alone, and nothing of it is left once it is forgotten", async () => {
	const out = phone.outside();
	const server = await testServer(
		{ plugins: ["pi-inbox", "pi-whatsapp", "pi-mail"].map((name) => join(PLUGINS, name)) },
		context,
	);
	try {
		const wa = await phone.inside(server);
		await wa.connect((connect: { link: (...all: object[]) => unknown }, ctx: object) => connect.link({}, ctx));
		await wa.mine((line: { qr?: unknown }) => line.qr !== undefined, "the QR");
		await out.scan();
		await out.emit("messaging-history.set", HISTORY());
		await wa.mine((line: { state: string }) => line.state === "on", "linked");
		type Ctx = Parameters<Parameters<typeof server.host.root>[0]>[0];
		type Held = Awaited<ReturnType<typeof hold>>;
		const hold = (ctx: Ctx) => ctx.get(Feedback, {});
		const as = async <T>(who: PagePerson, fn: (held: Held, ctx: Ctx) => Promise<T>): Promise<T> =>
			(await server.client(who, context)).root(async (ctx) => {
				const held = await hold(ctx as Ctx);
				try {
					return await fn(held, ctx as Ctx);
				} finally {
					held.release();
				}
			}, context);
		const all = (who: PagePerson) =>
			as(who, async (held, ctx) => (await held.page({ wrong: false, skip: 0, limit: 500 }, ctx)).rows);
		const other = await person(server, { name: "Otra", in: [wa.pi], role: "admin" }, context);
		const of = (came: number) => ({ source: "whatsapp" as const, conversation: ANA, came });
		const say = (came: number, important: boolean, raise = false) =>
			as(wa.owner, (held, ctx) =>
				held.answer(
					{ ...of(came), marked: raise ? "no" : "yes", rule: "direct", reason: "", important, raise },
					ctx,
				),
			);
		/** After all that is said here. */
		const LATER = NOW + 60_000;
		await out.arrive(message(ANA, "¿Me pasás los 4821 pesos del zorzal?", { id: "Z1" }));

		assert.equal(await as(wa.owner, (held, ctx) => held.asks(of(LATER), ctx)), true);
		const id = await say(LATER, false);
		const [kept] = await all(wa.owner);
		assert.equal(kept!.text, "¿Me pasás los # pesos del zorzal?");
		assert.deepEqual([kept!.kept, kept!.from, kept!.by, kept!.version], ["text", "Ana Ríos", "rule", VERSION]);
		// Said again of the same message, it is one.
		assert.equal(await say(LATER, true), id);
		assert.equal(await as(wa.owner, (held, ctx) => held.asks(of(LATER), ctx)), false, "said already");
		assert.equal((await all(wa.owner)).length, 1);
		// A secret has no words, and neither figures nor whose number are anywhere in the Pi's data.
		await out.arrive(message(ANA, "tu codigo de acceso es pampero", { id: "Z2" }));
		await say(LATER + 1, false);
		assert.deepEqual((await all(wa.owner)).map(({ kept }) => kept).sort(), ["private", "text"]);
		const holds = (words: string) =>
			readdirSync(server.dataDir, { recursive: true, withFileTypes: true })
				.filter((each) => each.isFile() && !/cache/i.test(each.parentPath))
				.filter((each) => readFileSync(join(each.parentPath, each.name)).includes(words))
				.map(({ name }) => name);
		assert.notDeepEqual(holds("zorzal"), [], "where it is kept is looked at");
		for (const words of ["4821 pesos", "pampero"]) assert.deepEqual(holds(words), [], words);

		// Another person of the Pi, an Admin too, has only their own; and nobody but a person has any.
		assert.deepEqual(await all(other), []);
		await as(other, (held, ctx) => held.forget({ id }, ctx));
		await as(other, (held, ctx) => held.forgetAll({}, ctx));
		await assert.rejects(as(other, (held, ctx) => held.correct({ id, important: false }, ctx)));
		assert.equal((await all(wa.owner)).length, 2);
		for (const principal of [
			{ kind: "server" },
			{ kind: "agent", session: "x", conversation: "y" },
		] as unknown as PiRoamPrincipal[])
			await assert.rejects(
				server.host.root(async (ctx) => (await hold(ctx)).counts({}, ctx), context, { principal }),
				(error: { code?: string }) => error.code === "forbidden",
				principal.kind,
			);

		// Said to be important where nobody had marked it: it is there, theirs alone, until it is done with.
		const raised = (who: PagePerson) => as(who, (held, ctx) => held.raised({}, ctx));
		assert.deepEqual(await raised(wa.owner), []);
		const up = await say(LATER + 2, true, true);
		const [one] = await raised(wa.owner);
		assert.deepEqual([one!.id, one!.conversation, one!.row.who], [up, ANA, "Ana Ríos"]);
		assert.deepEqual(await raised(other), []);
		const lift = (to: boolean, who = wa.owner) =>
			as(who, (held, ctx) => held.raise({ id: up, conversation: ANA, up: to }, ctx));
		await lift(false, other);
		assert.equal((await raised(wa.owner)).length, 1);
		await lift(false);
		assert.deepEqual(await raised(wa.owner), []);
		await lift(true);
		assert.equal((await raised(wa.owner)).length, 1);
		await as(wa.owner, (held, ctx) => held.correct({ id: up, important: false }, ctx));
		assert.deepEqual(await raised(wa.owner), []);
		await as(wa.owner, (held, ctx) => held.forget({ id: up }, ctx));

		// Corrected; and left out, its words go and so do those of the next one.
		await as(wa.owner, (held, ctx) => held.correct({ id, important: false }, ctx));
		assert.deepEqual(await as(wa.owner, (held, ctx) => held.counts({}, ctx)), {
			...{ all: 2, right: 0, extra: 2, missed: 0 },
		});
		await wa.read((read: { mute: (...all: object[]) => unknown }, ctx: object) =>
			read.mute({ chat: ANA, until: -1 }, ctx),
		);
		await as(wa.owner, (held, ctx) => held.left({}, ctx));
		assert.deepEqual((await all(wa.owner)).map(({ kept, text }) => [kept, text]).sort(), [
			["out", ""],
			["private", ""],
		]);
		await as(wa.owner, (held, ctx) => held.forget({ id }, ctx));
		await say(LATER, false);
		assert.equal((await all(wa.owner)).find((each) => each.id === id)!.kept, "out");
		// What is kept, and for how long, is theirs to say.
		await as(wa.owner, (held, ctx) => held.set({ ask: false, most: MOST[0], days: DAYS[0] }, ctx));
		assert.equal(await as(wa.owner, (held, ctx) => held.asks(of(LATER + 9), ctx)), false);
		assert.equal(await as(other, async (held) => held.feedback.value.ask), DEFAULTS.ask);
		assert.equal(await as(wa.owner, (held, ctx) => held.over({ ask: true, most: 1, days: 90 }, ctx)), 1);
		await as(wa.owner, (held, ctx) => held.forget({ id }, ctx));
		assert.equal((await all(wa.owner)).length, 1);
		await as(wa.owner, (held, ctx) => held.forgetAll({}, ctx));
		assert.deepEqual(await all(wa.owner), []);
	} finally {
		await server.close(context);
		out.end();
	}
});
