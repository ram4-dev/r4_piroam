// What GitHub is asked, and what is made of its answers, over a made-up one.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type Ask, once, pullsOf, repoOf, unsaved } from "../github.ts";
import type { Repo } from "../script.ts";
import { fakeGithub } from "./fake-github.ts";

const A = "a".repeat(40);
const repo = (...tips: Repo["tips"]): Repo => ({
	...{ at: "/x", kind: "clone", changed: [], ignored: [], hidden: false, rebase: false, modules: false },
	...{ stash: false, filters: [], hooks: false, lfs: false },
	...{
		other: false,
		branch: "",
		outside: [],
		tips,
		remotes: [{ name: "origin", url: "git@github.com:acme/app.git" }],
	},
});
const lost = async (ask: Ask, one = repo({ sha: A, branch: "fix/é" })) => (await unsaved(one, ask)).branches;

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
		assert.deepEqual(await unsaved(local, fakeGithub({})), { remote: false, branches: ["main"] });
	});
});

it("finds a branch's pull requests, but for the main one", async () => {
	const ask = fakeGithub({
		pulls: [{ head: "x", commits: [A], merged_at: "2026-01-02T00:00:00Z", closed_at: "2026-01-02T00:00:00Z" }],
	});
	const [pull, ...more] = await pullsOf(repo({ sha: A, branch: "x" }, { sha: A, branch: "main" }), ask);
	assert.deepEqual(more, []);
	assert.deepEqual(pull, {
		url: "https://github.com/acme/app/pull/1",
		merged: true,
		open: false,
		endedAt: Date.UTC(2026, 0, 2),
	});
	assert.deepEqual(await pullsOf(repo({ sha: A, branch: "main" }), ask), []);
});
it("asks each thing once", async () => {
	let asked = 0;
	const ask = once(async () => ++asked);
	assert.deepEqual([await ask("a"), await ask("a"), await ask("b")], [1, 1, 2]);
});
