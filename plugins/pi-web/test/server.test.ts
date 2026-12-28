// On a real server of Pi: who adds a site, who opens it, what ends a visit, and what stays with the plugin off.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, beforeEach, it } from "node:test";
import {
	type Ctx,
	callerKeyOf,
	BACKGROUND_CONTEXT as context,
	type PiRoamPrincipal,
	type Reference,
	type SessionId,
	until,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { owner as machineOwner, person, type TestServer, testServer, within } from "@earendil-works/pi-roam/v1/testing";
import { Pins, type SiteId, SiteKind, Visit } from "../contract.ts";
import { Store } from "../store.ts";
import { setWorld } from "../world.ts";
import { DENIES, HOST, site } from "./site.ts";
import { add, as, asServer, CARRIER, carrier, handed, piOf, WEB, type Who } from "./world.ts";

let t: TestServer;
let pi: WorkspaceId;
let there: Awaited<ReturnType<typeof site>>;
let ana: Who;
let beto: Who;
let game: SiteId;
let isOpen = false;
const AWAY = { all: 1_500, each: 100 };
before(async () => {
	there = await site({
		"/lets": (_asked, answer) => void answer.writeHead(200, isOpen ? {} : DENIES).end("hello"),
		"/open": (_asked, answer) => void answer.writeHead(200).end("hello"),
	});
	setWorld({ ask: there.ask, away: AWAY });
	t = await testServer({ plugins: [WEB, CARRIER], leaveOut: ["radius"] }, context);
	pi = await piOf(t);
	ana = await machineOwner(t, context);
	beto = await person(t, { name: "Beto", in: [pi], role: "viewer" }, context);
	game = await add(t, ana, pi, `${HOST}/play/`, "🎮");
});
beforeEach(() => {
	carrier.ready = true;
});
after(async () => {
	await t.close(context);
	setWorld({});
	there.close();
});

/** The agent of a session `who` made in Pi. */
const agentOf = (who: Who) =>
	asServer(t, async (ctx) => {
		const by = { kind: "person", person: who.person } as const;
		const made = { workspace: pi, name: "Work", input: {}, by } as never;
		const { workspace } = await makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, made, ctx);
		return { kind: "worker", session: workspace as string as SessionId } as const;
	});
const PAGE = { framers: ["https://pi.example.org"], local: false, start: "", base: 0 };
const status = (url: string, cookie = "") =>
	fetch(url, { redirect: "manual", headers: { cookie } }).then(
		(answer) => answer.status,
		() => 0,
	);
const enter = async (url: string) =>
	(await fetch(url, { redirect: "manual" })).headers.get("set-cookie")!.split(";")[0]!;
/** `who` with the site open in a panel, for as long as `fn` lasts. */
const visiting = <T>(
	who: Who,
	fn: (open: {
		url: string;
		cookie: string;
		page: string;
		end: () => Promise<unknown>;
		held: Reference<typeof Visit>;
		ctx: Ctx<PiRoamPrincipal>;
	}) => Promise<T>,
	visit = randomBytes(16).toString("hex"),
) =>
	as(t, who, async (ctx) => {
		const held = await ctx.get(Visit, { workspace: pi, site: game, visit });
		try {
			const { url } = await held.open(PAGE, ctx);
			const cookie = await enter(url);
			await until(held.entered, (is) => is, within("the page", ctx));
			return await fn({
				url,
				cookie,
				page: `${new URL(url).origin}/game.js`,
				end: () => held.closed(ctx),
				held,
				ctx,
			});
		} finally {
			held.release();
		}
	});
const gone = async (page: string, cookie: string, most: number) => {
	const start = Date.now();
	while (Date.now() - start < most) {
		if ((await status(page, cookie)) !== 200) return Date.now() - start;
		await new Promise((resolve) => setTimeout(resolve, 25));
	}
	return Number.POSITIVE_INFINITY;
};

it("only an owner adds a site: not even an admin", async () => {
	const admin = await person(t, { name: "Caro", in: [pi], role: "admin" }, context);
	await assert.rejects(add(t, admin, pi, `${HOST}/play/`), /owner/);
	for (const address of ["127.0.0.1", "localhost:3000", `${HOST}/away`, `${HOST}/nothing`])
		await assert.rejects(add(t, ana, pi, address), address);
});

it("an agent gets nothing of a site, not even of an owner's own session", async () => {
	const agent = await agentOf(ana);
	const ticks = await asServer(t, async (ctx) => {
		const callerKey = callerKeyOf({ kind: "agent", session: agent.session });
		const answer = await (await ctx.get(Things, {})).answerOf({ workspace: pi, thing: game, callerKey }, ctx);
		return answer?.ticks ?? [];
	});
	assert.deepEqual(ticks, []);
	await assert.rejects(as(t, agent, (ctx) => ctx.get(Visit, { workspace: pi, site: game, visit: "2".repeat(32) })));
	await assert.rejects(as(t, agent, (ctx) => ctx.get(Pins, {})));
	await assert.rejects(add(t, agent, agent.session as string as WorkspaceId, `${HOST}/play/`));
});

it("a person who may see it opens it, and it closes with the panel", async () => {
	await visiting(beto, async ({ url, page, cookie, end }) => {
		assert.equal(await status(page), 403, "the address alone is of no use");
		assert.equal(await status(url), 403, "nor the ticket again");
		assert.equal(await status(page, cookie), 200);
		assert.equal(carrier.open.size, 1);
		assert.equal([...carrier.open.values()][0]!.opened?.kind, "person");
		await end();
		assert.equal(await status(page, cookie), 0, "nobody listens there");
	});
	await new Promise((resolve) => setTimeout(resolve, 50));
	assert.equal(carrier.open.size, 0);
});

it("a visit is of one person, and of pages of the web only", async () => {
	const visit = randomBytes(16).toString("hex");
	await visiting(
		ana,
		async () => {
			await assert.rejects(visiting(beto, async () => {}, visit));
			await as(t, ana, async (ctx) => {
				const held = await ctx.get(Visit, { workspace: pi, site: game, visit: "0".repeat(32) });
				for (const bad of [[], ["https://a.com; script-src *"], ["*"], ["https://a.com/x"], ["null"]])
					await assert.rejects(held.open({ ...PAGE, framers: bad }, ctx));
				held.release();
			});
		},
		visit,
	);
});

it("a browser that went away has a while to come back", async () => {
	const { page, cookie } = await visiting(ana, async (open) => open);
	assert.equal(await status(page, cookie), 200, "a reload doesn't cut it");
	const after = await gone(page, cookie, 5_000);
	assert.ok(after >= AWAY.all - 500 && after < 4_000, `closed after ${after} ms`);
});

it("without the right to open it, it closes at once", async () => {
	await visiting(beto, async ({ page, cookie, held, ctx: his }) => {
		assert.equal(await status(page, cookie), 200);
		await as(t, ana, async (ctx) => {
			const share = withTicks(await ctx.get(Workspace, { workspace: pi }), "share")!;
			await share.setRole({ party: { kind: "person", person: beto.person }, role: "none" }, ctx);
		});
		const after = await gone(page, cookie, 5_000);
		assert.ok(after < AWAY.all - 300, `closed after ${after} ms`);
		await assert.rejects(handed(held, { game: "after" }, his), "nor is a copy taken");
	});
});

it("without a way out it says so, and on this machine it needs none", async () => {
	carrier.ready = false;
	await assert.rejects(visiting(ana, async () => {}));
	await as(t, ana, async (ctx) => {
		const held = await ctx.get(Visit, { workspace: pi, site: game, visit: "1".repeat(32) });
		assert.match((await held.open({ ...PAGE, local: true }, ctx)).url, /^http:\/\/s[0-9a-f]+\.localhost:/);
		await held.closed(ctx);
		held.release();
	});
});

it("what is pinned and what is kept is each one's own, and goes when they say", async () => {
	await visiting(ana, async ({ held, ctx }) => {
		assert.deepEqual((await handed(held, { game: "level 3" }, ctx)).kind, "kept");
		assert.equal((await handed(held, { game: "late" }, ctx)).kind, "newer", "it doesn't start from that one");
		const big = await handed(held, { game: randomBytes(3_200_000).toString("base64") }, ctx, { base: 1 });
		assert.deepEqual([big.kind, big.rev], ["big", 1]);
		const { url } = await held.open(PAGE, ctx);
		const cookie = await enter(url);
		const script = await fetch(`${new URL(url).origin}/__pi-web/keeper.js`, { headers: { cookie } });
		assert.match(await script.text(), /"game":"level 3"/);
	});
	await as(t, ana, async (ctx) => {
		const held = await ctx.get(SiteKind.contract, { workspace: pi, thing: game });
		const read = withTicks(held, "read")!;
		await until(read.mine, ({ copy }) => copy?.size === 18, within("the copy", ctx));
		await read.pin({ on: true }, ctx);
		const pins = await ctx.get(Pins, {});
		await until(pins.pins, (now) => now.length === 1 && now[0]!.site === game, within("the pin", ctx));
		await read.pin({ on: false }, ctx);
		await until(pins.pins, (now) => now.length === 0, within("no pin", ctx));
		pins.release();
		held.release();
	});
	const text = (who: string) =>
		asServer(t, async (ctx) => (await (await ctx.get(Store, {})).copy({ site: game, person: who }, ctx)).text);
	assert.equal(await text(ana.person), '{"game":"level 3"}');
	assert.equal(await text(beto.person), "");
	// Deleted by the person, theirs and nobody else's.
	await asServer(t, async (ctx) =>
		(await ctx.get(Store, {})).keep(
			{ site: game, person: beto.person, text: "{}", base: 0, by: "b", seq: 1, at: 1 },
			ctx,
		),
	);
	await as(t, ana, async (ctx) => {
		const held = await ctx.get(SiteKind.contract, { workspace: pi, thing: game });
		await withTicks(held, "read")!.forget(ctx);
		await until(withTicks(held, "read")!.mine, ({ copy }) => copy === null, within("no copy", ctx));
		held.release();
	});
	assert.deepEqual([await text(ana.person), await text(beto.person)], ["", "{}"]);
	// Its number isn't used again: a panel from before doesn't start from the next one.
	await visiting(ana, async ({ held, ctx }) => {
		assert.deepEqual(
			(({ kind, rev }) => [kind, rev])(await handed(held, { game: "from before" }, ctx, { base: 1 })),
			["gone", 2],
		);
		assert.deepEqual((await handed(held, { game: "new" }, ctx, { base: 2 })).rev, 3);
		assert.equal((await handed(held, { game: "from before" }, ctx, { base: 1 })).kind, "newer");
	});
});

it("Pi's page may frame the bridge's addresses and the sites that go by themselves, while they are there", async () => {
	const framed = async () => {
		const { headers } = await fetch(`http://127.0.0.1:${t.port}/`);
		return /frame-src ([^;]*)/.exec(headers.get("content-security-policy") ?? "")?.[1] ?? "";
	};
	const until = async (is: (now: string) => boolean) => {
		for (let n = 0; n < 60 && !is(await framed()); n += 1) await new Promise((resolve) => setTimeout(resolve, 50));
		return (await framed()).split(" ");
	};
	assert.ok(!(await framed()).split(" ").includes("https:"));
	const { address } = carrier;
	carrier.address = () => "https://pub--a--b.relay.example.org";
	await as(t, ana, async (ctx) => {
		const held = await ctx.get(Visit, { workspace: pi, site: game, visit: "3".repeat(32) });
		await held.open(PAGE, ctx);
		await held.closed(ctx);
		held.release();
	});
	carrier.address = address;
	assert.ok((await until((now) => now.includes("relay"))).includes("https://*.relay.example.org"));
	const open = await add(t, ana, pi, `${HOST}/open`);
	assert.ok((await until((now) => now.includes(HOST))).includes(`https://${HOST}`));
	await as(t, ana, async (ctx) =>
		withTicks(await ctx.get(Workspace, { workspace: pi }), "move")!.removeThing({ thing: open }, ctx),
	);
	assert.ok(!(await until((now) => !now.includes(HOST))).includes(`https://${HOST}`));
});

it("a site is asked again how it can be seen once a day went by, and not before", async () => {
	const lets = await add(t, ana, pi, `${HOST}/lets`);
	const look = (later: number) =>
		as(t, ana, async (ctx) => {
			setWorld({ ask: there.ask, away: AWAY, now: () => Date.now() + later });
			const held = await ctx.get(SiteKind.contract, { workspace: pi, thing: lets });
			try {
				await withTicks(held, "read")!.check(ctx);
				return withTicks(held, "read")!.site.value.way;
			} finally {
				held.release();
			}
		});
	isOpen = true;
	const asked = () => there.asked.filter(({ url }) => url === "/lets").length;
	assert.equal(asked(), 1);
	assert.equal(await look(23 * 60 * 60_000), "bridge");
	assert.equal(asked(), 1);
	await look(25 * 60 * 60_000);
	assert.equal(asked(), 2);
	assert.equal(await look(25 * 60 * 60_000), "direct");
	assert.equal(asked(), 2, "and it is a day until the next");
	setWorld({ ask: there.ask, away: AWAY });
});

it("the store goes by the rule: over the one it started from, and no other", async () => {
	const own = { site: game, person: "somebody" };
	const keep = (text: string, by: string, seq: number, base: number) =>
		asServer(t, async (ctx) => (await ctx.get(Store, {})).keep({ ...own, text, base, by, seq, at: seq }, ctx));
	assert.deepEqual(await keep("one", "a", 1, 0), { kind: "kept", rev: 1, at: 1 });
	assert.deepEqual(await keep("two", "b", 2, 1), { kind: "kept", rev: 2, at: 2 });
	assert.deepEqual(await keep("late", "a", 3, 1), { kind: "newer", rev: 2, at: 2 });
	assert.deepEqual(await keep("two", "a", 3, 1), { kind: "kept", rev: 2, at: 2 }, "the same is no news");
	assert.deepEqual(await keep("three", "b", 3, 1), { kind: "kept", rev: 3, at: 3 }, "its confirmation got lost");
	assert.deepEqual(
		await keep("two", "b", 2, 1),
		{ kind: "kept", rev: 3, at: 3 },
		"one that gets there after a later one",
	);
	assert.equal((await keep("late", "a", 4, 3)).rev, 4);
});

it("a site that is deleted takes its copies along, and no other's", async () => {
	const other = await add(t, ana, pi, `${HOST}/play/`);
	const store = <T>(fn: (kept: Reference<typeof Store>, ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
		asServer(t, async (ctx) => fn(await ctx.get(Store, {}), ctx));
	for (const site of [game, other])
		for (const who of [ana.person, beto.person])
			await store(async (kept, ctx) => {
				const { rev } = await kept.copy({ site, person: who }, ctx);
				return kept.keep({ site, person: who, text: `{"of":"${who}"}`, base: rev, by: "z", seq: 1, at: 1 }, ctx);
			});
	await as(t, ana, async (ctx) =>
		withTicks(await ctx.get(Workspace, { workspace: pi }), "move")!.removeThing({ thing: other }, ctx),
	);
	const text = (site: SiteId, who: string) =>
		store(async (kept, ctx) => (await kept.copy({ site, person: who }, ctx)).text);
	for (let n = 0; n < 100 && (await text(other, ana.person)) !== ""; n += 1)
		await new Promise((resolve) => setTimeout(resolve, 50));
	assert.deepEqual([await text(other, ana.person), await text(other, beto.person)], ["", ""]);
	for (const who of [ana.person, beto.person]) assert.equal(await text(game, who), `{"of":"${who}"}`);
});

it("a Pi that stops with a panel open closes its address as it starts again, and has the copy", async () => {
	await asServer(t, async (ctx) => {
		const store = await ctx.get(Store, {});
		const own = { site: game, person: ana.person };
		const { rev: base } = await store.copy(own, ctx);
		await store.keep({ ...own, text: '{"game":"level 4"}', base, by: "x", seq: 1, at: 1 }, ctx);
	});
	const open = await visiting(ana, async (now) => now);
	assert.equal(carrier.open.size, 1);
	t = await t.restart(context);
	assert.equal(await status(open.page, open.cookie), 0);
	for (let n = 0; n < 100 && carrier.open.size > 0; n += 1) await new Promise((resolve) => setTimeout(resolve, 50));
	assert.equal(carrier.open.size, 0);
	await visiting(ana, async ({ page, cookie }) => {
		const script = await fetch(`${new URL(page).origin}/__pi-web/keeper.js`, { headers: { cookie } });
		assert.match(await script.text(), /level 4/);
	});
});
