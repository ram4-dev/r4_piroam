// What GitHub is asked, and what is made of its answers, over a made-up one.
import assert from "node:assert/strict";
import { chmodSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { type Ask, askedOf, askGithub, Hub, Later, MOST_ASKED, pullsOf, repoOf, unsaved } from "../github.ts";
import type { Repo } from "../script.ts";
import { asking, fakeGithub } from "./fake-github.ts";
import { box, put } from "./repos.ts";

const A = "a".repeat(40);
const repo = (...tips: Repo["tips"]): Repo => ({
	...{ at: "/x", kind: "clone", changed: [], ignored: [], hidden: false, rebase: false, modules: false },
	...{ stash: false, filters: [], hooks: false, lfs: false },
	...{
		other: false,
		branch: "",
		outside: [],
		far: [],
		strange: [],
		many: false,
		tips,
		remotes: [{ name: "origin", url: "git@github.com:acme/app.git" }],
	},
});
const lost = async (ask: Ask, one = repo({ sha: A, branch: "fix/é" })) =>
	(await unsaved(askedOf(one), asking(ask))).names;

it("knows a repo of GitHub by its address, and no other", () => {
	for (const url of [
		"https://github.com/acme/app.git",
		"https://github.com/acme/app",
		"https://x-access-token:made-up@github.com/acme/app.git",
		"git@github.com:acme/app.git",
		"ssh://git@github.com/acme/app",
	])
		assert.equal(repoOf(url), "acme/app", url);
	for (const url of [
		"/home/ana/app.git",
		"file:///github.com/acme/app",
		"https://example.com/github.com/acme/app",
		"../app",
		"",
	])
		assert.equal(repoOf(url), undefined, url);
});

describe("a branch's commits", () => {
	it("are there when its branch or the main one has them", async () => {
		assert.deepEqual(await lost(fakeGithub({ on: { "fix/é": [A] } })), []);
		assert.deepEqual(await lost(fakeGithub({ on: { "fix/é": ["c".repeat(40), A] } })), []);
		assert.deepEqual(await lost(fakeGithub({ on: { main: [A] } })), []);
		assert.deepEqual(await lost(fakeGithub({})), ["fix/é"]);
	});
	it("are there when a merged pull request has them, and not a closed one", async () => {
		const pull = { head: "fix/é", commits: [A], closed_at: "2026-01-01T00:00:00Z" };
		assert.deepEqual(await lost(fakeGithub({ pulls: [{ ...pull, merged_at: "2026-01-01T00:00:00Z" }] })), []);
		assert.deepEqual(await lost(fakeGithub({ pulls: [pull] })), ["fix/é"]);
	});
	it("a loose HEAD's too", async () => {
		assert.deepEqual(await lost(fakeGithub({}), repo({ sha: A, branch: "" })), ["HEAD"]);
	});
	it("aren't known while GitHub doesn't answer, or the account can't see the repo", async () => {
		await assert.rejects(
			lost(() => Promise.reject(new Error("down"))),
			/down/,
		);
		await assert.rejects(
			lost(async () => undefined),
			/can't see acme\/app/,
		);
	});
	it("have nowhere to be without a repo on GitHub", async () => {
		const local = { ...repo({ sha: A, branch: "main" }), remotes: [{ name: "origin", url: "/srv/app.git" }] };
		assert.deepEqual([askedOf(local).remotes, await lost(fakeGithub({}), local)], [[], ["main"]]);
	});
});

describe("commits brought from GitHub, and in no branch here", () => {
	const B = "b".repeat(40);
	const with_ = (...far: Repo["far"]) => ({ ...repo({ sha: A, branch: "main" }), far });
	const old = { sha: B, ref: "origin/fix/é" };
	it("are there while a branch has them, whatever its name", async () => {
		assert.deepEqual(await lost(fakeGithub({ on: { main: [A], "fix/é": [B] } }), with_(old)), []);
		assert.deepEqual(await lost(fakeGithub({ on: { main: [A], "fix/é": ["c".repeat(40), B] } }), with_(old)), []);
		assert.deepEqual(await lost(fakeGithub({ on: { main: ["c".repeat(40), A, B] } }), with_(old)), []);
	});
	it("are nowhere else once their branch is deleted, or written over", async () => {
		assert.deepEqual(await lost(fakeGithub({ on: { main: [A] } }), with_(old)), ["origin/fix/é"]);
		assert.deepEqual(await lost(fakeGithub({ on: { main: [A], "fix/é": ["c".repeat(40)] } }), with_(old)), [
			"origin/fix/é",
		]);
		const merged = { head: "fix/é", commits: [B], closed_at: "2026-01-01T00:00:00Z" };
		const pulls = [{ ...merged, merged_at: "2026-01-01T00:00:00Z" }];
		assert.deepEqual(await lost(fakeGithub({ on: { main: [A] }, pulls }), with_(old)), []);
	});
	it("take one page a hundred branches, and a few questions for those that aren't a head", async () => {
		const sha = (n: number) => n.toString(16).padStart(40, "0");
		const names = Array.from({ length: 250 }, (_none, n) => n + 1);
		const on = Object.fromEntries([["main", [A]], ...names.map((n) => [`b${n}`, [sha(n)]])]);
		let asked = 0;
		const real = fakeGithub({ on });
		const ask: Ask = (path) => {
			asked++;
			return real(path);
		};
		const far = names.map((n) => ({ sha: sha(n), ref: `origin/b${n}` }));
		assert.deepEqual(await lost(ask, with_(...far)), []);
		assert.equal(asked, 3);
	});
	it("too many to ask about: that is said", async () => {
		const far = (count: number) =>
			Array.from({ length: count }, (_none, n) => ({ sha: `${n}`.padStart(40, "d"), ref: `origin/b${n}` }));
		assert.equal((await lost(fakeGithub({ on: { main: [A] } }), with_(...far(MOST_ASKED)))).length, MOST_ASKED);
		assert.equal(await lost(fakeGithub({ on: { main: [A] } }), with_(...far(MOST_ASKED + 1))), "many");
	});
});

it("finds a branch's pull requests, but for the main one", async () => {
	const ask = fakeGithub({
		pulls: [{ head: "x", commits: [A], merged_at: "2026-01-02T00:00:00Z", closed_at: "2026-01-02T00:00:00Z" }],
	});
	const [pull, ...more] = await pullsOf(
		askedOf(repo({ sha: A, branch: "x" }, { sha: A, branch: "main" })),
		asking(ask),
	);
	assert.deepEqual(more, []);
	assert.deepEqual(pull, {
		url: "https://github.com/acme/app/pull/1",
		merged: true,
		open: false,
		endedAt: Date.UTC(2026, 0, 2),
	});
	assert.deepEqual(await pullsOf(askedOf(repo({ sha: A, branch: "main" })), asking(ask)), []);
});
describe("all that is asked", () => {
	const HOUR = 60 * 60_000;
	/** A hub over a clock and a GitHub of the test's own, that counts. */
	const hubOf = (ask: Ask, perHour = 10) => {
		const seen = { now: HOUR, asked: [] as string[] };
		const hub = new Hub(
			(path) => {
				seen.asked.push(path);
				return ask(path);
			},
			() => seen.now,
			perHour,
		);
		return { hub, seen };
	};
	const same = (data: unknown) => data;
	it("is asked once for all that need it, until that is too old for one", async () => {
		const { hub, seen } = hubOf(async (path) => path);
		const first = hub.from(0);
		assert.deepEqual([await first.ask("a", same), await first.ask("a", same)], ["a", "a"]);
		seen.now += 10;
		const later = hub.from(HOUR);
		await later.ask("a", same);
		assert.deepEqual([seen.asked, later.at], [["a"], HOUR], "it is of when it was asked, not of now");
		await hub.from(HOUR + 1).ask("a", same);
		assert.equal(seen.asked.length, 2);
	});
	it("keeps for good what never changes, but not that there is no such thing", async () => {
		let answer: unknown;
		const { hub, seen } = hubOf(async () => answer);
		await hub.from(0).ask("x", same, true);
		seen.now += 1;
		answer = 1;
		assert.equal(await hub.from(seen.now).ask("x", same, true), 1);
		seen.now += HOUR;
		assert.equal(await hub.from(seen.now).ask("x", same, true), 1);
		assert.equal(seen.asked.length, 2);
	});
	it("isn't asked again at once when it failed, by any folder", async () => {
		const { hub, seen } = hubOf(() => Promise.reject(new Error("down")));
		await assert.rejects(hub.from(0).ask("a", same), /down/);
		await assert.rejects(hub.from(seen.now).ask("a", same), /down/);
		assert.equal(seen.asked.length, 1);
		seen.now += 5 * 60_000;
		await assert.rejects(hub.from(seen.now).ask("a", same), /down/);
		assert.equal(seen.asked.length, 2);
	});
	it("stops at so many in an hour, and goes on after it", async () => {
		const { hub, seen } = hubOf(async (path) => path, 2);
		await hub.from(0).ask("a", same);
		seen.now += 10;
		await hub.from(0).ask("b", same);
		assert.equal(hub.freeAt, 2 * HOUR);
		await assert.rejects(hub.from(0).ask("c", same), Later);
		assert.equal(await hub.from(0).ask("a", same), "a", "what it knows costs nothing");
		seen.now = 2 * HOUR;
		assert.equal(hub.freeAt, 0);
		assert.equal(await hub.from(0).ask("c", same), "c");
		assert.equal(seen.asked.length, 3);
	});
	it("spares most questions by where each commit was found", async () => {
		const B = "b".repeat(40);
		const C = "c".repeat(40);
		const one = askedOf(repo({ sha: A, branch: "main" }, { sha: B, branch: "fix" }));
		const merged = {
			head: "other",
			commits: [C, B],
			closed_at: "2026-01-01T00:00:00Z",
			merged_at: "2026-01-01T00:00:00Z",
		};
		const on = { main: ["1".repeat(40), A] };
		const { hub, seen } = hubOf(fakeGithub({ on, pulls: [merged] }), 100);
		const first = await unsaved(one, hub.from(0));
		assert.deepEqual(first, {
			names: [],
			proofs: [
				{ sha: A, head: "1".repeat(40) },
				{ sha: B, head: "" },
			],
		});
		const before = seen.asked.length;
		seen.now += HOUR;
		// Main went on: that it has the one before is asked once, for all the folders of the repo.
		on.main.unshift("2".repeat(40));
		const again = await unsaved(one, hub.from(seen.now), first.proofs);
		assert.deepEqual(
			again.proofs.find(({ sha }) => sha === A),
			{ sha: A, head: "2".repeat(40) },
		);
		assert.ok(!seen.asked.slice(before).some((path) => path.includes(A) || path.includes(B)), seen.asked.join("\n"));
		// It was written over: what was found before is no proof any more.
		seen.now += HOUR;
		on.main = ["3".repeat(40)];
		assert.deepEqual((await unsaved(one, hub.from(seen.now), again.proofs)).names, ["main"]);
	});
});

describe("a branch's pull requests", () => {
	const pull = (head: string, n: number, open = false) => ({
		...{ head, commits: [A], updated: n },
		...(open ? {} : { closed_at: "2026-01-02T00:00:00Z" }),
	});
	const many = (count: number, open = false) =>
		Array.from({ length: count }, (_none, n) => pull(`x${n}`, 1_000 + n, open));
	const urls = async (pulls: ReturnType<typeof pull>[], listed = false) =>
		(await pullsOf(askedOf(repo({ sha: A, branch: "mine" })), asking(fakeGithub({ pulls })), listed)).map(
			({ open }) => open,
		);
	it("are found further down than the lists go", async () => {
		assert.deepEqual(await urls([pull("mine", 0), ...many(250)]), [false]);
		assert.deepEqual(await urls([pull("mine", 0), ...many(250)], true), []);
		assert.deepEqual(await urls([pull("mine", 5_000), pull("mine", 0, true), ...many(600, true)]), [false, true]);
	});
});

describe("gh, asked for real, over one that is made up", () => {
	/** What `askGithub` makes of a `gh` that prints `out` and ends with `code`. */
	const said = async (out: string | null, code = 0) => {
		const b = await box();
		const PATH = process.env.PATH;
		try {
			put(join(b.at, "out"), out ?? "");
			if (out !== null) {
				put(
					join(b.at, "gh"),
					`#!/bin/sh\necho "$@" "$GH_TELEMETRY" "$DO_NOT_TRACK" > '${b.at}/asked'\n/bin/cat '${b.at}/out'\nexit ${code}\n`,
				);
				chmodSync(join(b.at, "gh"), 0o755);
			}
			process.env.PATH = b.at;
			const answer = await askGithub("repos/acme/app").then(
				(data) => ({ data }),
				(error) => ({ key: error.key }),
			);
			if (out !== null)
				assert.equal(
					readFileSync(join(b.at, "asked"), "utf8"),
					"api --hostname github.com --method GET --include -- repos/acme/app false 1\n",
				);
			return answer;
		} finally {
			process.env.PATH = PATH;
			await b.close();
		}
	};
	const http = (status: number, body = '{"a":1}') => `HTTP/2.0 ${status} X\r\nContent-Type: json\r\n\r\n${body}`;
	it("takes a yes, and that there is no such thing", async () => {
		assert.deepEqual(await said(http(200)), { data: { a: 1 } });
		for (const status of [404, 422]) assert.deepEqual(await said(http(status), 1), { data: undefined }, `${status}`);
	});
	it("takes nothing else for an answer", async () => {
		// With the body of a good one, and `gh` content with it: the status alone tells.
		for (const status of [201, 202, 204, 301, 304, 403, 429, 500, 502])
			assert.deepEqual(await said(http(status)), { key: "github" }, `${status}`);
		assert.deepEqual(await said(http(200), 1), { key: "github" }, "gh failed");
		assert.deepEqual(await said(http(200, "{")), { key: "github" }, "cut");
		assert.deepEqual(await said('{"a":1}'), { key: "github" }, "no status");
		assert.deepEqual(await said(""), { key: "github" });
	});
	it("tells apart that there is no gh, and that it has no account", async () => {
		assert.deepEqual(await said(null), { key: "ghMissing" });
		assert.deepEqual(await said("", 4), { key: "ghAccount" });
	});
});
