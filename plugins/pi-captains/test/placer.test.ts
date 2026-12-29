// A captain with a balancer beside it: it is asked where each crew session goes, and nothing is left when it refuses.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { cp, mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	epochNow,
	epochPlus,
	type PiRoamPrincipal,
	type Reference,
	type SessionId,
	until,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { AgentConversation, ROOT_MAIN, SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import { callAnswer } from "@earendil-works/pi-roam/v1/testing";
import { LogbookKind } from "../contract.ts";
import { OwedDesk } from "../owed-contract.ts";
import { treeOf } from "../places.ts";
import {
	as,
	asServer,
	captain,
	close,
	crew,
	folder,
	locationOf,
	machine,
	machines,
	one,
	open,
	owner,
	t,
} from "./world.ts";

let copies: string;
const placer = { says: "off" as unknown, asked: [] as { role?: string; repo?: string; captain: string }[] };
(globalThis as { captainsTestPlacer?: unknown }).captainsTestPlacer = placer;

beforeEach(async () => {
	copies = await mkdtemp(join(tmpdir(), "captains-placer-"));
	await cp(fileURLToPath(new URL("./placer/", import.meta.url)), join(copies, "placer"), { recursive: true });
	await open([join(copies, "placer")]);
});
afterEach(async () => {
	await close();
	await rm(copies, { recursive: true, force: true });
});

it("asks it, says where and why, goes on without one not set up, and makes nothing when there is no room", async () => {
	const start = (call: string, issue?: number) =>
		as(one, (book, ctx) =>
			book.start(
				{
					name: call,
					brief: "Work.",
					call,
					role: "worker",
					repo: "acme/tienda",
					...(issue === undefined ? {} : { issue }),
				},
				ctx,
			),
		);
	assert.deepEqual(Object.keys(await start("1")), ["session"]);
	await machine("taller");
	await mkdir(join(folder, "repo"));
	placer.says = { machine: machines.get("taller")!, folder: join(folder, "repo") };
	const { session, placed } = await start("2");
	assert.deepEqual(placed, {
		machine: "Chosen",
		why: "it was free",
		discarded: [{ machine: "Other", why: "excluded" }],
	});
	assert.equal((await locationOf(session))?.folder, join(folder, "repo"));
	// It decides, whatever the crew size says; that one is for where there is none.
	await asServer(async (ctx) => {
		const book = await ctx.get(LogbookKind.contract, { workspace: one.home, thing: one.logbook });
		await withTicks(book, "edit")!.setLimit({ limit: 1 }, ctx);
	});
	assert.ok((await start("over")).placed);
	placer.says = "off";
	await assert.rejects(start("alone"), /its limit/);
	const { role, repo, captain } = placer.asked.at(-1)!;
	assert.deepEqual({ role, repo, captain }, { role: "worker", repo: "acme/tienda", captain: one.captain });
	placer.says = "full";
	const { id } = await as(one, (book, ctx) => book.issue({ title: "Login" }, ctx));
	await assert.rejects(start("3", id), /no machine can take it now/);
	assert.equal((await crew(one)).length, 3);
	// The issue stays as it was.
	const held = await asServer(async (ctx) => {
		const book = await ctx.get(LogbookKind.contract, { workspace: one.home, thing: one.logbook });
		return (await until(withTicks(book, "read")!.book, () => true, ctx)).issues;
	});
	assert.deepEqual(
		held.map(({ status, session }) => ({ status, session })),
		[{ status: "todo", session: null }],
	);
});

it("tells it what a session's worktree is to be: an issue only where it is of the same repo", async () => {
	await machine("taller");
	await mkdir(join(folder, "repo"));
	placer.says = { machine: machines.get("taller")!, folder: join(folder, "repo") };
	const commit = "a".repeat(40);
	const look = { role: "verifier", repo: "acme/tienda", commit, pr: 7, worktree: false } as const;
	await as(one, (book, ctx) => book.start({ name: "Look", brief: "Work.", call: "look", ...look }, ctx));
	const { name, issue, ...asked } = placer.asked.at(-1) as Record<string, unknown>;
	assert.deepEqual([name, issue], ["Look", undefined]);
	assert.deepEqual([asked.commit, asked.pr, asked.worktree], [commit, 7, false]);
	assert.deepEqual(treeOf("Cart", "Acme/Tienda#12", "acme/tienda"), { name: "Cart", issue: 12 });
	assert.deepEqual(treeOf("Cart", "acme/other#12", "acme/tienda"), { name: "Cart" });
	assert.deepEqual(treeOf("Cart", 12, "acme/tienda"), { name: "Cart" });
});

it("keeps from a stopped collie what became of those that wait, until somebody writes to it", async () => {
	placer.says = "queue";
	const began = join(folder, "halted-began");
	const who = await captain("Halted", "Go.", [callAnswer("bash", { command: `touch "${began}"; sleep 300` }), "ok"]);
	const control = <T>(fn: (own: Reference<typeof SessionControl>, ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
		asServer(async (ctx) => fn(await ctx.get(SessionControl, { session: who.captain }), ctx));
	const rests = async (state: "idle") => {
		for (let tries = 0; (await control((own, ctx) => own.answer({}, ctx))).state !== state; tries++) {
			assert.ok(tries < 300, state);
			await new Promise((resolve) => setTimeout(resolve, 100));
		}
		await new Promise((resolve) => setTimeout(resolve, 700));
	};
	const heard = async () => {
		const { items } = await t.host.root(
			async (ctx) => {
				const held = await ctx.get(AgentConversation, { session: who.captain, conversation: ROOT_MAIN });
				return withTicks(held, "read")!.entries({ limit: 100, order: "ascending" }, ctx);
			},
			context,
			{ principal: owner },
		);
		return items.map((item) => JSON.stringify(item)).filter((item) => item.includes("waited for a machine"));
	};
	const look = () =>
		asServer(async (ctx) =>
			(await ctx.get(OwedDesk, { thing: who.logbook })).look({ home: who.home, now: epochNow() }, ctx),
		);
	// In its command: stopped before that, it would begin it again.
	for (let tries = 0; !existsSync(began); tries++) {
		assert.ok(tries < 300, "it works");
		await new Promise((resolve) => setTimeout(resolve, 100));
	}
	const ids: string[] = [];
	for (const name of ["Uno", "Dos"]) {
		const { queued } = await as(who, (book, ctx) => book.startOrWait({ name, brief: "Work.", call: name }, ctx));
		ids.push(queued!.id);
	}
	await control((own, ctx) => own.stop({}, ctx));
	await rests("idle");
	for (const id of ids)
		await asServer(async (ctx) => {
			const book = await ctx.get(LogbookKind.contract, { workspace: who.home, thing: who.logbook });
			await withTicks(book, "work")!.waitingNews(
				{ id, news: { kind: "ended", how: "cancelled", why: "full" } },
				ctx,
			);
		});
	await look();
	await rests("idle");
	assert.equal((await heard()).length, 0);
	const author = { kind: "person", person: owner.person, name: "Ana" } as const;
	await control((own, ctx) => own.send({ text: "Go on.", author, requestId: "go" }, ctx));
	await rests("idle");
	await look();
	await rests("idle");
	const [text, ...more] = await heard();
	assert.match(text!, /Uno[\s\S]*Dos/);
	assert.equal(more.length, 0);
	await look();
	await rests("idle");
	assert.equal((await heard()).length, 1);
});

it("shows a session in review while the one that reviews waits for a machine, and until it ends", async () => {
	placer.says = "off";
	const start = (name: string, reviews?: SessionId) =>
		as(one, (book, ctx) =>
			book.startOrWait({ name, brief: "Work.", call: name, ...(reviews === undefined ? {} : { reviews }) }, ctx),
		);
	const author = (await start("Author")).session!;
	const pending = async () => (await crew(one)).find((each) => each.session === author)?.pending;
	const is = async (kind: string | undefined, what: string) => {
		for (let tries = 0; (await pending())?.kind !== kind; tries++) {
			assert.ok(tries < 300, `${what}: ${JSON.stringify(await pending())}`);
			await new Promise((resolve) => setTimeout(resolve, 100));
		}
	};
	await is("open", "it reported");
	const news = (id: string, news: { kind: "granted" } | { kind: "ended"; how: "cancelled"; why: string }) =>
		asServer(async (ctx) => {
			const book = await ctx.get(LogbookKind.contract, { workspace: one.home, thing: one.logbook });
			await withTicks(book, "work")!.waitingNews({ id, news }, ctx);
		});
	placer.says = "queue";
	const first = (await start("First", author)).queued!;
	assert.deepEqual([(await pending())?.kind, (await pending())?.on], ["review", "First"]);
	await news(first.id, { kind: "ended", how: "cancelled", why: "full" });
	await is("open", "nobody comes to review it");
	const second = (await start("Second", author)).queued!;
	assert.equal((await pending())?.on, "Second");
	await machine("taller");
	await mkdir(join(folder, "repo"));
	placer.says = { machine: machines.get("taller")!, folder: join(folder, "repo") };
	await news(second.id, { kind: "granted" });
	assert.ok((await crew(one)).some(({ name }) => name === "Second"));
	// It ends at once here, as its model has little to say; then its collie sees to both.
	await is("open", "its review ended");
});

it("shows nobody in review for a request that is never answered", async () => {
	placer.says = "off";
	const author = await as(one, (book, ctx) => book.start({ name: "Author", brief: "Work.", call: "author" }, ctx));
	const pending = async () => (await crew(one)).find((each) => each.session === author.session)?.pending?.kind;
	for (let tries = 0; (await pending()) !== "open"; tries++) {
		assert.ok(tries < 300);
		await new Promise((resolve) => setTimeout(resolve, 100));
	}
	const look = (minutes: number) =>
		asServer(async (ctx) =>
			(await ctx.get(OwedDesk, { thing: one.logbook })).look(
				{ home: one.home, now: epochPlus(epochNow(), minutes * 60_000) },
				ctx,
			),
		);
	placer.says = "queue";
	await as(one, (book, ctx) =>
		book.startOrWait({ name: "Reviewer", brief: "Review it.", call: "r", reviews: author.session }, ctx),
	);
	// The queue keeps it a day.
	for (const hours of [1, 23, 24]) await look(hours * 60);
	assert.equal(await pending(), "review");
	await look(25 * 60 + 1);
	assert.notEqual(await pending(), "review");
});
