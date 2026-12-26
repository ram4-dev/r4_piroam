// The files of a collie's pieces on a real server: from its machine to its owner's page, whom their addresses serve, and
// that each is on the disk for as long as something shows it, and no longer.
import assert from "node:assert/strict";
import { mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import { BACKGROUND_CONTEXT as context, type SessionId, Workspace, withTicks } from "@earendil-works/pi-roam/v1";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { AgentConversation, SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import { callAnswer, type PagePerson, person, ROOT_CONVERSATION } from "@earendil-works/pi-roam/v1/testing";
import { UNSHOWN_MS } from "../you-disk.ts";
import { type Media, MOST_BYTES, PART_BYTES } from "../you-media.ts";
import { type Aboard, asServer, captain, close, folder, one, owner, restart, start, t } from "./world.ts";
import {
	asAgents,
	asCode,
	asPerson,
	clearCopy,
	inStore,
	openYou,
	pieceOf,
	pieces,
	say,
	show,
	talkWhen,
} from "./you-world.ts";

/** Files of `size` bytes, each `seed` another one. */
const made = (head: string, size: number, seed: number) => {
	const all = Buffer.alloc(size, seed);
	all.write(head, "latin1");
	return all;
};
const png = (seed = 0, size = 2_000) => made("\x89PNG\r\n\x1a\n", size, seed);
const mp4 = (seed = 0, size = 2_000) => made("\0\0\0\x14ftypisom\0\0\x02\0mp42", size, seed);

type Sent = { readonly as?: Media; readonly who?: Aboard; readonly upload?: string; readonly from?: number };
/** Sends `bytes` as the collie does; answers how it is kept. */
async function send(bytes: Buffer, { as = "image", who = one, upload = "u", from = 0 }: Sent = {}): Promise<string> {
	for (let at = from; ; at += PART_BYTES) {
		const part = { upload, as, size: bytes.length, at, bytes: bytes.subarray(at, at + PART_BYTES) };
		const came = await asAgents((you, ctx) => you.upload(part, ctx), undefined, who);
		if (came.kind === "kept") return came.kept;
		assert.equal(came.kind, "more");
	}
}
const showing = async (id: string, files: readonly Buffer[], who: Aboard = one) => {
	const kept: string[] = [];
	for (const file of files) kept.push(await send(file, { who }));
	const piece = { id, kind: "images", title: "Fotos", files: files.map((_, at) => ({ path: `${at}.png` })) };
	await asAgents((you, ctx) => you.show({ piece, kept }, ctx), undefined, who);
	return kept;
};
const onDisk = async () => (await readdir(join(t.dataDir, "ram4.captains", "you")).catch(() => [])).sort();

/** `who` with a sign-in of their own, as at their page. */
const signedIn = async (who: PagePerson = owner): Promise<PagePerson> => {
	const { signIn } = await asServer(async (ctx) =>
		(await ctx.get(SignIns, {})).issue(
			{ person: who.person, name: who.name, provider: "test", subject: who.person, label: "Test", kind: "browser" },
			ctx,
		),
	);
	return { ...who, signIn } as PagePerson;
};
const address = async (kept: string, reader: PagePerson, who: Aboard = one) =>
	(await asPerson((you, ctx) => you.address({ kept }, ctx), { person: reader, who })).url;
const load = (url: string, headers: Record<string, string> = {}) =>
	fetch(`http://127.0.0.1:${t.port}${url}`, { headers });
const bodyOf = async (answer: Response) => Buffer.from(await answer.arrayBuffer());

beforeEach(openYou);
afterEach(async () => {
	mock.timers.reset();
	try {
		await close();
	} finally {
		await clearCopy();
	}
});

describe("a piece's files", () => {
	it("come from the collie's machine and play on its owner's page", async () => {
		const [picture, video] = [png(1, 700_000), mp4(2, 3 * 1024 * 1024 + 5)];
		await writeFile(join(folder, "foto.jpg"), picture);
		await writeFile(join(folder, "reserva.mp4"), video);
		await writeFile(join(folder, "trampa.png"), "<!doctype html><script>alert(1)</script>");
		const who = await captain("Shows", "Go.", [
			// Where it works, and by its whole path; it is what is in it, not its name.
			callAnswer("show", { id: "foto", kind: "images", title: "La pantalla", files: [{ path: "foto.jpg" }] }),
			callAnswer("show", {
				id: "video",
				kind: "video",
				title: "Reservar",
				files: [{ path: join(folder, "reserva.mp4") }],
			}),
			callAnswer("show", { id: "mala", kind: "images", title: "Otra", files: [{ path: "trampa.png" }] }),
			callAnswer("show", { id: "nada", kind: "images", title: "Otra", files: [{ path: "no-esta.png" }] }),
			callAnswer("show", { id: "al-reves", kind: "video", title: "Otra", files: [{ path: "foto.jpg" }] }),
			"Done.",
		]);
		await rests(who.captain);
		assert.deepEqual((await pieces(who)).map(({ piece }) => piece.id).sort(), ["foto", "video"]);
		const told = JSON.stringify(await results(who.captain));
		assert.match(told, /Not shown\. files 1, trampa\.png: not an image this chat shows; send it as PNG/);
		assert.match(told, /Not shown\. files 1, no-esta\.png: /);
		assert.match(told, /Not shown\. files 1, foto\.jpg: not a video this chat shows; send it as MP4 or WebM/);
		const page = await signedIn();
		for (const [id, type, bytes] of [
			["foto", "image/png", picture],
			["video", "video/mp4", video],
		] as const) {
			const [file] = (await pieceOf(id, who)).piece.files!;
			const answer = await load(await address(file!.kept!, page, who));
			assert.deepEqual([answer.status, answer.headers.get("content-type")], [200, type]);
			assert.ok((await bodyOf(answer)).equals(bytes), `${id} as it was`);
		}
		assert.equal((await onDisk()).length, 2);
	});

	it("are served in parts, as something that can't run, and stay private", async () => {
		const video = mp4(3, 1_500_000);
		const kept = await send(video, { as: "video" });
		const piece = { id: "v", kind: "video", title: "Reservar", files: [{ path: "v.mp4", kept: "f".repeat(64) }] };
		await asAgents((you, ctx) => you.show({ piece, kept: [kept] }, ctx));
		assert.deepEqual((await pieceOf("v")).piece.files, [{ path: "v.mp4", kept }], "kept is never the model's word");
		const url = await address(kept, await signedIn());
		assert.match(url, /^\/x\/ram4\.captains\//);
		const part = await load(url, { range: "bytes=1000-1999" });
		assert.deepEqual([part.status, part.headers.get("content-range")], [206, "bytes 1000-1999/1500000"]);
		assert.ok((await bodyOf(part)).equals(video.subarray(1000, 2000)));
		const tail = await load(url, { range: "bytes=-10" });
		assert.ok((await bodyOf(tail)).equals(video.subarray(-10)));
		const past = await load(url, { range: "bytes=1500000-" });
		assert.deepEqual([past.status, past.headers.get("content-range")], [416, "bytes */1500000"]);
		const whole = await fetch(`http://127.0.0.1:${t.port}${url}`, { method: "HEAD" });
		const header = (name: string) => whole.headers.get(name) ?? "";
		assert.equal(header("accept-ranges"), "bytes");
		assert.equal(header("x-content-type-options"), "nosniff");
		assert.equal(header("content-disposition"), "inline");
		assert.match(header("cache-control"), /^private\b/);
		assert.match(header("content-security-policy"), /default-src 'none'.*sandbox/);
		const folderOf = join(t.dataDir, "ram4.captains", "you");
		assert.equal((await stat(folderOf)).mode & 0o777, 0o700);
		assert.equal((await stat(join(folderOf, kept))).mode & 0o777, 0o600);
	});

	it("are shown to who signed for that one, that day, and reads that chat still: a bare 404 to the rest", async () => {
		const [mine, other] = await showing("a", [png(1), png(2)]);
		const two = await captain("Two");
		const [theirs] = await showing("b", [png(3)], two);
		const page = await signedIn();
		const url = await address(mine!, page);
		assert.equal((await load(url)).status, 200);
		const [path, query] = url.split("?") as [string, string];
		const swapped = path.replace(mine!, other!);
		const elsewhere = path.replace(one.logbook, two.logbook).replace(one.home, two.home);
		const nothing = async (at: string, why: string, headers: Record<string, string> = {}) => {
			const answer = await load(at, headers);
			assert.deepEqual([answer.status, await answer.text()], [404, "Not Found"], why);
		};
		await nothing(path, "nobody signed in");
		await nothing(`${path}?${query.slice(0, -4)}AAAA`, "a signature of nobody's");
		await nothing(`${swapped}?${query}`, "signed for another file");
		await nothing(`${elsewhere}?${query}`, "signed for another collie's");
		const token = { authorization: `Bearer ${t.token(owner)}` };
		assert.equal((await load(path, token)).status, 200, "the owner by a sign-in of theirs");
		await nothing(path.replace(mine!, theirs!), "another collie's file by this one", token);
		await nothing(path.replace(mine!, "a".repeat(64)), "no file of anybody's", token);
		// A name that leads elsewhere doesn't get here.
		assert.equal((await load(path.replace(mine!, encodeURIComponent("../secreto")), token)).status, 400);
		await assert.rejects(address(theirs!, page), /not here any more/);
		await assert.rejects(
			asPerson((you, ctx) => you.address({ kept: mine! }, ctx)),
			/signed in/,
		);
		await assert.rejects(
			asAgents((you, ctx) => you.address({ kept: mine! }, ctx)),
			/signed in/,
		);

		// One that is gone from the disk alone.
		const lost = await address(other!, page);
		await rm(join(t.dataDir, "ram4.captains", "you", other!));
		await nothing(lost, "a file that isn't there");

		// Who may no longer read the chat, with an address from when they did.
		const lee = await signedIn(await person(t, { name: "Lee", in: [one.home], role: "viewer" }, context));
		const was = await address(mine!, lee);
		assert.equal((await load(was)).status, 200);
		await asServer(async (ctx) => {
			const party = { kind: "person", person: lee.person } as const;
			await withTicks(await ctx.get(Workspace, { workspace: one.home }), "share")!.setRole(
				{ party, role: "none" },
				ctx,
			);
		});
		await nothing(was, "a reader no more");
		mock.timers.enable({ apis: ["Date"], now: Date.now() + 24 * 60 * 60_000 + 1_000 });
		await nothing(url, "a day later");
	});

	it("are sent by the collie alone, whole and no larger than fits", async () => {
		const sheep = await start(one);
		const part = { upload: "x", as: "image" as const, size: 2_000, at: 0, bytes: png() };
		await assert.rejects(
			asAgents((you, ctx) => you.upload(part, ctx), sheep),
			/only the collie/,
		);
		await assert.rejects(
			asPerson((you, ctx) => you.upload(part, ctx)),
			/only the collie/,
		);
		await assert.rejects(asCode((you, ctx) => you.upload(part, ctx)));
		const upload = (more: Partial<Omit<typeof part, "as">> & { as?: Media }) =>
			asAgents((you, ctx) => you.upload({ ...part, ...more }, ctx));
		await assert.rejects(upload({ size: MOST_BYTES.image + 1 }), /9 MB, and at most 8 MB fit/);
		await assert.rejects(upload({ as: "video", bytes: mp4(), size: MOST_BYTES.video + 1 }), /at most 40 MB fit/);
		await assert.rejects(upload({ bytes: Buffer.from("<html>") }), /not an image/);
		await assert.rejects(upload({ size: 1_000 }), /not as long as/);
		assert.deepEqual(await upload({ at: 5 }), { kind: "again" }, "a part of nothing");
		await assert.rejects(
			asAgents((you, ctx) =>
				you.show(
					{ piece: { id: "a", kind: "images", title: "A", files: [{ path: "a" }] }, kept: ["e".repeat(64)] },
					ctx,
				),
			),
			/has them no more/,
		);
		assert.deepEqual([await onDisk(), await pieces()], [[], []]);
	});
});

describe("what is on the disk", () => {
	it("goes with the last piece that shows it", async () => {
		const [a, b] = await showing("one", [png(1), png(2)]);
		assert.deepEqual(await onDisk(), [a, b].sort());
		await showing("two", [png(1)]);
		const two = await captain("Two");
		await showing("theirs", [png(2)], two);
		// Replaced: what another piece or another collie shows stays.
		const [c] = await showing("one", [png(3)]);
		assert.deepEqual(await onDisk(), [a, b, c].sort());
		const drop = (id: string, who: Aboard) => asAgents((you, ctx) => you.drop({ id }, ctx), undefined, who);
		await drop("two", one);
		assert.deepEqual(await onDisk(), [b, c].sort());
		await drop("theirs", two);
		assert.deepEqual(await onDisk(), [c]);
		// The same piece in other words keeps its own.
		const again = { id: "one", kind: "images", title: "Otras palabras", files: [{ path: "x.png" }] };
		await asAgents((you, ctx) => you.show({ piece: again, kept: [c!] }, ctx));
		assert.deepEqual(await onDisk(), [c]);

		// An answer's too.
		await say("¿Cómo quedó?", "r1");
		await talkWhen((all) => all.every(({ sent }) => sent), "it sent");
		const reply = { id: "r", kind: "text", text: "Así.", about: "chat", files: [{ path: "x.png" }] };
		const d = await send(png(4));
		await asAgents((you, ctx) => you.show({ piece: reply, kept: [d] }, ctx));
		assert.deepEqual(await onDisk(), [c, d].sort());
		await show({ id: "r", kind: "text", text: "Mejor así.", about: "chat" });
		assert.deepEqual(await onDisk(), [c]);
		await inStore((store, ctx) => store.forget({ logbook: one.logbook }, ctx));
		assert.deepEqual(await onDisk(), []);
	});

	it("makes room: the oldest seen pieces lose their files, never one that waits", async () => {
		const seen = async (id: string) => {
			const { rev } = await pieceOf(id);
			await asPerson((you, ctx) => you.seen({ id, rev }, ctx));
		};
		const asks = { id: "asks", kind: "question", title: "¿Va?", actions: ["Sí", "No"], files: [{ path: "a.png" }] };
		const waits = await send(png(1));
		await asAgents((you, ctx) => you.show({ piece: asks, kept: [waits] }, ctx));
		const [old] = await showing("old", [png(2)]);
		const [read] = await showing("read", [png(3)]);
		await seen("read");
		await seen("asks");
		const logbook = one.logbook;
		const more = (seed: number, most: number) => {
			const part = { logbook, upload: `m${seed}`, as: "image" as const, size: 2_000, at: 0, bytes: png(seed), most };
			return inStore((store, ctx) => store.upload(part, ctx));
		};
		assert.ok((await more(4, 8_000)).kind === "kept");
		assert.equal((await onDisk()).length, 4);
		await more(5, 8_000);
		const now = await onDisk();
		assert.deepEqual(
			[now.length, now.includes(read!), now.includes(old!), now.includes(waits)],
			[4, false, true, true],
		);
		assert.deepEqual((await pieceOf("read")).piece.files, [{ path: "0.png" }], "the piece stays");
		await more(6, 8_000);
		assert.equal((await onDisk()).includes(old!), false);
		// What is left waits, or came just now.
		await assert.rejects(more(7, 8_000), /no room for it/);
		assert.deepEqual([(await onDisk()).length, (await onDisk()).includes(waits)], [4, true]);
	});

	it("keeps nothing of a file cut off by a restart, which is sent again from its start", async () => {
		const video = mp4(1, PART_BYTES + 10);
		const part = (at: number) => ({
			...{ upload: "cut", as: "video" as const, size: video.length, at },
			bytes: video.subarray(at, at + PART_BYTES),
		});
		const upload = (at: number) => asAgents((you, ctx) => you.upload(part(at), ctx));
		assert.deepEqual(await upload(0), { kind: "more" });
		assert.match((await onDisk())[0]!, /\.part$/);
		await restart();
		assert.deepEqual(await upload(PART_BYTES), { kind: "again" });
		await gone();
		const kept = await send(video, { as: "video", upload: "cut" });
		assert.deepEqual(await onDisk(), [kept]);
		assert.ok((await readFile(join(t.dataDir, "ram4.captains", "you", kept))).equals(video));
	});

	it("is swept: what was never shown in an hour, what stopped coming, and what nobody has", async () => {
		const [shown] = await showing("a", [png(1)]);
		await send(png(2));
		await asAgents((you, ctx) => you.upload({ upload: "half", as: "image", size: 4_000, at: 0, bytes: png(3) }, ctx));
		const tidy = () => inStore((store, ctx) => store.tidy(ctx));
		await tidy();
		assert.equal((await onDisk()).length, 3);
		const place = join(t.dataDir, "ram4.captains", "you");
		await mkdir(place, { recursive: true });
		await writeFile(join(place, "a".repeat(64)), "nobody's");
		await writeFile(join(place, "cut.part"), "nobody's");
		await tidy();
		assert.equal((await onDisk()).length, 3);
		mock.timers.enable({ apis: ["Date"], now: Date.now() + UNSHOWN_MS + 1_000 });
		await tidy();
		assert.deepEqual(await onDisk(), [shown]);
		mock.timers.reset();
		await writeFile(join(place, "b".repeat(64)), "nobody's");
		await restart();
		await gone(1);
		assert.deepEqual(await onDisk(), [shown]);
	});
});

/** Waits until the server's own sweep left `count` files. */
async function gone(count = 0) {
	for (let tries = 0; (await onDisk()).length > count; tries++) {
		assert.ok(tries < 300, `${await onDisk()}`);
		await new Promise((resolve) => setTimeout(resolve, 100));
	}
}

/** Waits until `session` answered and works no more. */
async function rests(session: SessionId) {
	for (let tries = 0; tries < 600; tries++) {
		const now = await asServer(async (ctx) =>
			(await ctx.get(SessionControl, { session })).answer({ entries: 100 }, ctx),
		);
		if (now.state === "idle" && now.answers.length > 0) return;
		await new Promise((resolve) => setTimeout(resolve, 100));
	}
	throw new Error("it never rested");
}

/** What its tools answered it. */
const results = (session: SessionId) =>
	asServer(async (ctx) => {
		const conversation = await ctx.get(AgentConversation, { session, conversation: ROOT_CONVERSATION });
		const { items } = await withTicks(conversation, "read")!.entries({ limit: 100, order: "ascending" }, ctx);
		type Message = { readonly role: string; readonly content: unknown };
		return (items as unknown as readonly { model?: readonly Message[] }[])
			.flatMap(({ model }) => model ?? [])
			.filter(({ role }) => role === "toolResult");
	});
