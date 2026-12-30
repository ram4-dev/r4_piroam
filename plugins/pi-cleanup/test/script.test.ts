// The machine's script, run for real by each `sh` there is here, over made-up repos: what it tells of each, and that it
// changes nothing. The macOS way of looking at programs runs with the real `lsof`, by a `uname` that says so.
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, lstatSync, mkdirSync, readdirSync, readFileSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { byContent } from "../rules.ts";
import { readLook } from "../script.ts";
import { box, git, ID, put, repo, run, told, URL_AT } from "./repos.ts";

let b: Awaited<ReturnType<typeof box>>;
let at: string;
beforeEach(async () => {
	b = await box();
	at = join(b.at, ID);
	mkdirSync(at);
});
afterEach(() => b.close());

const has = (name: string) => spawnSync("sh", ["-c", `command -v ${name}`]).status === 0;
const SHELLS = [["sh"], ["dash"], ["bash", "--posix"], ["busybox", "sh"], ["zsh", "--emulate", "sh"]].filter(([sh]) =>
	has(sh!),
);
const keys = (how = {}) => byContent(at, told(at, how)).map(({ key }) => key);
const names = (key: string) => byContent(at, told(at)).find((each) => each.key === key)?.names;
/** A command put before the real ones. */
const shim = (name: string, text: string): string => {
	const bin = join(b.at, "bin");
	put(join(bin, name), `#!/bin/sh\n${text}\n`);
	chmodSync(join(bin, name), 0o755);
	return bin;
};

/** Every path below `folder`, with all that a change would leave on it. */
const picture = (folder: string): string[] =>
	readdirSync(folder, { recursive: true, encoding: "utf8" })
		.sort()
		.map((name) => {
			const { mode, size, mtimeMs, ctimeMs, ino } = lstatSync(join(folder, name));
			return [name, mode, size, mtimeMs, ctimeMs, ino].join("|");
		});

for (const sh of SHELLS)
	describe(`with ${sh.join(" ")}`, () => {
		it("finds nothing to say of a clean clone, wherever it is", () => {
			const sha = repo(join(at, "con espacio", "ñandú\nen dos líneas"));
			put(join(at, "con espacio", "ñandú\nen dos líneas", "node_modules", "x", "index.js"));
			const seen = told(at, { sh });
			assert.deepEqual(byContent(at, seen), []);
			assert.deepEqual(
				seen.repos.map(({ at, kind, tips }) => ({ at, kind, tips })),
				[{ at: join(at, "con espacio", "ñandú\nen dos líneas"), kind: "clone", tips: [{ sha, branch: "main" }] }],
			);
			assert.ok(seen.sizeKb > 0);
			assert.equal(seen.real, at);
		});
		it("names files with line breaks, accents and spaces", () => {
			repo(join(at, "app"));
			put(join(at, "app", "nuevo\narchivo ü.txt"));
			put(join(at, "suelto\n@end"));
			const seen = told(at, { sh });
			assert.deepEqual(seen.repos[0]!.changed, ["nuevo\narchivo ü.txt"]);
			assert.deepEqual(seen.loose, [join(at, "suelto\n@end")]);
		});
		it("works in a folder whose own path has a line break", () => {
			const odd = join(b.at, "raíz\nrara", ID);
			repo(join(odd, "app"));
			const seen = told(odd, { sh });
			assert.equal(seen.real, odd);
			assert.deepEqual(byContent(odd, seen), []);
		});
		it("stops by itself when its time is up, with what it started", () => {
			repo(join(at, "app"));
			const path = shim("git", `echo $$ > ${join(b.at, "pid")}; exec sleep 100`);
			const start = Date.now();
			const { stdout } = run(at, { sh, seconds: 1, path });
			assert.equal(readLook(stdout, at), "slow");
			assert.ok(Date.now() - start < 20_000);
			const pid = readFileSync(join(b.at, "pid"), "utf8").trim();
			// Killed, it may take a moment to be gone.
			const runs = () => spawnSync("kill", ["-0", pid]).status === 0;
			for (const end = Date.now() + 5_000; runs() && Date.now() < end; ) spawnSync("sleep", ["0.1"]);
			assert.equal(runs(), false, "git was left running");
		});
	});

it("changes nothing in the folder", () => {
	repo(join(at, "app"));
	put(join(at, "app", "a.txt"), "changed\n");
	put(join(at, "app", ".env"));
	put(join(at, "loose"));
	const before = picture(at);
	assert.ok(before.length > 20);
	told(at);
	assert.deepEqual(picture(at), before);
});

it("tells of changed, staged and new files", () => {
	repo(join(at, "app"));
	assert.deepEqual(keys(), []);
	put(join(at, "app", "a.txt"), "changed\n");
	assert.deepEqual(names("changes"), ["app/a.txt"]);
	git(join(at, "app"), "add", ".");
	assert.deepEqual(names("changes"), ["app/a.txt"]);
});
it("tells of new files though the repo says not to show them", () => {
	repo(join(at, "app"));
	git(join(at, "app"), "config", "status.showUntrackedFiles", "no");
	put(join(at, "app", "new"));
	assert.deepEqual(keys(), ["changes"]);
});
it("tells of ignored files, but for what a command makes again", () => {
	repo(join(at, "app"));
	put(join(at, "app", "node_modules", "x.js"));
	assert.deepEqual(keys(), []);
	put(join(at, "app", ".env"));
	put(join(at, "app", "dist", "x.js"));
	assert.deepEqual(names("ignored"), ["app/.env", "app/dist/"]);
});
it("tells of a file, or a link, with the name of a folder that is made again", () => {
	const app = join(at, "app");
	repo(app);
	put(join(app, ".git", "info", "exclude"), "node_modules*\n.next\n");
	put(join(app, "node_modules2"));
	put(join(app, "node_modules"));
	symlinkSync(b.at, join(app, ".next"));
	assert.deepEqual(names("ignored")?.toSorted(), ["app/.next", "app/node_modules", "app/node_modules2"]);
});
it("tells of changes git was told to hide", () => {
	repo(join(at, "app"));
	git(join(at, "app"), "update-index", "--assume-unchanged", "a.txt");
	put(join(at, "app", "a.txt"), "changed\n");
	assert.deepEqual(keys(), ["hidden"]);
	git(join(at, "app"), "update-index", "--no-assume-unchanged", "a.txt");
	git(join(at, "app"), "update-index", "--skip-worktree", "a.txt");
	assert.deepEqual(keys(), ["hidden"]);
});
it("tells of a repo inside another's node_modules", () => {
	repo(join(at, "app"));
	repo(join(at, "app", "node_modules", "dep"));
	put(join(at, "app", "node_modules", "dep", "new"));
	assert.deepEqual(names("changes"), ["app/node_modules/dep/new"]);
});
it("tells of a stash", () => {
	repo(join(at, "app"));
	put(join(at, "app", "a.txt"), "changed\n");
	git(join(at, "app"), "stash");
	assert.deepEqual(keys(), ["stash"]);
});
it("tells of a rebase half done", () => {
	repo(join(at, "app"));
	mkdirSync(join(at, "app", ".git", "rebase-merge"));
	assert.deepEqual(keys(), ["rebase"]);
});
it("tells of submodules", () => {
	repo(join(at, "app"));
	put(join(at, "app", ".git", "modules", "x", "HEAD"));
	assert.deepEqual(keys(), ["modules"]);
});
it("tells of commits that only a tag has", () => {
	const app = join(at, "app");
	repo(app);
	git(app, "checkout", "-q", "--detach");
	git(app, "commit", "-q", "--allow-empty", "-m", "two");
	git(app, "tag", "only");
	git(app, "checkout", "-q", "main");
	assert.deepEqual(keys(), ["other"]);
	git(app, "branch", "b", "only");
	assert.deepEqual(keys(), []);
});
it("gives every branch's commit, and that of each loose HEAD, linked worktrees' too", () => {
	const app = join(at, "app");
	const one = repo(app);
	git(app, "branch", "feature/x");
	git(app, "worktree", "add", "-q", "--detach", join(at, "linked"));
	git(join(at, "linked"), "commit", "-q", "--allow-empty", "-m", "loose");
	const loose = git(join(at, "linked"), "rev-parse", "HEAD");
	const seen = told(at);
	assert.deepEqual(byContent(at, seen), []);
	const clone = seen.repos.find(({ kind }) => kind === "clone")!;
	assert.deepEqual(clone.tips, [
		{ sha: one, branch: "feature/x" },
		{ sha: one, branch: "main" },
		{ sha: loose, branch: "" },
	]);
	assert.deepEqual(seen.repos.map(({ kind }) => kind).sort(), ["clone", "inner"]);
	git(app, "checkout", "-q", "--detach");
	git(app, "commit", "-q", "--allow-empty", "-m", "loose too");
	assert.ok(told(at).repos.some(({ tips }) => tips.some(({ sha }) => sha === git(app, "rev-parse", "HEAD"))));
});
describe("what was brought from a remote", () => {
	/** A clone whose remote had `main`, `old` (behind it) and `gone`, with a commit of its own each. */
	const brought = () => {
		const app = join(at, "app");
		const old = repo(app);
		git(app, "commit", "-q", "--allow-empty", "-m", "main goes on");
		git(app, "checkout", "-q", "-b", "gone");
		git(app, "commit", "-q", "--allow-empty", "-m", "theirs");
		const gone = git(app, "rev-parse", "HEAD");
		git(app, "checkout", "-q", "main");
		git(app, "branch", "-q", "-D", "gone");
		git(app, "update-ref", "refs/remotes/origin/main", "main");
		git(app, "update-ref", "refs/remotes/origin/old", old);
		git(app, "update-ref", "refs/remotes/origin/feature/gone", gone);
		git(app, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
		return { app, gone };
	};
	it("is told of when no branch here has it, and only what none of the others has behind it", () => {
		const { app, gone } = brought();
		assert.deepEqual(told(at).repos[0]!.far, [{ sha: gone, ref: "origin/feature/gone" }]);
		git(app, "branch", "mine", gone);
		assert.deepEqual(
			told(at).repos[0]!.far.filter(({ sha }) => sha !== gone),
			[],
		);
		assert.deepEqual(byContent(at, told(at)), []);
	});
	it("can't be gone over: the repo is kept", () => {
		brought();
		const real = execFileSync("sh", ["-c", "command -v git"], { encoding: "utf8" }).trim();
		const path = shim("git", `case " $* " in *" merge-base "*) exit 1 ;; esac\nexec ${real} "$@"`);
		assert.deepEqual(keys({ path }), ["unreadable"]);
	});
	it("is of too many branches: the repo is kept, and it is said", () => {
		const { app } = brought();
		const tree = git(app, "rev-parse", "HEAD^{tree}");
		const lines = Array.from({ length: 2_000 }, (_none, n) =>
			[
				`commit refs/remotes/origin/b${n}`,
				`committer T <t@example.com> ${1_700_000_000 + n} +0000`,
				...["data 1", "x", `M 040000 ${tree} `, ""],
			].join("\n"),
		);
		execFileSync("git", ["-C", app, "fast-import", "--quiet"], { input: lines.join("\n") });
		assert.deepEqual(keys(), ["many"]);
	});
});
it("tells of a clone with worktrees elsewhere", () => {
	repo(join(at, "app"));
	git(join(at, "app"), "worktree", "add", "-q", join(b.at, "else"), "-b", "other");
	assert.deepEqual(names("worktrees"), [join(b.at, "else")]);
});
it("asks of a worktree of a repo elsewhere only that its commit is in a branch", () => {
	const base = join(b.at, "base");
	repo(base);
	put(join(base, "a.txt"), "stashed\n");
	git(base, "stash");
	const linked = join(at, "app");
	git(base, "worktree", "add", "-q", linked, "-b", "mine");
	git(linked, "commit", "-q", "--allow-empty", "-m", "kept by its branch");
	let [one] = told(at).repos;
	assert.deepEqual([one!.kind, one!.branch, one!.tips, one!.stash], ["worktree", "mine", [], false]);
	git(linked, "checkout", "-q", "--detach");
	assert.deepEqual(told(at).repos[0]!.tips, []);
	git(linked, "commit", "-q", "--allow-empty", "-m", "nobody's");
	[one] = told(at).repos;
	assert.deepEqual(one!.tips, [{ sha: git(linked, "rev-parse", "HEAD"), branch: "" }]);
	put(join(linked, "new"));
	assert.deepEqual(keys(), ["changes"]);
});
it("looks at a worktree that is the folder itself, of a bare clone elsewhere, as Balancer leaves one", () => {
	const from = join(b.at, "from");
	repo(from);
	const bare = join(b.at, "repos", "app.git");
	git(from, "clone", "-q", "--bare", from, bare);
	git(bare, "remote", "set-url", "origin", URL_AT);
	git(bare, "worktree", "add", "-q", at, "-b", "agent/x");
	const [one, ...more] = told(at).repos;
	assert.deepEqual(more, []);
	assert.deepEqual([one!.at, one!.kind, one!.branch, one!.tips, one!.far], [at, "worktree", "agent/x", [], []]);
	assert.deepEqual(one!.remotes, [{ name: "origin", url: URL_AT }]);
	assert.deepEqual(keys(), []);
	put(join(at, "new"));
	assert.deepEqual(names("changes"), ["new"]);
});
it("tells of a repo git can't read, and of one that says to be somewhere else", () => {
	mkdirSync(join(at, "app", ".git"), { recursive: true });
	assert.deepEqual(keys(), ["unreadable"]);
	repo(join(at, "moved"));
	git(join(at, "moved"), "config", "core.worktree", b.at);
	assert.deepEqual(names("unreadable")?.toSorted(), ["app", "moved"]);
});
it("tells of a repo git fails on halfway", () => {
	repo(join(at, "app"));
	const real = execFileSync("sh", ["-c", "command -v git"], { encoding: "utf8" }).trim();
	for (const part of ["status", "worktree"]) {
		const path = shim("git", `case " $* " in *" ${part} "*) exit 1 ;; esac\nexec ${real} "$@"`);
		assert.deepEqual(keys({ path }), ["unreadable"], part);
	}
});
it("tells of files out of any repo, links included", () => {
	repo(join(at, "app"));
	put(join(at, "notes", "idea.md"));
	symlinkSync("/nowhere", join(at, "link"));
	assert.deepEqual(names("loose")?.toSorted(), ["link", "notes/idea.md"]);
});
it("tells of a part it can't look at", { skip: process.getuid?.() === 0 }, () => {
	put(join(at, "closed", "x"));
	chmodSync(join(at, "closed"), 0o000);
	try {
		assert.ok(keys().includes("unlooked"));
	} finally {
		chmodSync(join(at, "closed"), 0o755);
	}
});
it("says so when it couldn't go over what is out of the repos to the end", () => {
	const real = execFileSync("sh", ["-c", "command -v find"], { encoding: "utf8" }).trim();
	const path = shim("find", `${real} "$@"\ncase " $* " in *" -print0 "*) exit 1 ;; esac`);
	assert.deepEqual(byContent(at, told(at, { path })), [{ key: "unlooked", names: ["loose"] }]);
});
it("tells of something mounted there", () => {
	assert.deepEqual(keys({ path: shim("mount", `echo "/dev/x on ${at}/disk type ext4"`) }), ["mounted"]);
	assert.deepEqual(keys({ path: shim("mount", "exit 1") }), ["unlooked"]);
});

describe("programs", () => {
	const mac = () => shim("uname", "echo Darwin");
	const started = async (cwd: string, command: string) => {
		const child = spawn("sh", ["-c", `${command}; echo ready; exec sleep 100`], {
			cwd,
			stdio: ["ignore", "pipe", "ignore"],
		});
		await new Promise((ready) => child.stdout.once("data", ready));
		// `exec` comes right after what it says.
		await new Promise((done) => setTimeout(done, 200));
		return () => new Promise((gone) => child.once("exit", gone) && child.kill("SIGKILL"));
	};
	for (const [system, how] of [
		["Linux", () => ({})],
		["the macOS way", () => ({ path: mac() })],
	] as const)
		describe(system, { skip: system !== "Linux" && !has("lsof") }, () => {
			it("tells of one whose folder is there, and only while it is", async () => {
				mkdirSync(join(at, "deep"));
				const stop = await started(join(at, "deep"), "true");
				try {
					const found = byContent(at, told(at, how())).filter(({ key }) => key === "programs");
					assert.deepEqual(found, [{ key: "programs", names: ["sleep"] }]);
				} finally {
					await stop();
				}
				assert.ok(!keys(how()).includes("programs"));
			});
			it("tells of one with a file of there open", async () => {
				put(join(at, "open.log"));
				const stop = await started("/", `exec 9<'${join(at, "open.log")}'`);
				try {
					assert.ok(keys(how()).includes("programs"));
				} finally {
					await stop();
				}
			});
		});
	it("tells of one that has a file of there mapped, with nothing open nor its folder there", async () => {
		const lib = execFileSync("sh", ["-c", "ldd /bin/sh | sed -n 's/.*=> \\(.*libc[^ ]*\\).*/\\1/p'"], {
			encoding: "utf8",
		}).trim();
		assert.notEqual(lib, "");
		copyFileSync(lib, join(at, "mapped.so"));
		const stop = await started("/", `export LD_PRELOAD='${join(at, "mapped.so")}'`);
		try {
			assert.ok(keys().includes("programs"));
		} finally {
			await stop();
		}
		assert.ok(!keys().includes("programs"));
	});
	it("keeps it where they can't be told", () => {
		mac();
		assert.deepEqual(keys({ path: shim("lsof", "exit 1") }), ["unlooked"]);
	});
	it("tells of those that let nobody look, but for the ones that never work in a folder", () => {
		const output = (name: string) => `real\t${at}\nplace\t/\nunseen\t${name}\nsize\t4\nloose\t@rc 0\n@end\n`;
		const of = (name: string) => {
			const read = readLook(output(name), at);
			assert.ok(typeof read !== "string");
			return byContent(at, read).map(({ key }) => key);
		};
		assert.deepEqual(of("secret"), ["unseen"]);
		for (const name of ["(sd-pam)", "sshd-session", "ssh-agent", "timeout"]) assert.deepEqual(of(name), []);
	});
});

describe("where it doesn't look inside", () => {
	const outside = (folder: string, how = {}) => {
		const seen = told(folder, how);
		assert.deepEqual([seen.inside, seen.repos, seen.loose, seen.sizeKb], [false, [], [], -1]);
		assert.deepEqual(
			byContent(folder, seen).map(({ key }) => key),
			["unlooked"],
		);
		return seen;
	};
	it("a link to somewhere else, or on the way to it", () => {
		put(join(b.at, "home", "photo"));
		const link = join(b.at, "other", ID);
		mkdirSync(join(b.at, "other"));
		symlinkSync(join(b.at, "home"), link);
		assert.equal(outside(link).real, join(b.at, "home"));
		mkdirSync(join(b.at, "home", ID));
		symlinkSync(join(b.at, "home"), join(b.at, "way"));
		assert.equal(outside(join(b.at, "way", ID)).real, join(b.at, "home", ID));
	});
	it("a folder of another name, the root, or no id", () => {
		put(join(b.at, "home", "photo"));
		outside(join(b.at, "home"));
		outside("/");
		outside(at, { id: "" });
	});
	it("one that is gone", () => {
		assert.equal(told(join(b.at, "no", ID)).gone, true);
	});
});

it("keeps nothing of an answer that was cut, wherever", () => {
	repo(join(at, "app"));
	const { stdout } = run(at);
	assert.equal(typeof readLook(stdout, at), "object");
	for (let to = 0; to < stdout.length; to++)
		assert.equal(readLook(stdout.slice(0, to), at), "cut", stdout.slice(0, to));
});
