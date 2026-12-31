// The scripts that make a session's worktree, run for real with git on repositories made here: github.com is a folder,
// by git's own `insteadOf` in settings of the test's own.
import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import {
	closeSync,
	existsSync,
	mkdirSync,
	openSync,
	readdirSync,
	readFileSync,
	realpathSync,
	renameSync,
	rmSync,
	statSync,
	symlinkSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
import { promisify } from "node:util";
import { ADD, FETCH, LOOK, MEND } from "../tree-scripts.ts";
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
/** Where its tries are made, by its name: beside its folder. */
const signOf = (session: string) => join(top, "Application Support", "scratch", ".ram4.balancer", session);
const beside = () => readdirSync(join(signOf("x"), ".."));
const fetchIt = ({ repo = "acme/tienda", branch = "", commit = "", pr = "", env }: Asked = {}) =>
	run(FETCH, [root, repo, branch, commit, pr], env);
const add = (session: string, fetched: Told, { repo = "acme/tienda", branch = "", tries = 1, env }: Asked = {}) =>
	run(ADD, [root, repo, folderOf(session), `${signOf(session)}.${tries}`, fetched.start![0]!, branch], env);
/** What an opening does after: brings the clone what those sessions, each with the commit it began at, read in it. */
const mend = (readers: Readonly<Record<string, string>>, env?: NodeJS.ProcessEnv) =>
	run(
		MEND,
		[root, "acme/tienda", ...Object.entries(readers).flatMap(([name, commit]) => [folderOf(name), commit])],
		env,
	);
const make = async (session: string, asked: Asked = {}) => add(session, await fetchIt(asked), asked);
const look = (session: string, close = false, repo = "acme/tienda") =>
	run(LOOK, [root, repo, folderOf(session), signOf(session), close ? "close" : ""]);
const git = (cwd: string, ...args: string[]) => world.git(cwd, ...args);
const empty = (session: string) => assert.deepEqual(readdirSync(folderOf(session)), []);

it("makes a copy on its own branch from the newest main, of one clone behind all of them", async () => {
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
	assert.deepEqual(readdirSync(join(root, "acme")), ["tienda.git"]);
	assert.deepEqual(beside(), []);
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
	const stub = `#!/bin/sh\ncase "$*" in *"reset -q --hard"*) "${real}" "$@"; echo "fatal: cannot write: No space left on device" >&2; exit 128 ;; esac\nexec "${real}" "$@"\n`;
	writeFileSync(join(bin, "git"), stub, { mode: 0o755 });
	const { no } = await make("one", { branch: "agent/x", env: { PATH: `${bin}:${process.env.PATH}` } });
	assert.deepEqual(no, ["there is no disk space left there"]);
	empty("one");
	assert.deepEqual(beside(), []);
	assert.deepEqual((await make("one", { branch: "agent/x" })).branch, ["agent/x"]);
});

it("goes on after a cut anywhere, and never touches what is in the folder", async () => {
	const branch = "agent/issue-1-login";
	const fetched = await fetchIt({ branch });
	// Cut while its files were written.
	const left = `${signOf("one")}.1`;
	mkdirSync(join(left, ".git"), { recursive: true });
	writeFileSync(join(left, ".git/index.lock"), "");
	assert.deepEqual((await add("one", fetched, { branch, tries: 2 })).branch, [branch]);
	assert.ok(!existsSync(left) && existsSync(join(folderOf("one"), "README.md")));
	// Cut in the middle of the move, its folder gone.
	const two = folderOf("two");
	rmSync(two, { recursive: true });
	const making = `${signOf("two")}.1`;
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
	// One that reads another repository.
	git(top, "clone", "-q", "--shared", world.bare("acme/tienda"), folderOf("six"));
	assert.deepEqual((await look("six", true)).is, ["other"]);
	writeFileSync(join(folderOf("two"), "notes.txt"), "mine\n");
	assert.deepEqual((await look("two", true)).is, ["other"]);
	git(folderOf("three"), "init", "-q");
	assert.deepEqual((await look("three", true)).is, ["other"]);
	await make("four");
	rmSync(join(folderOf("four"), ".git"), { recursive: true });
	writeFileSync(join(folderOf("four"), ".git"), "gitdir: /nowhere\n");
	assert.deepEqual((await look("four")).is, ["other"]);
	await make("five");
	const own = git(folderOf("five"), "rev-parse", "--absolute-git-dir");
	writeFileSync(join(own, "HEAD"), `${"0".repeat(39)}1\n`);
	const five = await look("five");
	assert.deepEqual([five.is, five.no], [undefined, ["the git in its folder can't be read"]]);
});

it("once given up puts nothing there, however late a try goes on", async () => {
	const fetched = await fetchIt();
	const bin = join(top, "bin");
	mkdirSync(bin);
	const real = execFileSync("which", ["git"], { encoding: "utf8" }).trim();
	// It stops once its files are ready, before it puts them in the folder.
	const stub = `#!/bin/sh\n"${real}" "$@"; was=$?\ncase "$*" in *"reset -q --hard"*) touch "${top}/made"; while [ ! -e "${top}/go" ]; do sleep 0.05; done ;; esac\nexit $was\n`;
	writeFileSync(join(bin, "git"), stub, { mode: 0o755 });
	const late = add("one", fetched, { branch: "agent/x", env: { PATH: `${bin}:${process.env.PATH}` } });
	while (!existsSync(join(top, "made"))) await new Promise((resolve) => setTimeout(resolve, 20));
	assert.deepEqual((await look("one", true)).is, ["empty"]);
	writeFileSync(join(top, "go"), "");
	assert.ok((await late).no);
	empty("one");
	assert.deepEqual(beside(), ["one.over"]);
});

/** Git that kills the script that runs it as it is to do `what`, or once it did it. */
const killing = (what: string, when: "before" | "after") => {
	const bin = join(top, `bin ${what} ${when}`.replace(/[^a-z]+/g, "-"));
	mkdirSync(bin);
	const real = execFileSync("which", ["git"], { encoding: "utf8" }).trim();
	const done = when === "after" ? `"${real}" "$@"; ` : "";
	// The script, or what it started to run git in, and then the script.
	const kill = `${done}up=$(ps -o ppid= -p $PPID); case $(ps -o comm= -p $up) in sh|dash|bash) kill -9 $up ;; esac; kill -9 $PPID; exit 1`;
	writeFileSync(join(bin, "git"), `#!/bin/sh\ncase "$*" in *"${what}"*) ${kill} ;; esac\nexec "${real}" "$@"\n`, {
		mode: 0o755,
	});
	return { PATH: `${bin}:${process.env.PATH}` };
};
const base = () => join(root, "acme/tienda.git");
const CUTS = [
	["init -q", "after"],
	["config remote.origin.url", "after"],
	["update-ref refs/heads", "before"],
	["symbolic-ref HEAD", "after"],
	["reset -q --hard", "after"],
] as const;

it("leaves nothing of a cut try, in its folder, beside it nor in the clone, wherever it was cut", async () => {
	const fetched = await fetchIt();
	const refs = git(base(), "for-each-ref");
	const left = () => beside().filter((name) => !name.endsWith(".over"));
	for (const [at, [what, when]] of CUTS.entries()) {
		const env = killing(what, when);
		// Somebody writes in its folder before the next try, that then makes nothing.
		await add(`a${at}`, fetched, { branch: "agent/x", env }).catch(() => undefined);
		assert.deepEqual(left(), [`a${at}.1`], `${what} ${when}`);
		writeFileSync(join(folderOf(`a${at}`), "notes.txt"), "mine\n");
		assert.match((await add(`a${at}`, fetched, { branch: "agent/x", tries: 2 })).no![0]!, /something else/);
		assert.deepEqual((await look(`a${at}`, true)).is, ["other"]);
		assert.deepEqual(left(), [], `${what} ${when}, looked at`);
		assert.deepEqual(readdirSync(folderOf(`a${at}`)), ["notes.txt"]);
		// Nobody looks at it any more: another session's does it.
		await add(`b${at}`, fetched, { branch: "agent/y", env }).catch(() => undefined);
		mkdirSync(`${signOf(`b${at}`)}.over`);
		assert.deepEqual((await add(`c${at}`, fetched, { branch: "agent/z" })).branch, ["agent/z"]);
		assert.deepEqual(left(), [], `${what} ${when}, swept`);
	}
	assert.equal(git(base(), "for-each-ref"), refs);
	assert.equal(git(base(), "worktree", "list").split("\n").length, 1);
});

it("gives each session a git of its own: nothing it does is written in the clone, that it only reads", async () => {
	world.commit("acme/tienda", { "README.md": "two\n" });
	git(world.bare("acme/tienda"), "tag", "v1", "main");
	const made = await make("one", { branch: "agent/x" });
	assert.deepEqual([made.own, made.made], [["yes"], ["yes"]]);
	const folder = folderOf("one");
	assert.ok(statSync(join(folder, ".git")).isDirectory());
	assert.equal(git(folder, "config", "remote.origin.url"), git(base(), "config", "remote.origin.url"));
	assert.match(git(folder, "config", "remote.origin.url"), /github\.com.acme\/tienda\.git$/);
	assert.equal(git(folder, "rev-parse", "origin/HEAD"), git(folder, "rev-parse", "origin/main"));
	// Not even let: as whoever shuts a session in leaves it.
	execFileSync("chmod", ["-R", "a-w", join(top, "Application Support", "repos")]);
	try {
		writeFileSync(join(folder, "new.ts"), "new\n");
		git(folder, "add", ".");
		git(folder, "commit", "-qm", "new");
		writeFileSync(join(folder, "new.ts"), "newer\n");
		git(folder, "stash");
		git(folder, "gc", "-q", "--prune=now");
		git(folder, "push", "-q", "-u", "origin", "HEAD");
		git(folder, "push", "-q");
		const newest = world.commit("acme/tienda", { "README.md": "three\n" });
		git(folder, "fetch", "-q");
		assert.equal(git(folder, "rev-parse", "origin/main"), newest);
		assert.equal(git(folder, "log", "--format=%s", "-1"), "new");
		git(folder, "fsck");
	} finally {
		execFileSync("chmod", ["-R", "u+w", join(top, "Application Support", "repos")]);
	}
	assert.match(git(world.bare("acme/tienda"), "branch", "--list", "agent/*"), /agent\/x/);
	assert.equal(git(base(), "for-each-ref", "refs/heads"), "");
});

it("keeps in the clone all that a session reads, whatever is deleted on GitHub and run in the clone", async () => {
	const old = world.commit("acme/tienda", { "README.md": "old\n" });
	await make("one", { branch: "agent/x" });
	const work = join(top, "git-forced");
	git(top, "clone", "-q", world.bare("acme/tienda"), work);
	git(work, "reset", "-q", "--hard", "HEAD~1");
	git(work, "commit", "-q", "--allow-empty", "-m", "forced");
	git(work, "push", "-q", "-f", "origin", "HEAD:main");
	assert.notDeepEqual((await fetchIt()).start, [old]);
	const all = (...args: string[]) => {
		try {
			git(base(), ...args);
		} catch {}
	};
	all("reflog", "expire", "--expire=now", "--all");
	all("gc", "--prune=now");
	all("prune", "--expire=now");
	all("repack", "-a", "-d");
	all("repack", "-A", "-d", "--unpack-unreachable=now");
	for (const task of ["gc", "loose-objects", "incremental-repack", "pack-refs"])
		all("maintenance", "run", `--task=${task}`);
	git(folderOf("one"), "fsck");
	assert.equal(git(folderOf("one"), "show", "HEAD:README.md"), "old");
	assert.equal(git(folderOf("one"), "rev-parse", "HEAD"), old);
});

it("makes a clone that was deleted again at its place, and those who read it work again", async () => {
	await make("one", { branch: "agent/x" });
	git(folderOf("one"), "commit", "-q", "--allow-empty", "-m", "mine");
	rmSync(base(), { recursive: true });
	assert.throws(() => git(folderOf("one"), "log"), /alternate|bad object/);
	assert.deepEqual((await look("one")).is, ["other"]);
	assert.deepEqual((await make("two", { branch: "agent/y" })).branch, ["agent/y"]);
	assert.equal(git(folderOf("one"), "log", "--format=%s", "-1"), "mine");
	git(folderOf("one"), "fsck");
	assert.deepEqual((await look("one")).is, ["worktree"]);
});

it("brings a clone made anew what each session read in the one before, again until GitHub gives it", async () => {
	const bare = world.bare("acme/tienda");
	const pull = (number: number, text: string) => {
		const commit = world.commit("acme/tienda", { "README.md": text }, "pull");
		git(bare, "update-ref", `refs/pull/${number}/head`, commit);
		git(bare, "branch", "-D", "pull");
		return commit;
	};
	const began: Record<string, string> = {};
	const looks = async (name: string, number: number, text: string) => {
		began[name] = pull(number, text);
		await make(name, { pr: String(number) });
	};
	await looks("open", 7, "open\n");
	await looks("forced", 8, "forced\n");
	pull(8, "another\n");
	await looks("gone", 9, "gone\n");
	git(bare, "update-ref", "-d", "refs/pull/9/head");
	// Work on somebody's branch that the clone had already, and that was forced after.
	const other = world.commit("acme/tienda", { "README.md": "other\n" }, "other");
	git(base(), "fetch", "-q", "origin", "other:refs/remotes/origin/other");
	began.worker = (await make("worker", { branch: "agent/x" })).commit![0]!;
	git(folderOf("worker"), "switch", "-q", "-c", "mine", "origin/other");
	git(folderOf("worker"), "commit", "-q", "--allow-empty", "-m", "mine");
	world.commit("acme/tienda", { "README.md": "instead\n" }, "other");
	git(folderOf("worker"), "fetch", "-q", "origin");
	// And one that nobody has any more, that keeps none of the others from theirs.
	began.lost = "0123456789".repeat(4);
	git(folderOf("lost"), "init", "-q");

	const names = ["open", "forced", "gone", "worker"];
	const broken = () =>
		names.filter((name) => {
			try {
				git(folderOf(name), "fsck");
				return git(folderOf(name), "log", "--format=%H").length === 0;
			} catch {
				return true;
			}
		});
	rmSync(base(), { recursive: true });
	assert.ok((await fetchIt()).start);
	assert.deepEqual(broken(), names);
	// GitHub went away right after the main branch: nothing remembers that, and the next opening asks again.
	await mend(began, { GIT_CONFIG_GLOBAL: world.config("offline", "http://127.0.0.1:9/") });
	assert.deepEqual(broken(), names);
	await fetchIt();
	await mend(began);
	assert.deepEqual(broken(), []);
	assert.equal(git(folderOf("worker"), "rev-parse", "HEAD~1"), other);
	assert.equal(git(folderOf("worker"), "status", "--porcelain"), "");

	// By hand, as its agents are told: always by the commit.
	rmSync(base(), { recursive: true });
	await fetchIt();
	for (const name of ["open", "forced", "gone"]) git(folderOf(name), "fetch", "-q", "origin", began[name]!);
	assert.throws(() => git(folderOf("worker"), "log"), new RegExp(other));
	git(folderOf("worker"), "fetch", "-q", "origin", other);
	assert.deepEqual(broken(), []);
});

it("asks for others each time when many are gone from GitHub, so one that is there comes", async () => {
	const commit = world.commit("acme/tienda", { "README.md": "theirs\n" }, "theirs");
	git(world.bare("acme/tienda"), "update-ref", "refs/pull/7/head", commit);
	git(world.bare("acme/tienda"), "branch", "-D", "theirs");
	await make("looks", { pr: "7" });
	const readers: Record<string, string> = { looks: commit };
	// Before it by their numbers, and more than are asked for at once.
	for (let at = 10; at < 35; at++) {
		readers[`gone${at}`] = `${"0".repeat(38)}${at}`;
		git(folderOf(`gone${at}`), "init", "-q");
	}
	rmSync(base(), { recursive: true });
	await fetchIt();
	const reads = () => {
		try {
			return git(folderOf("looks"), "log", "--format=%H", "-1") === commit;
		} catch {
			return false;
		}
	};
	// Each has 20 chances in 26.
	for (let times = 0; times < 15 && !reads(); times++) await mend(readers);
	assert.ok(reads());
});

/** The two commands that the README and the agents have for a folder whose clone is damaged. */
const letGo = (folder: string, commit: string) => {
	renameSync(join(folder, ".git/objects/info/alternates"), join(folder, ".git/alternates.antes"));
	git(folder, "fetch", "-q", "--refetch", "origin", commit);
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
for (const [what, how] of DAMAGES)
	for (const packed of [false, true])
		it(`a session gets on by itself with a ${what} ${how} in the clone${packed ? ", in a pack" : ""}`, async () => {
			const bare = world.bare("acme/tienda");
			await fetchIt();
			if (packed) git(base(), "config", "fetch.unpackLimit", "1");
			const commit = world.commit("acme/tienda", { "README.md": "p1\n", "new.ts": "new\n" }, "pull");
			git(bare, "update-ref", "refs/pull/7/head", commit);
			await make("looks", { pr: "7" });
			await make("works", { commit });

			const works = folderOf("works");
			git(works, "switch", "-q", "-c", "mine");
			writeFileSync(join(works, "mine.ts"), "mine\n");
			git(works, "add", ".");
			git(works, "commit", "-qm", "mine");
			writeFileSync(join(works, "mine.ts"), "stashed\n");
			git(works, "stash", "-q");
			writeFileSync(join(works, "loose.ts"), "loose\n");
			// The pull request is forced: only by its number is that commit still had.
			world.commit("acme/tienda", { "README.md": "p2\n" }, "pull");
			git(bare, "update-ref", "refs/pull/7/head", "pull");

			const object = git(bare, "rev-parse", { commit, tree: `${commit}^{tree}`, file: `${commit}:new.ts` }[what]);
			let at = join(base(), "objects", object.slice(0, 2), object.slice(2));
			let from = 0;
			if (packed) {
				const pack = join(base(), "objects/pack");
				for (const name of readdirSync(pack).filter((each) => each.endsWith(".idx"))) {
					const line = git(base(), "verify-pack", "-v", join(pack, name))
						.split("\n")
						.find((each) => each.startsWith(object));
					if (line === undefined) continue;
					at = join(pack, name.replace(/idx$/, "pack"));
					from = Number(line.split(/\s+/)[4]);
				}
			}
			assert.ok(existsSync(at));
			execFileSync("chmod", ["u+w", at]);
			if (how === "deleted") rmSync(at);
			else if (how === "empty") writeFileSync(at, "");
			else {
				const bytes = readFileSync(at);
				bytes.fill("garbage!", from, from + 8);
				writeFileSync(at, bytes);
			}
			const left = execFileSync("find", [base(), "-type", "f", "-printf", "%P %s %T@\n"], { encoding: "utf8" });
			const failing = ["looks", "works"].filter((name) => {
				try {
					git(folderOf(name), "fsck");
					return false;
				} catch {
					return true;
				}
			});
			assert.deepEqual(failing, ["looks", "works"]);

			for (const name of failing) letGo(folderOf(name), commit);
			assert.equal(git(folderOf("looks"), "status", "--porcelain"), "");
			assert.equal(git(works, "status", "--porcelain"), "?? loose.ts");
			assert.match(git(works, "stash", "show", "-p"), /stashed/);
			// All they do goes on, and with no clone at all.
			for (const name of failing) {
				const folder = folderOf(name);
				git(folder, "log", "-p");
				git(folder, "commit", "-q", "--allow-empty", "-m", "after");
				git(folder, "gc", "-q", "--prune=now");
				git(folder, "push", "-q", "-f", "origin", `HEAD:refs/heads/${name}`);
				git(folder, "fetch", "-q", "origin");
			}
			assert.equal(
				execFileSync("find", [base(), "-type", "f", "-printf", "%P %s %T@\n"], { encoding: "utf8" }),
				left,
				"the clone is as it was",
			);
			renameSync(base(), `${base()}.gone`);
			for (const name of failing) git(folderOf(name), "fsck");
			assert.equal(git(folderOf("looks"), "rev-parse", "HEAD~1"), commit);
			assert.equal(git(works, "show", "HEAD:mine.ts"), "mine");
		});

it("a session goes back as it was when it can't be brought a copy", async () => {
	const { commit } = await make("one", { branch: "agent/x" });
	const folder = folderOf("one");
	const alternates = join(folder, ".git/objects/info/alternates");
	const before = readFileSync(alternates, "utf8");
	renameSync(world.bare("acme/tienda"), `${world.bare("acme/tienda")}-gone`);
	assert.throws(() => letGo(folder, commit![0]!), /does not appear to be a git repository|not found/);
	renameSync(join(folder, ".git/alternates.antes"), alternates);
	assert.equal(readFileSync(alternates, "utf8"), before);
	git(folder, "fsck");
});

it("says so where git is too old for a clone it can't keep safe, and leaves the clone as it was", async () => {
	const bin = join(top, "old");
	mkdirSync(bin);
	const real = execFileSync("which", ["git"], { encoding: "utf8" }).trim();
	// It refuses a repository with an extension it doesn't know.
	const stub = `#!/bin/sh\ncase "$*" in *"rev-parse --git-dir"*) if [ "$("${real}" config -f "${base()}/config" extensions.preciousObjects)" = true ]; then echo "fatal: unknown repository extension" >&2; exit 128; fi ;; *--version*) echo "git version 2.6.0"; exit 0 ;; esac\nexec "${real}" "$@"\n`;
	writeFileSync(join(bin, "git"), stub, { mode: 0o755 });
	const { no } = await fetchIt({ env: { PATH: `${bin}:${process.env.PATH}` } });
	assert.deepEqual(no, ["its git (git version 2.6.0) is too old to keep a clone safe: 2.7 or later is needed"]);
	assert.doesNotMatch(world.settingsOf(base()), /precious/i);
	assert.ok((await fetchIt()).start);
	assert.match(world.settingsOf(base()), /preciousObjects = true/i);
});

it("leaves a worktree of the clone, as they were made before, as it is", async () => {
	const fetched = await fetchIt();
	const folder = folderOf("one");
	rmSync(folder, { recursive: true });
	git(base(), "config", "--unset", "extensions.preciousObjects");
	git(base(), "worktree", "add", "-q", "-b", "agent/x", folder, fetched.start![0]!);
	writeFileSync(join(folder, "new.ts"), "new\n");
	const before = [git(folder, "status", "--porcelain", "--branch"), readFileSync(join(folder, ".git"), "utf8")];
	// A new session's comes beside it, and its own is looked at and tried again.
	assert.deepEqual((await fetchIt({ branch: "agent/x" })).taken, ["agent/x"]);
	await make("two", { branch: "agent/y" });
	const again = await make("one", { branch: "agent/x", tries: 2 });
	assert.deepEqual([again.is, again.branch, again.own, again.made], [["worktree"], ["agent/x"], undefined, undefined]);
	assert.deepEqual((await look("one", true)).own, undefined);
	assert.deepEqual(
		[git(folder, "status", "--porcelain", "--branch"), readFileSync(join(folder, ".git"), "utf8")],
		before,
	);
	git(folder, "add", ".");
	git(folder, "commit", "-qm", "new");
	git(folder, "push", "-q", "-u", "origin", "HEAD");
	git(folder, "fetch", "-q");
	git(base(), "worktree", "remove", folder);
	assert.match(git(base(), "log", "--oneline", "agent/x"), /new/);
});

it("deletes what a killed fetch left in the clone, and nothing new or that a program has open", async () => {
	await fetchIt();
	const pack = join(root, "acme/tienda.git/objects/pack");
	const loose = join(root, "acme/tienda.git/objects/ab");
	mkdirSync(loose, { recursive: true });
	const files = [
		join(pack, "tmp_pack_old"),
		join(loose, "tmp_obj_old"),
		join(pack, "tmp_pack_new"),
		join(pack, "tmp_pack_open"),
	];
	for (const file of files) writeFileSync(file, "x");
	const old = new Date(Date.now() - 2 * 60 * 60_000);
	for (const file of [files[0]!, files[1]!, files[3]!]) utimesSync(file, old, old);
	const open = openSync(files[3]!, "a");
	try {
		assert.ok((await fetchIt()).start);
	} finally {
		closeSync(open);
	}
	assert.deepEqual(
		files.map((file) => existsSync(file)),
		[false, false, true, true],
	);
	assert.ok(git(join(root, "acme/tienda.git"), "fsck") !== undefined);
});

/** A folder on another disk than the tests', where there is one. */
const OTHER_DISK = ["/dev/shm", "/tmp"].find((at) => existsSync(at) && statSync(at).dev !== statSync(tmpdir()).dev);
it("makes one with the sessions' folders and the clones on two disks", { skip: OTHER_DISK === undefined }, async () => {
	const far = realpathSync(await mkdtemp(join(OTHER_DISK!, "trees-")));
	try {
		const fetched = await fetchIt();
		const folder = join(far, "one");
		mkdirSync(folder);
		const making = join(far, ".ram4.balancer/one.1");
		const made = await run(ADD, [root, "acme/tienda", folder, making, fetched.start![0]!, "agent/x"]);
		assert.deepEqual([made.folder, made.branch, made.no], [[folder], ["agent/x"], undefined]);
		assert.equal(git(folder, "status", "--porcelain"), "");
	} finally {
		await rm(far, { recursive: true, force: true });
	}
});

it("touches no clone of the person's, nor their git's settings and hooks", async () => {
	const theirs = join(top, "tienda");
	git(top, "clone", "-q", world.bare("acme/tienda"), theirs);
	writeFileSync(join(theirs, "README.md"), "half done\n");
	const hooks = join(top, "hooks");
	mkdirSync(hooks);
	const ran = `#!/bin/sh\necho "$0" >>"${top}/ran"\nexit 1\n`;
	for (const hook of ["post-checkout", "reference-transaction", "post-index-change", "pre-auto-gc"])
		writeFileSync(join(hooks, hook), ran, { mode: 0o755 });
	writeFileSync(join(top, "watcher"), ran, { mode: 0o755 });
	git(top, "config", "--global", "core.fsmonitor", join(top, "watcher"));
	git(top, "config", "--global", "core.hooksPath", hooks);
	// Everything of theirs is in a repository of its own: git looks for one in the folders above.
	execFileSync("git", ["-c", "core.hooksPath=/dev/null", "init", "-q", top], {
		env: { ...process.env, ...world.env },
	});
	const before = [world.settings(), git(theirs, "status", "--porcelain"), git(theirs, "for-each-ref")];
	rmSync(join(top, "ran"), { force: true });
	assert.deepEqual((await make("one", { branch: "agent/x" })).branch, ["agent/x"]);
	assert.deepEqual((await look("one", true)).is, ["worktree"]);
	assert.deepEqual((await look("two", true)).is, ["empty"]);
	assert.ok(!existsSync(join(top, "ran")), "no hook ran");
	assert.deepEqual([world.settings(), git(theirs, "status", "--porcelain"), git(theirs, "for-each-ref")], before);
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
