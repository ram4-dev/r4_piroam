// A look from end to end over real folders and the real script, the machine being this one with a home of the test's own,
// and GitHub made up.
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { NodeExecutionEnv } from "@earendil-works/pi-roam/v1/server";
import type { MachineHost } from "@earendil-works/pi-roam/v1/server/environments";
import { type Ask, Unasked } from "../github.ts";
import { askCommits, type Facts, look } from "../look.ts";
import { byPath, byRealPath, type Reason } from "../rules.ts";
import { asking, fakeGithub } from "./fake-github.ts";
import { box, git, ID, put, repo } from "./repos.ts";

let b: Awaited<ReturnType<typeof box>>;
let folder: string;
let host: MachineHost;
const PATH = process.env.PATH;
beforeEach(async () => {
	b = await box("con espacio ñ-");
	folder = join(b.at, "scratch", ID);
	mkdirSync(folder, { recursive: true });
	const env = new NodeExecutionEnv({ cwd: b.at });
	host = { env, home: b.at, platform: "posix", uploads: join(b.at, "uploads") } as unknown as MachineHost;
});
afterEach(async () => {
	process.env.PATH = PATH;
	await b.close();
});
type How = { ask?: Ask; at?: string; seconds?: number; reach?: () => Promise<MachineHost | undefined> };
const AROUND = { projects: [], others: [] };
const seen = ({ at = folder, seconds, reach = async () => host }: How = {}): Promise<Facts> =>
	look({ folder: at, session: ID, around: AROUND }, reach, context, seconds);
/** All there is against it by its path, by what is in it and by GitHub, but for the programs of the machine the tests run on. */
const reasonsOf = async (how: How = {}): Promise<Reason[]> => {
	const facts = await seen(how);
	const { home, scratchRoot, real, found } = facts;
	const around = { ...AROUND, ...(home === "" ? {} : { home, scratchRoot }) };
	const answer = await askCommits(facts, asking(how.ask ?? fakeGithub({})), 1, context);
	return [
		...byPath(facts.folder, ID, around),
		...(real === null ? [] : byRealPath(facts.folder, ID, facts, around)),
		...found.filter(({ key }) => key !== "unseen"),
		...answer.found,
		...(answer.failed === null ? [] : [answer.failed]),
	];
};
const keys = async (how?: How) => (await reasonsOf(how)).map(({ key }) => key);

it("finds nothing against a folder whose commits are on GitHub", async () => {
	const sha = repo(join(folder, "app"));
	assert.deepEqual(await keys({ ask: fakeGithub({ on: { main: [sha] } }) }), []);
	assert.deepEqual(await keys(), ["commits"]);
});
it("keeps what was brought from a branch that GitHub has no more", async () => {
	const app = join(folder, "app");
	const sha = repo(app);
	git(app, "checkout", "-q", "--detach");
	git(app, "commit", "-q", "--allow-empty", "-m", "theirs");
	const theirs = git(app, "rev-parse", "HEAD");
	git(app, "update-ref", "refs/remotes/origin/theirs", theirs);
	git(app, "checkout", "-q", "main");
	assert.deepEqual(await reasonsOf({ ask: fakeGithub({ on: { main: [sha], theirs: [theirs] } }) }), []);
	assert.deepEqual(await reasonsOf({ ask: fakeGithub({ on: { main: [sha] } }) }), [
		{ key: "commits", names: ["origin/theirs"] },
	]);
});
it("keeps commits that have nowhere else to be", async () => {
	repo(join(folder, "app"), null);
	assert.deepEqual(await keys(), ["noRemote"]);
});
it("keeps a worktree's loose commit, and not that of its branch", async () => {
	repo(join(b.at, "base"));
	const app = join(folder, "app");
	git(join(b.at, "base"), "worktree", "add", "-q", app, "-b", "mine");
	git(app, "commit", "-q", "--allow-empty", "-m", "kept by its branch");
	assert.deepEqual(await keys(), []);
	git(app, "checkout", "-q", "--detach");
	git(app, "commit", "-q", "--allow-empty", "-m", "nobody's");
	assert.deepEqual(await keys(), ["commits"]);
});
it("keeps it when GitHub doesn't answer", async () => {
	repo(join(folder, "app"));
	assert.deepEqual(await keys({ ask: () => Promise.reject(new Error("down")) }), ["github"]);
	const missing = new Unasked("ghMissing", "gh is not installed");
	assert.deepEqual(await keys({ ask: () => Promise.reject(missing) }), ["ghMissing"]);
	const reasons = await reasonsOf({ ask: async () => undefined });
	assert.deepEqual(reasons.at(-1), { key: "ghRepo", names: ["acme/app"] });
});
it("keeps it when its machine isn't there, isn't one it can look at, or takes too long", async () => {
	assert.deepEqual(await keys({ reach: async () => undefined }), ["machine"]);
	assert.deepEqual(await keys({ reach: async () => ({ ...host, platform: "windows" }) }), ["system"]);
	const lost = { exec: async () => ({ ok: false, error: new Error("the connection was lost") }) };
	assert.deepEqual(await keys({ reach: async () => ({ ...host, env: lost as never }) }), ["failed"]);
	const ended = { exec: async () => ({ ok: true, value: { exitCode: 1 } }) };
	assert.deepEqual(await keys({ reach: async () => ({ ...host, env: ended as never }) }), ["failed"]);
	assert.deepEqual(await keys({ reach: () => Promise.reject(new Error("no route")) }), ["machine"]);
	repo(join(folder, "app"));
	put(join(b.at, "bin", "git"), "#!/bin/sh\nexec sleep 100\n");
	chmodSync(join(b.at, "bin", "git"), 0o755);
	process.env.PATH = `${join(b.at, "bin")}:${PATH}`;
	assert.deepEqual(await keys({ seconds: 1 }), ["slow"]);
});
it("keeps it when the answer comes cut", async () => {
	const exec = (command: never, options: { onOutput: (...told: unknown[]) => void }, own: never) => {
		let left = 60;
		const onOutput = (text: string, ...rest: unknown[]) => {
			options.onOutput(text.slice(0, left), ...rest);
			left = Math.max(0, left - text.length);
		};
		return host.env.exec(command, { ...options, onOutput } as never, own);
	};
	assert.deepEqual(await keys({ reach: async () => ({ ...host, env: { exec } as never }) }), ["cut"]);
});
it("runs nothing on a machine about a folder that isn't surely the session's", async () => {
	let ran = 0;
	const exec: MachineHost["env"]["exec"] = (...args) => {
		ran++;
		return host.env.exec(...args);
	};
	const watched = { ...host, env: { exec } as MachineHost["env"] };
	let reached = 0;
	const reach = async () => {
		reached++;
		return watched;
	};
	for (const at of ["", "/", b.at, join(b.at, "scratch"), `scratch/${ID}`]) {
		const facts = await seen({ at, reach });
		assert.deepEqual([reached, ran, facts.real], [0, 0, null], at);
	}
	// One of its name, out of Pi's own folder for them: only its machine tells which that is, and nothing runs there.
	const elsewhere = join(b.at, ID);
	mkdirSync(elsewhere);
	assert.deepEqual(await keys({ at: elsewhere, reach }), ["notMade"]);
	assert.deepEqual([reached, ran], [1, 0]);
	await seen({ reach });
	assert.deepEqual([reached, ran], [2, 1], "of the session's own it does");
});
it("has nothing to say of one that is gone, and leaves all as it was", async () => {
	assert.equal((await seen({ at: join(b.at, "scratch", ID) })).gone, false);
	const none = "01a2c27f-4b23-767c-bff9-000000000009";
	const gone = await look(
		{ folder: join(b.at, "scratch", none), session: none, around: AROUND },
		async () => host,
		context,
	);
	assert.equal(gone.gone, true);
	assert.ok(existsSync(folder) && !existsSync(join(b.at, "scratch", none)));
});
