// The program in a session's `.git` for when the clone it reads is damaged or gone, on a repository like the real ones:
// tags with a message, many branches, pull requests behind the main branch, and work of all kinds. GitHub is a folder.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
	chmodSync,
	cpSync,
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	realpathSync,
	renameSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, beforeEach, describe, it } from "node:test";
import { OWN } from "../own-script.ts";
import { ADD, FETCH } from "../tree-scripts.ts";
import { gitWorld } from "./git-world.ts";

let top: string;
let world: ReturnType<typeof gitWorld>;
const git = (cwd: string, ...args: string[]) => world.git(cwd, ...args);
const base = () => join(top, "repos/acme/tienda.git");
const sh = (script: string, ...args: string[]) =>
	execFileSync("sh", ["-c", script, "sh", ...args], { env: { ...process.env, ...world.env }, encoding: "utf8" });
const fetched = (pr = "") => /@start\t(.*)/.exec(sh(FETCH, join(top, "repos"), "acme/tienda", "", "", pr))![1]!;

const PARTS = ["repos", "scratch", "w/hub"];
/** The sessions, by a name; each in a folder named by a session's id, for Cleanup. */
const IDS: Record<string, string> = {
	fresh: "01a2c27e-0000-7000-8000-000000000001",
	behind: "01a2c27e-0000-7000-8000-000000000002",
	rebased: "01a2c27e-0000-7000-8000-000000000003",
	onto: "01a2c27e-0000-7000-8000-000000000004",
};
const folderOf = (name: string) => join(top, "scratch", IDS[name]!);
const made = (name: string, start: string, branch: string) => {
	mkdirSync(folderOf(name), { recursive: true });
	const making = join(top, "scratch/.ram4.balancer", `${IDS[name]}.1`);
	assert.match(sh(ADD, join(top, "repos"), "acme/tienda", folderOf(name), making, start, branch, OWN), /@made/);
};
const work = (name: string) => {
	const at = folderOf(name);
	writeFileSync(join(at, "mine.ts"), `${name}\n`);
	git(at, "add", ".");
	git(at, "commit", "-qm", `mine, ${name}`);
	writeFileSync(join(at, "mine.ts"), "stashed\n");
	git(at, "stash", "-q");
	writeFileSync(join(at, "staged.ts"), "staged\n");
	git(at, "add", "staged.ts");
	writeFileSync(join(at, "loose.ts"), "loose\n");
};
/** Of each session, the commit of GitHub's that its work is on. */
const on: Record<string, string> = {};

before(async () => {
	top = realpathSync(await mkdtemp(join(tmpdir(), "own mend-")));
	world = gitWorld(join(top, "w"));
	world.repo("acme/tienda", { "README.md": "one\n", "src/a.ts": "a\n" });
	const bare = world.bare("acme/tienda");
	const tag = (name: string, at: string) => git(bare, "tag", "-a", "-m", `${name} is out`, name, at);
	for (let at = 0; at < 6; at++) tag(`v0.0.${at}`, world.commit("acme/tienda", { "README.md": `version ${at}\n` }));
	// One on a branch that is gone, and branches that go nowhere near the main one.
	tag("v0.0.9-old", world.commit("acme/tienda", { "old.ts": "old\n" }, "old"));
	git(bare, "branch", "-D", "old");
	for (let at = 0; at < 40; at++) world.commit("acme/tienda", { [`b/${at}.ts`]: `${at}\n` }, `feature/${at}`);
	const pull = world.commit("acme/tienda", { "src/pull.ts": "pull\n" }, "pull");
	git(bare, "update-ref", "refs/pull/7/head", pull);
	git(bare, "branch", "-D", "pull");
	const first = fetched();
	made("rebased", first, "agent/rebased");
	work("rebased");
	// The main branch goes on, past the pull request.
	for (let at = 0; at < 3; at++) world.commit("acme/tienda", { "src/a.ts": `a${at}\n` });
	const newest = fetched();
	git(base(), "fetch", "-q", "origin");
	made("behind", fetched("7"), "");
	made("fresh", newest, "agent/fresh");
	// As agents do: bring the main branch, that the clone had already, and go on from there.
	git(folderOf("rebased"), "stash", "-q");
	git(folderOf("rebased"), "fetch", "-q", "origin");
	git(folderOf("rebased"), "rebase", "-q", "origin/main");
	git(folderOf("rebased"), "stash", "pop", "-q");
	// And from somebody's branch, that is written over after.
	made("onto", newest, "agent/onto");
	git(folderOf("onto"), "switch", "-q", "-c", "mine", "origin/feature/3");
	on.onto = git(folderOf("onto"), "rev-parse", "HEAD");
	work("onto");
	world.commit("acme/tienda", { "b/3.ts": "instead\n" }, "feature/3");
	on.rebased = newest;
	on.fresh = newest;
	on.behind = pull;
	for (const part of PARTS) cpSync(join(top, part), join(top, "kept", part), { recursive: true });
});
after(() => rm(top, { recursive: true, force: true }));
/** All as it was made: what the sessions pushed since too. */
const anew = () => {
	for (const part of PARTS) {
		rmSync(join(top, part), { recursive: true, force: true });
		cpSync(join(top, "kept", part), join(top, part), { recursive: true });
	}
};
beforeEach(anew);

const mend = (name: string, env: NodeJS.ProcessEnv = {}) =>
	spawnSync("setsid", ["-w", "sh", ".git/pi-mend"], {
		cwd: folderOf(name),
		env: { ...process.env, ...world.env, ...env },
		encoding: "utf8",
		timeout: 60_000,
	});
/** Every file below `at` and what it has. */
const files = (at: string) =>
	execFileSync("find", [at, "-type", "f", "-exec", "sha1sum", "{}", "+"], { encoding: "utf8" }).split("\n").sort();
/** What is the session's: its files, and what its branches, stash, index and logs say. */
const its = (name: string) => {
	const at = folderOf(name);
	return [
		files(at).filter((line) => !line.includes("/.git/")),
		git(at, "for-each-ref", "--format=%(refname) %(objectname)", "refs/heads", "refs/stash"),
		readFileSync(join(at, ".git/HEAD"), "utf8"),
		git(at, "ls-files", "-s"),
		files(join(at, ".git/logs")).filter((line) => !line.includes("/refs/remotes/")),
	];
};
/** All that is done in a repository, without the clone. */
const whole = (name: string, all = true) => {
	const at = folderOf(name);
	assert.ok(!existsSync(join(at, ".git/objects/info/alternates")));
	assert.deepEqual(
		readdirSync(join(at, ".git")).filter((each) => each.startsWith("pi-")),
		[],
	);
	renameSync(base(), `${base()}.away`);
	git(at, "fsck", "--no-dangling");
	if (!all) return void renameSync(`${base()}.away`, base());
	git(at, "log", "-p", "--all");
	git(at, "status");
	if (existsSync(join(at, ".git/refs/stash"))) git(at, "stash", "show", "-p");
	git(at, "commit", "-q", "--allow-empty", "-m", "after");
	git(at, "fetch", "-q", "--prune", "origin");
	git(at, "gc", "-q", "--prune=now");
	git(at, "push", "-q", "-f", "origin", `HEAD:refs/heads/agent/${name}`);
	git(at, "fsck", "--no-dangling");
	renameSync(`${base()}.away`, base());
};

const DAMAGES = [
	["commit", "deleted"],
	["commit", "empty"],
	["tree", "deleted"],
	["tree", "empty"],
	["file", "deleted"],
	["file", "empty"],
	["file", "garbage"],
] as const;
type Damage = (typeof DAMAGES)[number];
/** Damages in the clone what `commit` has, alone or in a pack. */
function damage([what, how]: Damage, commit: string, packed: boolean): void {
	const file = git(base(), "diff-tree", "-r", "--no-commit-id", "--name-only", commit).split("\n")[0]!;
	const object = git(base(), "rev-parse", { commit, tree: `${commit}^{tree}`, file: `${commit}:${file}` }[what]);
	const pack = join(base(), "objects/pack");
	if (packed) {
		git(base(), "config", "extensions.preciousObjects", "false");
		git(base(), "repack", "-a", "-d", "-q");
	} else if (!existsSync(join(base(), "objects", object.slice(0, 2), object.slice(2)))) {
		const packs = readdirSync(pack).filter((name) => name.endsWith(".pack"));
		const aside = join(top, "aside");
		mkdirSync(aside, { recursive: true });
		for (const name of readdirSync(pack)) renameSync(join(pack, name), join(aside, name));
		for (const name of packs)
			execFileSync("git", ["--git-dir", base(), "unpack-objects", "-q"], { input: readFileSync(join(aside, name)) });
		rmSync(aside, { recursive: true });
	}
	let at = join(base(), "objects", object.slice(0, 2), object.slice(2));
	let from = 0;
	if (packed)
		for (const name of readdirSync(pack).filter((each) => each.endsWith(".idx"))) {
			const all = git(base(), "verify-pack", "-v", join(pack, name)).split("\n");
			const line = all.find((each) => each.startsWith(object));
			if (line === undefined) continue;
			at = join(pack, name.replace(/idx$/, "pack"));
			from = Number(line.split(/\s+/)[4]);
		}
	chmodSync(at, 0o644);
	if (how === "deleted") rmSync(at);
	else if (how === "empty") writeFileSync(at, "");
	else {
		const bytes = readFileSync(at);
		bytes.fill("garbage!", from, from + 8);
		writeFileSync(at, bytes);
	}
}

describe("with the clone damaged or gone, a session gets all of its history, and nothing of its own changes", () => {
	const all = Object.keys(IDS);
	for (const name of all) {
		it(`${name}: the clone gone`, () => {
			const was = its(name);
			renameSync(base(), join(top, "gone.git"));
			const { status, stdout } = mend(name);
			assert.match(stdout, /Done\./);
			assert.equal(status, 0);
			renameSync(join(top, "gone.git"), base());
			assert.deepEqual(its(name), was);
			whole(name);
		});
		for (const packed of [false, true])
			it(`${name}: seven damages${packed ? " in a pack" : ""}`, () => {
				const was = its(name);
				const others = all.filter((each) => each !== name).map((each) => files(folderOf(each)));
				for (const each of DAMAGES) {
					anew();
					damage(each, on[name]!, packed);
					const clone = files(base());
					const { status, stdout, stderr } = mend(name);
					assert.equal(status, 0, `${each}: ${stdout} ${stderr}`);
					assert.deepEqual(files(base()), clone, "the clone is as it was");
					assert.deepEqual(its(name), was, String(each));
					assert.deepEqual(
						all.filter((other) => other !== name).map((other) => files(folderOf(other))),
						others,
					);
					whole(name, each[0] === "tree" && each[1] === "empty");
				}
			});
	}
});

it("leaves the folder as it was, byte by byte, and says why, when it can't", () => {
	const as = files(folderOf("onto"));
	rmSync(base(), { recursive: true });
	const off = mend("onto", { GIT_CONFIG_GLOBAL: world.config("offline", "http://127.0.0.1:9/") });
	assert.equal(off.status, 1);
	assert.match(off.stdout, /Nothing was changed\. GitHub could not be asked: .*Tell your collie/);
	assert.deepEqual(files(folderOf("onto")), as);
	// The branch it goes on from was written over, and GitHub gives none by its number.
	const bare = world.bare("acme/tienda");
	const hidden = `${bare}.whole`;
	renameSync(bare, hidden);
	git(top, "clone", "-q", "--bare", "--no-local", hidden, bare);
	try {
		const lost = mend("onto");
		assert.equal(lost.status, 1);
		assert.ok(
			lost.stdout.includes(`Nothing was changed. ${on.onto} is missing: it is neither here nor on GitHub.`),
			lost.stdout,
		);
		assert.deepEqual(files(folderOf("onto")), as);
	} finally {
		rmSync(bare, { recursive: true });
		renameSync(hidden, bare);
	}
	assert.equal(mend("onto").status, 0);
	assert.equal(existsSync(join(folderOf("onto"), ".git/pi-mend")), false);
});

it("killed at any moment, run again it ends", () => {
	rmSync(base(), { recursive: true });
	const was = its("rebased");
	// Each command it runs, in turn, is the last: the whole group is killed as it is called.
	const bin = join(top, "bin");
	mkdirSync(bin);
	for (const name of ["git", "mv", "rm", "mkdir", "ln"]) {
		const real = execFileSync("which", [name], { encoding: "utf8" }).trim();
		const text = `#!/bin/sh\necho >>"$COUNT"\n[ "$(wc -l <"$COUNT")" -ne "$LAST" ] || kill -9 0\nexec "${real}" "$@"\n`;
		writeFileSync(join(bin, name), text, { mode: 0o755 });
	}
	const env = { PATH: `${bin}:${process.env.PATH}`, COUNT: join(top, "count") };
	const step = Number(process.env.EVERY ?? 5);
	let ended = false;
	let cuts = 0;
	for (let last = 1; !ended; last += step) {
		rmSync(folderOf("rebased"), { recursive: true });
		cpSync(join(top, "kept/scratch", IDS.rebased!), folderOf("rebased"), { recursive: true });
		rmSync(env.COUNT, { force: true });
		const first = mend("rebased", { ...env, LAST: String(last) });
		ended = first.status === 0;
		cuts++;
		if (!ended) {
			const { status, stdout, stderr } = mend("rebased");
			assert.equal(status, 0, `cut at ${last}: ${stdout} ${stderr}`);
		}
		assert.deepEqual(its("rebased"), was, `cut at ${last}`);
		git(folderOf("rebased"), "fsck", "--no-dangling");
		assert.ok(!readdirSync(join(folderOf("rebased"), ".git")).some((each) => each.startsWith("pi-")));
		assert.ok(last < 2_000);
	}
	assert.ok(cuts > 8, `${cuts} cuts`);
});

const CLEANUP = new URL("../../pi-cleanup/script.ts", import.meta.url);
it("is as any other folder for Cleanup, before and after", { skip: !existsSync(CLEANUP) }, async () => {
	const { lookAt, readLook } = (await import(CLEANUP.href)) as {
		lookAt(folder: string, session: string, places: readonly string[], seconds: number): string[];
		readLook(output: string, folder: string): { repos: Record<string, unknown>[] };
	};
	const look = (name: string) => {
		const [shell, ...args] = lookAt(folderOf(name), IDS[name]!, ["/"], 60);
		const { stdout } = spawnSync(shell!, args, { encoding: "utf8", env: { ...process.env, ...world.env } });
		const { strange, hooks, kind, stash, many, bad, rest } = readLook(stdout, folderOf(name)).repos[0]!;
		return { strange, hooks, kind, stash, many, bad, rest };
	};
	for (const name of Object.keys(IDS)) {
		const was = look(name);
		// A rebase leaves one that Cleanup doesn't know.
		assert.deepEqual(
			(was.strange as string[]).filter((each) => !each.endsWith("/AUTO_MERGE")),
			[],
			name,
		);
		assert.equal(mend(name).status, 0);
		assert.deepEqual(look(name), was, name);
	}
});
