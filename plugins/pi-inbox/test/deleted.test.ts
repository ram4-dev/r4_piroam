// What is deleted, or left out, takes with it what was kept of it; and what is only not here any more, doesn't. Through
// the real Mail and WhatsApp on this machine, with everybody in it invented.
import assert from "node:assert/strict";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { testServer } from "@earendil-works/pi-roam/v1/testing";
import { Feedback } from "../feedback.contract.ts";

const PLUGINS = fileURLToPath(new URL("../../", import.meta.url));
const phone = await import(join(PLUGINS, "pi-whatsapp/test/world.ts"));
const post = await import(join(PLUGINS, "pi-mail/test/world.ts"));
const { mail } = await import(join(PLUGINS, "pi-mail/test/imap-server.ts"));
const { proto } = await import(join(PLUGINS, "pi-whatsapp/vendor/whatsapp-libs.cjs"));
const { threadId } = await import(join(PLUGINS, "pi-mail/route.ts"));
const { ANA, HISTORY, message } = phone;
const MINE = "nadie.de.prueba@icloud.com";
const LATER = Date.now() + 60_000;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
/** More than it takes to be told and swept. */
const SWEPT = 7_000;

async function start() {
	const out = phone.outside();
	const letters = await post.outside();
	const plugins = ["pi-inbox", "pi-whatsapp", "pi-mail"].map((name) => join(PLUGINS, name));
	const server = await testServer({ plugins }, context);
	const wa = await phone.inside(server);
	const m = await post.inside(server);
	type Ctx = Parameters<Parameters<typeof server.host.root>[0]>[0];
	const hold = (ctx: Ctx) => ctx.get(Feedback, {});
	const mine = async <T>(fn: (held: Awaited<ReturnType<typeof hold>>, ctx: Ctx) => Promise<T>): Promise<T> =>
		(await server.client(wa.owner, context)).root(async (ctx) => {
			const held = await hold(ctx as Ctx);
			try {
				return await fn(held, ctx as Ctx);
			} finally {
				held.release();
			}
		}, context);
	const say = (source: "mail" | "whatsapp", conversation: string, came = LATER) =>
		mine((held, ctx) =>
			held.answer(
				{ ...{ source, conversation, came, marked: "no", rule: "none", reason: "" }, important: true, raise: true },
				ctx,
			),
		);
	const kept = (id: string) =>
		mine(async (held, ctx) => {
			const { rows } = await held.page({ wrong: false, skip: 0, limit: 500 }, ctx);
			const row = rows.find((each) => each.id === id);
			assert.ok(row, "what they said stays");
			assert.deepEqual([row.marked, row.important], ["no", true]);
			return { kept: row.kept, words: `${row.from}${row.subject}${row.text}`, raised: row.raised };
		});
	const until = async (what: string, is: () => Promise<boolean>) => {
		for (const end = Date.now() + 30_000; Date.now() < end; await wait(100)) if (await is()) return;
		assert.fail(`never: ${what}; ${letters.heard.slice(-3).join("; ")}`);
	};
	const connected = async (kind: "icloud" | "gmail", subjects: string[]) => {
		const to = kind === "icloud" ? MINE : "nadie.de.prueba@gmail.com";
		const all = subjects.map((subject) =>
			letters[kind].arrive(mail("Lucía Paz <lucia@cliente.example>", subject, "¿Lo podés ver hoy?", { To: to })),
		);
		await m.connect((connect: { password: (...all: object[]) => unknown }, ctx: object) =>
			connect.password(
				{
					...{ kind, name: "Estudio", address: to },
					password: kind === "icloud" ? post.APP_PASSWORD : post.GOOGLE_PASSWORD,
					...{ others: [], from: m.pi },
				},
				ctx,
			),
		);
		type Row = { account: string; thread: string; subject: string; start: string; at: number };
		type Read = { rows: (...all: object[]) => Promise<{ rows: Row[] }> };
		const rows = (): Promise<Row[]> =>
			m.read(async (read: Read, ctx: object) => {
				const ask = { account: "", view: "all", words: "", people: [], limit: 50 };
				return (await read.rows(ask, ctx)).rows.filter(({ start }) => start !== "");
			});
		await until("the mails", async () => (await rows()).length === subjects.length);
		const listed = await rows();
		return subjects.map((subject, n) => {
			const { account, thread, at } = listed.find((each) => each.subject === subject)!;
			return { mail: all[n], account, thread, at, id: threadId(account, thread) as string };
		});
	};
	return {
		...{ out, letters, wa, m, say, kept, until, mine },
		here: async (id: string) => {
			const { kept: now, words, raised } = await kept(id);
			assert.ok(now === "text" && words !== "" && raised !== "", JSON.stringify({ now, words, raised }));
		},
		/** Nothing of whose it was is left. */
		goes: async (id: string, how: string) => {
			await until(how, async () => (await kept(id)).kept === how);
			assert.deepEqual(await kept(id), { kept: how, words: "", raised: "" });
			assert.deepEqual(
				(await mine((held, ctx) => held.raised({}, ctx))).filter((each) => each.id === id),
				[],
			);
		},
		link: async (history: () => object = HISTORY) => {
			await wa.connect((connect: { link: (...all: object[]) => unknown }, ctx: object) => connect.link({}, ctx));
			await wa.mine((line: { qr?: unknown }) => line.qr !== undefined, "the QR");
			await out.scan();
			await out.emit("messaging-history.set", history());
			await wa.mine((line: { state: string }) => line.state === "on", "linked");
		},
		account: async (...subjects: string[]) => connected("icloud", subjects),
		gmail: async (...subjects: string[]) => connected("gmail", subjects),
		/** iCloud tells nothing by itself, and is asked every two minutes: another connection sees it now. */
		look: async () => letters.icloud.cutAll(),
		end: async () => {
			await server.close(context);
			await letters.close();
			out.end();
		},
	};
}
const run = (name: string, fn: (p: Awaited<ReturnType<typeof start>>) => Promise<void>) =>
	it(name, async () => {
		const p = await start();
		try {
			await fn(p);
		} finally {
			await p.end();
		}
	});
const NEW = "5491100000031@s.whatsapp.net";
const LID = "888000111@lid";

run(
	"of WhatsApp: a message, a chat, one taken back, one muted by its other name, and the phone unlinked",
	async (p) => {
		await p.link();
		const chat = async (jid: string, id: string) => {
			await p.out.emit("chats.upsert", [{ id: jid, unreadCount: 0 }]);
			await p.out.arrive(message(jid, "¿me confirmás los 3 turnos?", { id }));
			const { id: one, raised } = await p.say("whatsapp", jid);
			assert.equal(raised, true);
			await p.here(one);
			return one;
		};
		const [erased, revoked, dropped] = [`${NEW}`, NEW.replace("31@", "32@"), NEW.replace("31@", "33@")];
		const one = await chat(erased, "E1");
		const two = await chat(revoked, "R1");
		const three = await chat(dropped, "D1");
		const four = await chat(LID, "L1");
		const last = await chat(NEW.replace("31@", "35@"), "U1");
		await p.out.emit("messages.delete", { keys: [{ remoteJid: erased, id: "E1" }] });
		await p.goes(one, "gone");
		await p.out.emit("messages.update", [
			{
				key: { remoteJid: revoked, fromMe: false, id: "R1" },
				update: { message: null, messageStubType: proto.WebMessageInfo.StubType.REVOKE },
			},
		]);
		await p.goes(two, "gone");
		await p.out.emit("chats.delete", [dropped]);
		await p.goes(three, "gone");
		// It writes again: what is answered now is of the new chat.
		await p.here(await chat(dropped, "D2"));
		// Known by its phone since, and muted by that name.
		const known = NEW.replace("31@", "34@");
		await p.out.emit("lid-mapping.update", { lid: LID, pn: known });
		await p.here(four);
		await p.wa.read((read: { mute: (...all: object[]) => unknown }, ctx: object) =>
			read.mute({ chat: known, until: -1 }, ctx),
		);
		await p.out.emit("chats.update", [{ id: known, muteEndTime: -1 }]);
		await p.goes(four, "out");
		// Of one that is muted, nothing is raised nor its number written down.
		const muted = await p.say("whatsapp", known, LATER + 1);
		assert.equal(muted.raised, false);
		assert.deepEqual(await p.kept(muted.id), { kept: "out", words: "", raised: "" });
		await p.here(last);
		await p.wa.read((read: { unlink: (...all: object[]) => unknown }, ctx: object) => read.unlink({}, ctx));
		await p.goes(last, "gone");
	},
);

run("of WhatsApp, a copy that is cut short, has no connection or is linked again is no deletion", async (p) => {
	await p.link();
	const { id } = await p.say("whatsapp", ANA);
	await p.here(id);
	await p.out.close(408);
	await wait(SWEPT);
	await p.here(id);
	// The phone let it go: the copy is emptied and made again, with less than there was.
	await p.out.close(401);
	await p.wa.mine((line: { state: string }) => line.state === "stopped", "let go");
	await p.wa.connect((connect: { link: (...all: object[]) => unknown }, ctx: object) => connect.link({}, ctx));
	await p.wa.mine((line: { qr?: unknown }) => line.qr !== undefined, "another QR");
	await wait(SWEPT);
	await p.here(id);
	await p.out.scan();
	await p.out.emit("messaging-history.set", { ...HISTORY(), messages: [], chats: [] });
	await wait(SWEPT);
	await p.here(id);
});

run("of Mail: thrown away here or in the phone, deleted for good, and the account removed", async (p) => {
	const [here, there, never, stays] = await p.account("Uno", "Dos", "Tres", "Cuatro");
	const ids: string[] = [];
	for (const each of [here!, there!, never!, stays!]) ids.push((await p.say("mail", each.id, each.at)).id);
	for (const id of ids) await p.here(id);
	const { icloud } = p.letters;
	const inbox = icloud.box("INBOX");
	await p.m.read((read: { act: (...all: object[]) => unknown }, ctx: object) =>
		read.act({ account: here!.account, thread: here!.thread, place: "inbox", act: "trash" }, ctx),
	);
	await p.goes(ids[0]!, "gone");
	// In the phone: to the trash, and for good.
	icloud.enter(icloud.box("Trash"), there!.mail);
	icloud.leave(inbox, there!.mail);
	await p.look();
	await p.goes(ids[1]!, "gone");
	icloud.leave(inbox, never!.mail);
	await p.look();
	await p.goes(ids[2]!, "gone");
	await p.here(ids[3]!);
	await p.m.read((read: { remove: (...all: object[]) => unknown }, ctx: object) =>
		read.remove({ account: stays!.account }, ctx),
	);
	await p.goes(ids[3]!, "gone");
});

run(
	"of Mail, one moved, one whose folder is counted anew, and one that can't be asked for are no deletion",
	async (p) => {
		const [moved, filed, older, doubt] = await p.account("Uno", "Dos", "Tres", "Cuatro");
		const ids: string[] = [];
		for (const each of [moved!, filed!, older!, doubt!]) ids.push((await p.say("mail", each.id, each.at)).id);
		const { icloud } = p.letters;
		const inbox = icloud.box("INBOX");
		// To a folder that was never looked at here, and archived from here.
		icloud.enter(icloud.add("Obras 2027"), moved!.mail);
		icloud.leave(inbox, moved!.mail);
		await p.look();
		await p.m.read((read: { act: (...all: object[]) => unknown }, ctx: object) =>
			read.act({ account: filed!.account, thread: filed!.thread, place: "inbox", act: "archive" }, ctx),
		);
		await wait(SWEPT);
		await p.here(ids[0]!);
		await p.here(ids[1]!);
		// The server says no when it is looked for: it isn't known.
		icloud.state.no = /SEARCH.*HEADER/i;
		icloud.leave(inbox, doubt!.mail);
		await p.look();
		await wait(SWEPT);
		await p.here(ids[3]!);
		icloud.state.no = undefined;
		// The copy starts again, and what was there isn't among what it takes: the server has it, or nobody said it hasn't.
		inbox.validity += 100;
		inbox.mails = inbox.mails.filter((each: unknown) => each !== older!.mail);
		icloud.cutAll();
		await wait(SWEPT);
		await p.here(ids[2]!);
		p.letters.offline(true);
		icloud.cutAll();
		await wait(SWEPT);
		for (const id of ids) await p.here(id);
	},
);

run("of a Gmail that hides «All Mail», one archived in the phone is no deletion; one in the trash is", async (p) => {
	const { gmail } = p.letters;
	gmail.state.hidden.add("[Gmail]/All Mail");
	const [archived, thrown] = await p.gmail("Uno", "Dos");
	const ids: string[] = [];
	for (const each of [archived!, thrown!]) ids.push((await p.say("mail", each.id, each.at)).id);
	const inbox = gmail.box("INBOX");
	const away = async (one: { mail: unknown }) => {
		gmail.leave(inbox, one.mail);
		gmail.cutAll();
	};
	await away(archived!);
	await wait(SWEPT);
	await p.here(ids[0]!);
	await p.m.read((read: { act: (...all: object[]) => unknown }, ctx: object) =>
		read.act({ account: thrown!.account, thread: thrown!.thread, place: "inbox", act: "trash" }, ctx),
	);
	await p.goes(ids[1]!, "gone");
	await p.here(ids[0]!);
	// In sight again, and in it: known to be there.
	gmail.state.hidden.clear();
	gmail.cutAll();
	await wait(SWEPT);
	await p.here(ids[0]!);
});
