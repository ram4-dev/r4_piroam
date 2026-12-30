// The scripts that make a session's worktree, run for real with git on repositories made here: github.com is a folder,
// by git's own `insteadOf` in settings of the test's own.
import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	realpathSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
import { promisify } from "node:util";
import { ADD, FETCH, LOOK } from "../tree-scripts.ts";
import { gitWorld } from "./git-world.ts";

let top: string;
let world: ReturnType<typeof gitWorld>;
/** Where the clones go: with spaces, as on a Mac. */
let root: string;

beforeEach(async () => {
	top = realpathSync(await mkdtemp(join(tmpdir(), "trees-")));
	world = gitWorld(top);
	root = join(top, "Application Support", "repos");
	world.repo("acme/tienda", { "README.md": "one\n", "src/a b.ts": "a\n" });
});
afterEach(() => rm(top, { recursive: true, force: true }));

type Told = { readonly [name: string]: readonly string[] };
const read = (output: string): Told => {
	const all: Record<string, string[]> = {};
	for (const [, name, value] of output.matchAll(/^@(\w+)\t(.*)$/gm)) all[name!] = [...(all[name!] ?? []), value!];
	return all;
};
const run = async (script: string, args: readonly string[], env: NodeJS.ProcessEnv = {}): Promise<Told> => {
	const { stdout } = await promisify(execFile)("sh", ["-c", script, "sh", ...args], {
		env: { ...process.env, ...world.env, ...env },
		cwd: top,
		timeout: 60_000,
	});
	return read(stdout);
};
type Asked = { repo?: string; branch?: string; commit?: string; pr?: string; env?: NodeJS.ProcessEnv; tries?: number };
const folderOf = (session: string) => {
	const folder = join(top, "Application Support", "scratch", session);
	mkdirSync(folder, { recursive: true });
	return folder;
};
const fetchIt = ({ repo = "acme/tienda", branch = "", commit = "", pr = "", env }: Asked = {}) =>
	run(FETCH, [root, repo, branch, commit, pr], env);
const add = (session: string, fetched: Told, { repo = "acme/tienda", branch = "", tries = 1, env }: Asked = {}) =>
	run(
		ADD,
		[
			...[root, repo, folderOf(session), `${root}/${repo}.making/${session}.${tries}`, fetched.start![0]!, branch],
			...(fetched.taken ?? []),
		],
		env,
	);
const make = async (session: string, asked: Asked = {}) => add(session, await fetchIt(asked), asked);
const look = (session: string, close = false, repo = "acme/tienda") =>
	run(LOOK, [root, repo, folderOf(session), session, close ? "close" : ""]);
const git = (cwd: string, ...args: string[]) => world.git(cwd, ...args);
const empty = (session: string) => assert.deepEqual(readdirSync(folderOf(session)), []);

it("makes a worktree on its own branch from the newest main, of one clone behind all of them", async () => {
	const one = await make("one", { branch: "agent/issue-1-login" });
	const folder = folderOf("one");
	assert.deepEqual(one.folder, [folder]);
	assert.deepEqual(one.base, [join(root, "acme/tienda.git")]);
	assert.deepEqual(one.branch, ["agent/issue-1-login"]);
	assert.equal(git(folder, "status", "--porcelain", "--branch"), "## agent/issue-1-login");
	assert.equal(readFileSync(join(folder, "src/a b.ts"), "utf8"), "a\n");
	const newest = world.commit("acme/tienda", { "README.md": "two\n" });
	const two = await make("two", { branch: "agent/otra-abc123" });
	assert.deepEqual(two.commit, [newest]);
	assert.equal(readFileSync(join(folderOf("two"), "README.md"), "utf8"), "two\n");
	assert.equal(readFileSync(join(folder, "README.md"), "utf8"), "one\n");
	assert.deepEqual(readdirSync(join(root, "acme")).sort(), ["tienda.git", "tienda.making"]);
	assert.deepEqual(readdirSync(join(root, "acme/tienda.making")), []);
	// What it does there goes to GitHub as from any clone.
	writeFileSync(join(folder, "new.ts"), "new\n");
	git(folder, "add", ".");
	git(folder, "commit", "-qm", "new");
	git(folder, "push", "-q", "-u", "origin", "HEAD");
	assert.match(git(world.bare("acme/tienda"), "branch", "--list", "agent/*"), /agent\/issue-1-login/);
});

it("follows a main branch that changes its name", async () => {
	await make("one");
	const bare = world.bare("acme/tienda");
	git(bare, "branch", "-m", "main", "trunk");
	git(bare, "symbolic-ref", "HEAD", "refs/heads/trunk");
	assert.deepEqual((await fetchIt()).main, ["trunk"]);
	assert.deepEqual((await make("two")).branch, [""]);
});

it("never takes a branch that is there, here or on GitHub, and two of an issue at once get one each", async () => {
	const branch = "agent/issue-1-login";
	git(world.bare("acme/tienda"), "branch", branch, "main");
	const fetched = await fetchIt({ branch });
	assert.deepEqual(fetched.taken, [branch]);
	const both = await Promise.all(["one", "two", "three"].map((session) => add(session, fetched, { branch })));
	assert.deepEqual(both.flatMap((each) => each.branch).sort(), [`${branch}-2`, `${branch}-3`, `${branch}-4`]);
	assert.deepEqual((await make("four", { branch })).branch, [`${branch}-5`]);
});

it("leaves it at its commit, and says so, where no branch can have the name", async () => {
	await make("one");
	git(join(root, "acme/tienda.git"), "branch", "agent", "refs/remotes/origin/main");
	const two = await make("two", { branch: "agent/x" });
	assert.deepEqual(two.branch, [""]);
	assert.deepEqual(two.note, ["branch"]);
	assert.ok(existsSync(join(folderOf("two"), "README.md")));
});

it("puts a verifier at the commit asked for, or a pull request's newest, on no branch", async () => {
	const bare = world.bare("acme/tienda");
	const old = git(bare, "rev-parse", "main");
	const pull = world.commit("acme/tienda", { "README.md": "theirs\n" }, "theirs");
	git(bare, "update-ref", "refs/pull/7/head", pull);
	git(bare, "branch", "-D", "theirs");
	world.commit("acme/tienda", { "README.md": "two\n" });
	assert.deepEqual((await make("one", { commit: old })).commit, [old]);
	assert.equal(git(folderOf("one"), "branch", "--show-current"), "");
	assert.deepEqual((await make("two", { pr: "7" })).commit, [pull]);
	assert.equal(readFileSync(join(folderOf("two"), "README.md"), "utf8"), "theirs\n");
	// By its commit alone, one no branch has any more.
	assert.deepEqual((await make("three", { commit: pull })).commit, [pull]);
	assert.match((await fetchIt({ commit: "0123456789" })).no![0]!, /isn't in acme\/tienda/);
	assert.match((await fetchIt({ pr: "99" })).no![0]!, /pull request 99/);
});

it("says why it can't, leaves the folder empty, and works again after", async () => {
	assert.match((await fetchIt({ repo: "acme/none" })).no![0]!, /may not read acme\/none/);
	const offline = { GIT_CONFIG_GLOBAL: world.config("offline", "http://127.0.0.1:9/") };
	assert.match((await fetchIt({ env: offline })).no![0]!, /^GitHub can't be reached/);
	await make("one");
	assert.match((await fetchIt({ env: offline })).no![0]!, /^GitHub can't be reached/);
	world.repo("acme/vacio", {});
	assert.match((await fetchIt({ repo: "acme/vacio" })).no![0]!, /no commits yet/);
	empty("two");
	await make("two");
});

it("needs git and disk, and says so", async () => {
	const bin = join(top, "bin");
	mkdirSync(bin);
	const only = (names: readonly string[]) => {
		for (const name of names)
			symlinkSync(execFileSync("which", [name], { encoding: "utf8" }).trim(), join(bin, name));
	};
	only(["sh", "uname", "awk", "sed", "grep", "tail", "head", "tr", "cut", "mkdir", "ls", "cat"]);
	// Its own places are added to the path: a Linux with git in /usr/local/bin has it all the same.
	if (!existsSync("/usr/local/bin/git"))
		assert.deepEqual((await fetchIt({ env: { PATH: bin, HOME: top } })).no, ["git is not installed there"]);
	only(["git"]);
	const df = (kb: number) =>
		writeFileSync(
			join(bin, "df"),
			`#!/bin/sh\necho "Filesystem 1024-blocks Used Available Capacity Mounted"\necho "/dev/a 1 1 ${kb} 1% /"\n`,
			{ mode: 0o755 },
		);
	df(500 * 1024);
	const env = { PATH: `${bin}:${process.env.PATH}` };
	assert.deepEqual((await fetchIt({ env })).no, ["only 500 MB of disk are free there"]);
	const fetched = await fetchIt();
	assert.match((await add("one", fetched, { env })).no![0]!, /^only 500 MB .* its files take 1$/);
	empty("one");
});

it("leaves an empty folder when the files can't be written", async () => {
	const bin = join(top, "bin");
	mkdirSync(bin);
	const real = execFileSync("which", ["git"], { encoding: "utf8" }).trim();
	const stub = `#!/bin/sh\ncase "$*" in *"worktree add"*) "${real}" "$@"; echo "fatal: cannot write: No space left on device" >&2; exit 128 ;; esac\nexec "${real}" "$@"\n`;
	writeFileSync(join(bin, "git"), stub, { mode: 0o755 });
	const { no } = await make("one", { branch: "agent/x", env: { PATH: `${bin}:${process.env.PATH}` } });
	assert.deepEqual(no, ["there is no disk space left there"]);
	empty("one");
	assert.deepEqual(readdirSync(join(root, "acme/tienda.making")), []);
	assert.deepEqual((await make("one", { branch: "agent/x" })).branch, ["agent/x"]);
});

it("goes on after a cut anywhere, and never touches what is in the folder", async () => {
	const branch = "agent/issue-1-login";
	const fetched = await fetchIt({ branch });
	const base = join(root, "acme/tienda.git");
	// Cut while its files were written: git keeps such a one locked.
	const left = join(root, "acme/tienda.making/one.1");
	git(base, "worktree", "add", "-q", "--lock", "--detach", left, fetched.start![0]!);
	rmSync(join(left, "README.md"));
	assert.deepEqual((await add("one", fetched, { branch, tries: 2 })).branch, [branch]);
	assert.ok(!existsSync(left) && existsSync(join(folderOf("one"), "README.md")));
	// Cut in the middle of the move, its folder gone.
	const two = folderOf("two");
	rmSync(two, { recursive: true });
	const making = `${root}/acme/tienda.making/two.1`;
	assert.deepEqual((await run(ADD, [root, "acme/tienda", two, making, fetched.start![0]!, ""])).folder, [two]);
	// Done, and only the answer was lost: its agents may have worked since.
	writeFileSync(join(two, "README.md"), "mine\n");
	const again = await add("two", fetched, { branch: "agent/two", tries: 2 });
	assert.deepEqual([again.branch, again.made], [[""], undefined]);
	assert.equal(readFileSync(join(two, "README.md"), "utf8"), "mine\n");
	// Something else there.
	writeFileSync(join(folderOf("three"), "notes.txt"), "mine\n");
	assert.match((await add("three", fetched)).no![0]!, /something else was put in its folder first/);
	assert.deepEqual(readdirSync(folderOf("three")), ["notes.txt"]);
	git(folderOf("four"), "init", "-q");
	assert.match((await add("four", fetched)).no![0]!, /another repository/);
	// A first clone cut before anything came.
	const half = join(root, "acme/otra.git");
	mkdirSync(half, { recursive: true });
	writeFileSync(join(half, "HEAD"), "");
	world.repo("acme/otra", { a: "a" });
	assert.ok((await fetchIt({ repo: "acme/otra" })).start);
});

it("says of a folder what is in it, not what was to be, when an earlier try put it there", async () => {
	const bare = world.bare("acme/tienda");
	const first = world.commit("acme/tienda", { "README.md": "p1\n" }, "theirs");
	git(bare, "update-ref", "refs/pull/7/head", first);
	await make("one", { pr: "7" });
	const next = world.commit("acme/tienda", { "README.md": "p2\n" }, "theirs");
	git(bare, "update-ref", "refs/pull/7/head", next);
	const again = await make("one", { pr: "7", tries: 2 });
	assert.deepEqual([again.commit, again.made], [[first], undefined]);
	assert.deepEqual((await fetchIt({ pr: "7", commit: first })).tip, [next]);
	assert.equal(git(folderOf("one"), "rev-parse", "HEAD"), first);
	const seen = await look("one", true);
	assert.deepEqual([seen.is, seen.commit, seen.branch, seen.main], [["worktree"], [first], [""], ["main"]]);
});

it("looks at a folder and tells empty, something else and what it can't see apart", async () => {
	empty("one");
	assert.deepEqual((await look("one", true)).is, ["empty"]);
	await fetchIt();
	assert.deepEqual((await look("one")).is, ["empty"]);
	writeFileSync(join(folderOf("two"), "notes.txt"), "mine\n");
	assert.deepEqual((await look("two", true)).is, ["other"]);
	git(folderOf("three"), "init", "-q");
	assert.deepEqual((await look("three", true)).is, ["other"]);
	await make("four");
	writeFileSync(join(folderOf("four"), ".git"), "gitdir: /nowhere\n");
	assert.deepEqual((await look("four")).is, ["other"]);
	await make("five");
	const own = git(folderOf("five"), "rev-parse", "--absolute-git-dir");
	writeFileSync(join(own, "HEAD"), `${"0".repeat(39)}1\n`);
	const five = await look("five");
	assert.deepEqual([five.is, five.no], [undefined, ["the worktree in its folder can't be read"]]);
});

it("once given up puts nothing there, however late a try goes on", async () => {
	const fetched = await fetchIt();
	const bin = join(top, "bin");
	mkdirSync(bin);
	const real = execFileSync("which", ["git"], { encoding: "utf8" }).trim();
	// It stops once its files are ready, before it puts them in the folder.
	const stub = `#!/bin/sh\n"${real}" "$@"; was=$?\ncase "$*" in *"worktree add"*) touch "${top}/made"; while [ ! -e "${top}/go" ]; do sleep 0.05; done ;; esac\nexit $was\n`;
	writeFileSync(join(bin, "git"), stub, { mode: 0o755 });
	const late = add("one", fetched, { branch: "agent/x", env: { PATH: `${bin}:${process.env.PATH}` } });
	while (!existsSync(join(top, "made"))) await new Promise((resolve) => setTimeout(resolve, 20));
	assert.deepEqual((await look("one", true)).is, ["empty"]);
	writeFileSync(join(top, "go"), "");
	assert.ok((await late).no);
	empty("one");
	assert.deepEqual(readdirSync(join(root, "acme/tienda.making")), ["one.over"]);
});

it("leaves no branch of a try that was cut, and none of another's goes with it", async () => {
	const branch = "agent/x";
	const base = join(root, "acme/tienda.git");
	const fetched = await fetchIt({ branch });
	await add("one", fetched, { branch });
	const bin = join(top, "bin");
	mkdirSync(bin);
	const real = execFileSync("which", ["git"], { encoding: "utf8" }).trim();
	// Killed as it was to move its worktree, that is on its branch.
	const stub = `#!/bin/sh\ncase "$*" in *"worktree move"*) kill -9 $(ps -o ppid= -p $PPID) $PPID; exit 1 ;; esac\nexec "${real}" "$@"\n`;
	writeFileSync(join(bin, "git"), stub, { mode: 0o755 });
	await assert.rejects(add("two", fetched, { branch, env: { PATH: `${bin}:${process.env.PATH}` } }));
	const branches = () => git(base, "branch", "--format=%(refname:short)").split("\n");
	assert.deepEqual(branches(), [branch, `${branch}-2`]);
	assert.deepEqual((await add("two", fetched, { branch, tries: 2 })).branch, [`${branch}-2`]);
	await assert.rejects(add("three", fetched, { branch, env: { PATH: `${bin}:${process.env.PATH}` } }));
	assert.deepEqual((await look("three", true)).is, ["empty"]);
	assert.deepEqual(branches(), [branch, `${branch}-2`]);
});

it("touches no clone of the person's, nor their git's settings and hooks", async () => {
	const theirs = join(top, "tienda");
	git(top, "clone", "-q", world.bare("acme/tienda"), theirs);
	writeFileSync(join(theirs, "README.md"), "half done\n");
	const hooks = join(top, "hooks");
	mkdirSync(hooks);
	writeFileSync(join(hooks, "post-checkout"), `#!/bin/sh\ntouch "${top}/ran"\n`, { mode: 0o755 });
	git(top, "config", "--global", "core.hooksPath", hooks);
	// Everything of theirs is in a repository of its own: git looks for one in the folders above.
	git(top, "init", "-q");
	const before = [world.settings(), git(theirs, "status", "--porcelain"), git(theirs, "for-each-ref")];
	assert.ok((await make("one", { branch: "agent/x" })).folder);
	assert.deepEqual([world.settings(), git(theirs, "status", "--porcelain"), git(theirs, "for-each-ref")], before);
	assert.ok(!existsSync(join(top, "ran")));
	assert.equal(git(top, "worktree", "list").split("\n").length, 1);
});

it("never shows a credential git holds or says", async () => {
	git(top, "config", "--global", "credential.helper", `!f() { echo username=u; echo password=s3cret; }; f`);
	const env = { GIT_CONFIG_GLOBAL: world.config("secret", "http://u:s3cret@127.0.0.1:9/") };
	const said = JSON.stringify([
		await fetchIt(),
		await fetchIt({ env }),
		world.settingsOf(join(root, "acme/tienda.git")),
	]);
	assert.ok(!said.includes("s3cret"), said);
	assert.match(said, /can't be reached/);
});

it("notes submodules and LFS files it doesn't bring", async () => {
	world.repo("acme/grande", {
		".gitattributes": "*.bin filter=lfs diff=lfs merge=lfs -text\n",
		"a.bin": "version https://git-lfs.github.com/spec/v1\noid sha256:00\nsize 1\n",
		".gitmodules": '[submodule "x"]\n\tpath = x\n\turl = https://github.com/acme/tienda.git\n',
	});
	// Set to use a git-lfs that isn't there: a plain checkout would fail.
	git(top, "config", "--global", "filter.lfs.process", "no-such-lfs filter-process");
	git(top, "config", "--global", "filter.lfs.required", "true");
	const { note, folder } = await make("one", { repo: "acme/grande", env: { PATH: process.env.PATH! } });
	assert.deepEqual(note, ["lfs", "submodules"]);
	assert.match(readFileSync(join(folder![0]!, "a.bin"), "utf8"), /^version/);
});
