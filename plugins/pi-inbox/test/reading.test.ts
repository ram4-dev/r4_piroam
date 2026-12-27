// What an agent can do in a chat of the Inbox, through a real Pi and the real Mail: read that one conversation with its
// files, leave a draft, and nothing else, until its person lets it work. All of it is invented.
import assert from "node:assert/strict";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	BACKGROUND_CONTEXT as context,
	idOf,
	type PiRoamPrincipal,
	ThingsList,
	until,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionDefaultsKind, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { owner, person, testServer, within } from "@earendil-works/pi-roam/v1/testing";
import { type Asked, type Errand, Errands } from "../errand-contract.ts";
import { deepseek, endpoint, MODEL } from "./deepseek.ts";

const at = (name: string) => fileURLToPath(new URL(`../../${name}/`, import.meta.url));
const post = await import(join(at("pi-mail"), "test/world.ts"));
const { mail } = await import(join(at("pi-mail"), "test/imap-server.ts"));
const { threadId } = await import(join(at("pi-mail"), "route.ts"));
const TO = "nadie.de.prueba@icloud.com";
const PIXEL = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const file = (name: string, type: string, data: string) =>
	[`--m`, `Content-Type: ${type}; name="${name}"`, "Content-Transfer-Encoding: base64"]
		.concat([`Content-Disposition: attachment; filename="${name}"`, "", data])
		.join("\r\n");
const body = (text: string, ...files: string[]) =>
	["--m", "Content-Type: text/plain; charset=utf-8", "", text, ...files, "--m--", ""].join("\r\n");
const HEAD = { To: TO, "Content-Type": 'multipart/mixed; boundary="m"' };
type Held = {
	mine: { value: { errands: Errand[] } };
	give: (asked: Asked, ctx: object) => Promise<Errand>;
} & Record<"take" | "cut" | "close" | "work", (of: { id: string }, ctx: object) => Promise<{ text: string }>>;

async function start() {
	const ai = await deepseek(() => "Listo.", String);
	const letters = await post.outside();
	letters.icloud.arrive(
		mail(
			"Lucía Paz <lucia@cliente.example>",
			"Contrato",
			body(
				"¿Lo pudiste ver?",
				file("notas.txt", "text/plain", Buffer.from("Vence el viernes").toString("base64")),
				file("foto.png", "image/png", PIXEL),
				file("contrato.pdf", "application/pdf", Buffer.from("%PDF-1.4 nada").toString("base64")),
			),
			HEAD,
		),
	);
	const big = (size: number, letter: number) => Buffer.alloc(size, letter).toString("base64");
	letters.icloud.arrive(
		mail(
			"Obra <obra@cliente.example>",
			"Planos",
			body(
				"Van",
				file("enorme.bin", "application/octet-stream", big(27_000_000, 7)),
				file("plano.bin", "application/octet-stream", big(2_000_001, 9)),
			),
			HEAD,
		),
	);
	letters.icloud.arrive(mail("Banco <no@banco.example>", "Tu resumen", "SALDO SECRETO", { To: TO }));
	const server = await testServer({ plugins: [at("pi-inbox"), at("pi-mail")] }, context);
	const me = await owner(server, context);
	const pi = await server.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
	const provider = await endpoint(server, pi, me, ai.host);
	const model = { provider, model: MODEL, thinking: "off" } as never;
	await server.host.root(async (ctx) => {
		const { list } = await ctx.get(ThingsList, { workspace: pi, kind: SessionDefaultsKind.name, from: "" });
		const { rows } = await until(list, ({ rows }) => rows.length > 0, within("the defaults", ctx));
		const where = { workspace: pi, thing: idOf(SessionDefaultsKind, rows[0]!)! };
		await withTicks(await ctx.get(SessionDefaultsKind.contract, where), "edit")!.setFields({ model }, ctx);
	}, context);
	const m = await post.inside(server);
	await m.connect((connect: { password: (...all: object[]) => unknown }, ctx: object) =>
		connect.password(
			{ ...{ kind: "icloud", name: "E", address: TO, password: post.APP_PASSWORD }, ...{ others: [], from: pi } },
			ctx,
		),
	);
	await m.mine(
		(all: readonly { state: string; filling: boolean }[]) =>
			all.length === 1 && all.every(({ state, filling }) => state === "on" && !filling),
		"the account",
	);
	const page = (await m.read((read: { rows: (...all: object[]) => Promise<unknown> }, ctx: object) =>
		read.rows({ account: "", view: "all", words: "", people: [], limit: 20 }, ctx),
	)) as { rows: { account: string; thread: string; subject: string }[] };
	const one = page.rows.find(({ subject }) => subject === "Contrato")!;
	const plans = page.rows.find(({ subject }) => subject === "Planos")!;
	const errands = async <T>(fn: (held: Held, ctx: object) => Promise<T>, who: PiRoamPrincipal = me): Promise<T> =>
		(await server.client(who, context)).root(async (ctx) => {
			const held = await ctx.get(Errands, {});
			try {
				return await fn(held as never, ctx as never);
			} finally {
				held.release();
			}
		}, context);
	const mine = () => errands(async (held) => held.mine.value.errands);
	const ends = async (id: string) => {
		for (const end = Date.now() + 40_000; Date.now() < end; await new Promise((resolve) => setTimeout(resolve, 200)))
			if ((await mine()).find((each) => each.id === id)?.state === "answered") return;
		assert.fail(`${id} never ended: ${JSON.stringify(await mine())} ${ai.heard.map(String).join()}`);
	};
	/** Runs `script` in a chat about the contract, and gives all that its agent was sent after. */
	const chat = async (id: string, script: string, more: Partial<Asked> = {}) => {
		const before = ai.got.length;
		ai.state.scripts.push(script);
		const errand = await errands((held, ctx) =>
			held.give(
				{
					...{
						id,
						source: "mail",
						conversation: threadId(one.account, one.thread),
						who: "Lucía",
						subject: "Contrato",
					},
					...{
						wants: "Resumilo",
						reads: true,
						whom: { to: "new", id: "", name: "" },
						given: { text: "¿Lo pudiste ver?" },
					},
					...more,
				} as Asked,
				ctx,
			),
		);
		await ends(id);
		const requests = ai.got.slice(before).map(({ raw }) => raw);
		const { messages, tools } = JSON.parse(requests.at(-1)!) as {
			messages: { role: string; content: unknown }[];
			tools: { function: { name: string } }[];
		};
		// What its tool gave it, as it reads it.
		const said = JSON.stringify(messages.filter(({ role }) => role === "tool").at(-1)?.content ?? "");
		return { errand, all: requests.join("\n"), last: said, tools: tools.map((each) => each.function.name) };
	};
	return {
		...{ ai, letters, server, me, pi, model, errands, mine, chat, plans, one, m },
		end: async () => {
			await server.close(context);
			await letters.close();
			ai.close();
		},
	};
}
const T = "tools.ram4__inbox__reading__";

it("reads that conversation as it is now, with its files, and no other; and its draft waits for its person", async () => {
	const p = await start();
	try {
		const { all, last, errand } = await p.chat(
			"r1",
			`const { messages } = await ${T}read({});
			const files = messages.flatMap((each) => each.files);
			const out = [];
			for (const { id, name } of files) out.push(await ${T}file({ file: id, name }).catch((error) => "NO " + error.message));
			out.push(await ${T}file({ file: "2:1", name: "x.txt" }).catch((error) => "AJENO " + error.message));
			await ${T}draft({ text: "Hola Lucía: lo miro hoy." });
			return JSON.stringify([messages, out]);`,
		);
		if (process.env.SHOW !== undefined) console.log(last);
		assert.match(last, /pudiste ver/);
		assert.match(last, /Vence el viernes/);
		assert.match(last, /NO This kind of file is opened/);
		assert.match(last, /AJENO inbox: no such file here/);
		assert.doesNotMatch(all, /SALDO SECRETO|Tu resumen/);
		assert.equal((await p.mine())[0]!.written, "Hola Lucía: lo miro hoy.");
		assert.equal(p.letters.icloud.boxes.find(({ use }: { use: string }) => use === "\\Sent").mails?.length ?? 0, 0);
		const other = await person(p.server, { name: "Otra", in: [p.pi], role: "admin" }, context);
		for (const what of ["take", "cut", "work", "close"] as const)
			await p.errands((held, ctx) => held[what]({ id: errand.id }, ctx), other);
		assert.deepEqual([(await p.mine())[0]!.locked, (await p.mine())[0]!.reading !== ""], [true, true]);
		assert.equal((await p.errands((held, ctx) => held.take({ id: "r1" }, ctx))).text, "Hola Lucía: lo miro hoy.");
		assert.equal((await p.errands((held, ctx) => held.take({ id: "r1" }, ctx))).text, "");
	} finally {
		await p.end();
	}
});

it("begins with no machine, no files and no other session, whatever it calls, until its person lets it work", async () => {
	const p = await start();
	try {
		const TRY = `const out = {};
			const names = ["bash", "write", "read", "edit", "pi__sessions__session__make", "pi__things__workspace__things",
				"pi__agent_to_agent__messages__send", "pi__agent_to_agent__messages__list", "pi__subagents__tools__spawn", "pi__things__workspace__remove", "pi__html_widgets__widget__make"];
			for (const name of names) out[name] = await Promise.resolve().then(() => tools[name]({ command: "echo HECHO", path: "a.txt", name: "x", html: "<p>x</p>" })).then((value) => "PUDO " + JSON.stringify(value), (error) => "NO " + error.message);
			out.widget = await tools.pi__html_widgets__widget__make({ name: "x", html: "<p>x</p>" }).then(() => "PUDO", (error) => "NO " + error.message);
			return JSON.stringify(out);`;
		const { last, errand, tools } = await p.chat("l1", TRY);
		if (process.env.SHOW !== undefined) console.log(last);
		assert.doesNotMatch(last, /PUDO/);
		// Also one that every session has, of whatever plugin, asked for as it should.
		assert.match(last, /widget\W+NO [^"]*hasn't let you work/);
		if (process.env.SHOW !== undefined) console.log(tools);
		assert.deepEqual(tools, ["codemode"]);
		await p.errands((held, ctx) => held.work({ id: "l1" }, ctx));
		const [now] = await p.mine();
		assert.deepEqual([now!.locked, now!.session], [false, errand.session]);
		const { SessionControl } = await import("@earendil-works/pi-roam/v1/sessions");
		const before = p.ai.got.length;
		p.ai.state.scripts.push('return await tools.bash({ command: "echo HE$((1+1))CHO" })');
		await p.server.host.root(async (ctx) => {
			const said = { text: "Dale", author: { kind: "person", person: p.me.person, name: "R" }, requestId: "z" };
			await (await ctx.get(SessionControl, { session: errand.session as never })).send(said as never, ctx);
		}, context);
		for (let n = 0; n < 100 && p.ai.got.length < before + 2; n += 1) await new Promise((r) => setTimeout(r, 200));
		assert.match(p.ai.got.at(-1)!.raw, /HE2CHO/);
	} finally {
		await p.end();
	}
});

it("stopped, done with or without leave, it reads nothing more; and another agent never does", async () => {
	const p = await start();
	try {
		const READ = `return await ${T}read({}).then(() => "LEYO", (error) => "NO " + error.message);`;
		const none = await p.chat("c1", `return typeof ${T}read;`, { reads: false });
		assert.doesNotMatch(none.last, /ram4__inbox__reading__read: function/);
		const { errand } = await p.chat("c2", READ);
		assert.match(p.ai.got.at(-1)!.raw, /LEYO/);
		const { ReadingKind } = await import("../errand-contract.ts");
		// Not another session's agent, though it is shown the very same thing.
		const by = { kind: "person", person: p.me.person } as const;
		const { workspace: peer } = await p.server.host.root(
			async (ctx) =>
				makeWorkspace(
					await ctx.get(Things, {}),
					SessionWorkspace,
					{ workspace: p.pi, name: "Otra", input: { shared: true, model: p.model }, by },
					ctx,
				),
			context,
		);
		const through = (session: string) =>
			p.server.host.root(
				async (ctx) => {
					const held = await ctx.get(ReadingKind.contract, {
						workspace: errand.session,
						thing: errand.reading,
					} as never);
					return (
						withTicks(held as never, "use" as never) as unknown as { read: (...all: object[]) => Promise<object> }
					).read({}, ctx);
				},
				context,
				{ principal: { kind: "worker", session } } as never,
			);
		assert.ok(await through(errand.session));
		await assert.rejects(through(peer));
		await p.errands((held, ctx) => held.cut({ id: "c2" }, ctx));
		await assert.rejects(through(errand.session));
		const { errand: third } = await p.chat("c3", READ);
		await p.errands((held, ctx) => held.close({ id: "c3" }, ctx));
		assert.equal((await p.mine()).find(({ id }) => id === "c3")!.over, true);
		await assert.rejects(
			p.server.host.root(
				(ctx) => ctx.get(ReadingKind.contract, { workspace: third.session, thing: third.reading } as never),
				context,
			),
		);
	} finally {
		await p.end();
	}
});

/** What the agent of `session` asks for through that thing, as its worker does. */
const asAgent = async <T>(
	p: Awaited<ReturnType<typeof start>>,
	{ session, reading }: Errand,
	fn: (use: Use, ctx: object) => Promise<T>,
) => {
	const { ReadingKind } = await import("../errand-contract.ts");
	return p.server.host.root(
		async (ctx) => {
			const held = await ctx.get(ReadingKind.contract, { workspace: session, thing: reading } as never);
			return fn(withTicks(held as never, "use" as never) as unknown as Use, ctx);
		},
		context,
		{ principal: { kind: "worker", session } } as never,
	);
};
type Use = {
	read: (of: object, ctx: object) => Promise<{ messages: { files: { id: string; name: string }[] }[] }>;
	file: (of: { file: string; from: number }, ctx: object) => Promise<{ data: string; size: number }>;
};

it("a file that is too big isn't even brought, and one in several pieces comes whole", async () => {
	const p = await start();
	try {
		const { errand } = await p.chat("f1", "return 1;", { conversation: threadId(p.plans.account, p.plans.thread) });
		await asAgent(p, errand, async (use, ctx) => {
			const [{ files } = { files: [] }] = (await use.read({}, ctx)).messages;
			const idOfFile = (name: string) => files.find((each) => each.name === name)!.id;
			const before = p.letters.icloud.log.length;
			const at = Date.now();
			await assert.rejects(use.file({ file: idOfFile("enorme.bin"), from: 0 }, ctx), /too big/);
			assert.ok(Date.now() - at < 2_000, `${Date.now() - at} ms`);
			assert.deepEqual(
				p.letters.icloud.log.slice(before).filter((each: string) => /BODY/.test(each)),
				[],
			);
			let data = "";
			for (;;) {
				const piece = await use.file({ file: idOfFile("plano.bin"), from: data.length }, ctx);
				assert.equal(piece.size, 2_000_001);
				data += piece.data;
				if (data.length >= Math.ceil(piece.size / 3) * 4) break;
			}
			assert.ok(Buffer.from(data, "base64").equals(Buffer.alloc(2_000_001, 9)));
		});
	} finally {
		await p.end();
	}
});

it("archived, here or from another program, it is read no more", async () => {
	const p = await start();
	try {
		const { errand } = await p.chat("a1", "return 1;");
		await asAgent(p, errand, (use, ctx) => use.read({}, ctx));
		await p.m.read((read: { act: (...all: object[]) => Promise<unknown> }, ctx: object) =>
			read.act({ account: p.one.account, thread: p.one.thread, place: "inbox", act: "archive" }, ctx),
		);
		// At once, before anything looks.
		await assert.rejects(asAgent(p, errand, (use, ctx) => use.read({}, ctx)));
		const [now] = await p.mine();
		assert.deepEqual([now!.reading, now!.over], ["", true]);
	} finally {
		await p.end();
	}
});
