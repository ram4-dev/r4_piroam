// Git runs programs that a repo's configuration, its attributes or the environment name. Each case sets one up with a
// program that leaves a mark, sees that git as usual runs it, and then that a look at the folder doesn't. Some keep the
// repo by where they are written, too (`strange`): that is for `known.test.ts`.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, utimesSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { byContent } from "../rules.ts";
import { box, git, ID, put, repo, run, told } from "./repos.ts";

let b: Awaited<ReturnType<typeof box>>;
let at: string;
let app: string;
let mark: string;
/** The program: it leaves the mark, and hands on what it is given. */
let evil: string;
let home: string;
beforeEach(async () => {
	b = await box();
	at = join(b.at, ID);
	app = join(at, "app");
	mark = join(b.at, "mark");
	evil = join(b.at, "evil");
	home = join(b.at, "home");
	mkdirSync(home);
	put(evil, `#!/bin/sh\necho ran >> '${mark}'\ncat\n`);
	chmodSync(evil, 0o755);
	repo(app);
});
afterEach(() => b.close());

/** Its date is another, and what it has is the same: git has to read it to know. */
const touch = (path = join(app, "a.txt")) => utimesSync(path, new Date(), new Date(Date.now() - ++touches * 10_000));
/** Seconds apart: git may tell no less. */
let touches = 100;
type Env = Record<string, string>;
/** Git as a person runs it, over the home and the environment of the case. */
const usual = (args: string[], env: Env = {}, cwd = app) =>
	spawnSync("git", args, {
		cwd,
		env: { ...process.env, HOME: home, XDG_CONFIG_HOME: home, ...env },
		input: "",
		timeout: 20_000,
	});
const ran = () => existsSync(mark);
const clear = () => execFileSync("sh", ["-c", ': > "$1"', "sh", mark]);
const marks = () => (ran() ? readFileSync(mark, "utf8") : "");

/** That `args` would run it as usual, and that a look doesn't; answers what the look has to say. */
function kept(args: string[], env: Env = {}, again: () => void = () => {}): string[] {
	again();
	usual(args, env);
	assert.ok(marks() !== "", "git as usual doesn't run it: the case proves nothing");
	clear();
	again();
	const found = byContent(at, told(at, { env: { HOME: home, XDG_CONFIG_HOME: home, ...env } })).map(({ key }) => key);
	assert.equal(marks(), "", "the look ran it");
	return found;
}
/** Says to `filter` a.txt, so that it stays as it is. */
const filtered = (attributes = "*.txt filter=evil\n") => {
	put(join(app, ".gitattributes"), attributes);
	git(app, "add", ".gitattributes");
	git(app, "commit", "-qm", "attributes");
	touch();
};

describe("what a repo's own configuration says", () => {
	it("core.fsmonitor", () => {
		git(app, "config", "core.fsmonitor", evil);
		assert.deepEqual(kept(["ls-files", "-v"]), []);
	});
	for (const how of ["clean", "process"])
		it(`filter.*.${how}: the repo is kept, and isn't asked what changed`, () => {
			filtered();
			git(app, "config", `filter.evil.${how}`, evil);
			assert.deepEqual(kept(["status"], {}, touch), ["filters"]);
		});
	it("a filter in a file it includes, or in a worktree's own configuration", () => {
		filtered();
		put(join(b.at, "more"), `[filter "evil"]\n\tclean = ${evil}\n`);
		git(app, "config", "include.path", join(b.at, "more"));
		assert.deepEqual(kept(["status"], {}, touch), ["filters"]);
		git(app, "config", "--unset", "include.path");
		git(app, "config", "extensions.worktreeConfig", "true");
		git(app, "config", "--worktree", "filter.evil.clean", evil);
		assert.deepEqual(kept(["status"], {}, touch), ["filters", "strange"]);
	});
	it("core.hooksPath, and its own hooks", () => {
		const hooks = join(b.at, "hooks");
		put(join(hooks, "post-index-change"), readFileSync(evil, "utf8"));
		chmodSync(join(hooks, "post-index-change"), 0o755);
		git(app, "config", "core.hooksPath", hooks);
		touch();
		assert.deepEqual(kept(["status"], {}, touch), []);
		git(app, "config", "--unset", "core.hooksPath");
		put(join(app, ".git", "hooks", "post-index-change"), readFileSync(evil, "utf8"));
		chmodSync(join(app, ".git", "hooks", "post-index-change"), 0o755);
		touch();
		assert.deepEqual(kept(["status"], {}, touch), ["hooks"]);
	});
	it("diff.external and a driver's textconv", () => {
		put(join(app, "a.txt"), "changed\n");
		git(app, "config", "diff.external", evil);
		assert.deepEqual(kept(["diff"]), ["changes"]);
		git(app, "config", "--unset", "diff.external");
		put(join(app, ".git", "info", "attributes"), "*.txt diff=evil\n");
		git(app, "config", "diff.evil.textconv", evil);
		assert.deepEqual(kept(["diff"]), ["changes", "strange"]);
	});
	it("gpg.program, by log.showSignature", () => {
		const [head = "", ...rest] = git(app, "cat-file", "commit", "HEAD").split("\n\n");
		const signed = `${head}\ngpgsig -----BEGIN PGP SIGNATURE-----\n \n x\n -----END PGP SIGNATURE-----\n\n${rest.join("\n\n")}\n`;
		const sha = execFileSync("git", ["-C", app, "hash-object", "-t", "commit", "-w", "--stdin"], { input: signed });
		git(app, "update-ref", "HEAD", sha.toString().trim());
		git(app, "config", "gpg.program", evil);
		git(app, "config", "log.showSignature", "true");
		assert.deepEqual(kept(["log", "-1"]), []);
	});
	it("a remote's own program, to bring what a partial clone lacks", () => {
		const lost = git(app, "rev-parse", "HEAD^{tree}");
		// It hands on nothing: git and it would wait for each other.
		put(evil, `#!/bin/sh\necho ran >> '${mark}'\n`);
		put(join(app, "new"));
		git(app, "add", "new");
		put(join(b.at, "far", "HEAD"));
		git(app, "remote", "set-url", "origin", `file://${join(b.at, "far")}`);
		for (const [key, value] of [
			["core.repositoryformatversion", "1"],
			["extensions.partialClone", "origin"],
			["remote.origin.promisor", "true"],
			["remote.origin.uploadpack", evil],
			["protocol.file.allow", "always"],
		])
			git(app, "config", key!, value!);
		// One object of the test's own repo, by its full path.
		const object = join(app, ".git", "objects", lost.slice(0, 2), lost.slice(2));
		assert.ok(object.startsWith(`${b.at}/`) && existsSync(object));
		execFileSync("rm", ["-f", object]);
		assert.deepEqual(kept(["status"]), ["unreadable"]);
	});
});

describe("what the machine, its person or the environment say", () => {
	it("a filter of the person's: what changed is told without it", () => {
		filtered();
		put(join(home, ".gitconfig"), `[filter "evil"]\n\tclean = ${evil}\n\trequired = true\n`);
		assert.deepEqual(kept(["status"], {}, touch), []);
	});
	it("the same with a git from before GIT_CONFIG_GLOBAL", () => {
		filtered();
		put(join(home, ".gitconfig"), `[filter "evil"]\n\tclean = ${evil}\n`);
		const real = execFileSync("sh", ["-c", "command -v git"], { encoding: "utf8" }).trim();
		put(join(b.at, "bin", "git"), `#!/bin/sh\nunset GIT_CONFIG_GLOBAL GIT_CONFIG_SYSTEM\nexec ${real} "$@"\n`);
		chmodSync(join(b.at, "bin", "git"), 0o755);
		assert.deepEqual(byContent(at, told(at, { path: join(b.at, "bin"), env: { HOME: home } })), []);
		assert.equal(marks(), "");
	});
	it("the same with a file that did change", () => {
		filtered();
		put(join(home, ".gitconfig"), `[filter "evil"]\n\tclean = ${evil}\n`);
		const change = () => {
			put(join(app, "a.txt"), "y\n");
			touch();
		};
		assert.deepEqual(kept(["status"], {}, change), ["changes"]);
	});
	it("core.fsmonitor by GIT_CONFIG_COUNT and by GIT_CONFIG_PARAMETERS", () => {
		assert.deepEqual(
			kept(["status"], { GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: "core.fsmonitor", GIT_CONFIG_VALUE_0: evil }),
			[],
		);
		filtered();
		assert.deepEqual(kept(["status"], { GIT_CONFIG_PARAMETERS: `'filter.evil.clean'='${evil}'` }, touch), []);
	});
	it("GIT_EXTERNAL_DIFF", () => {
		put(join(app, "a.txt"), "changed\n");
		assert.deepEqual(kept(["diff"], { GIT_EXTERNAL_DIFF: evil }), ["changes"]);
	});
	it("GIT_TRACE and trace2.eventTarget, which write a file", () => {
		assert.deepEqual(kept(["status"], { GIT_TRACE: mark }), []);
		put(join(home, ".gitconfig"), `[trace2]\n\teventTarget = ${mark}\n`);
		assert.deepEqual(kept(["status"]), []);
	});
	it("GIT_DIR, which would have it look at another repo", () => {
		put(join(app, "new"));
		repo(join(b.at, "clean"));
		const env = { GIT_DIR: join(b.at, "clean", ".git"), GIT_WORK_TREE: join(b.at, "clean") };
		assert.deepEqual(
			byContent(at, told(at, { env })).map(({ key }) => key),
			["changes"],
		);
	});
	it("a git found from where it stands", () => {
		put(join(app, "git"), readFileSync(evil, "utf8"));
		chmodSync(join(app, "git"), 0o755);
		const found = byContent(at, told(at, { cwd: app, path: "." }));
		assert.equal(marks(), "");
		assert.deepEqual(
			// The script itself stands there.
			found
				.map(({ key }) => key)
				.filter((key) => key !== "programs"),
			["unreadable"],
		);
	});
});

it("a submodule's configuration: the repo is kept, and isn't asked what changed", () => {
	const inner = join(app, "inner");
	repo(inner);
	git(app, "add", "inner");
	git(app, "commit", "-qm", "with another inside");
	git(inner, "config", "core.fsmonitor", evil);
	assert.deepEqual(kept(["status"]), ["modules"]);
	git(inner, "config", "--unset", "core.fsmonitor");
	put(join(inner, ".git", "info", "attributes"), "*.txt filter=evil\n");
	git(inner, "config", "filter.evil.clean", evil);
	touch(join(inner, "a.txt"));
	assert.deepEqual(kept(["status"], {}, () => touch(join(inner, "a.txt"))).toSorted(), [
		"filters",
		"modules",
		"strange",
	]);
});

describe("what git writes by itself", () => {
	const dates = () =>
		readdirSync(join(app, ".git"), { recursive: true, encoding: "utf8" })
			.sort()
			.map(
				(name) => `${name} ${lstatSync(join(app, ".git", name)).mtimeMs} ${lstatSync(join(app, ".git", name)).ino}`,
			);
	it("the index, once a file's date is another", () => {
		touch();
		const before = dates();
		told(at);
		assert.deepEqual(dates(), before);
		usual(["status"]);
		assert.notDeepEqual(dates(), before, "git as usual doesn't write it: the case proves nothing");
	});
	it("when a split index was read: the repo is kept, and its index isn't read", () => {
		git(app, "update-index", "--split-index");
		const [shared] = readdirSync(join(app, ".git")).filter((name) => name.startsWith("sharedindex."));
		utimesSync(join(app, ".git", shared!), new Date(1_000_000), new Date(1_000_000));
		const before = dates();
		assert.deepEqual(
			byContent(at, told(at)).map(({ key }) => key),
			["unreadable"],
		);
		assert.deepEqual(dates(), before);
		usual(["ls-files"]);
		assert.notDeepEqual(dates(), before, "git as usual doesn't write it: the case proves nothing");
	});
});

it("says what a repo keeps in .git that is nowhere else", () => {
	put(join(app, ".git", "hooks", "pre-commit.sample"));
	const keys = () => byContent(at, told(at)).map(({ key }) => key);
	assert.deepEqual(keys(), []);
	put(join(app, ".git", "hooks", "pre-commit"));
	assert.deepEqual(keys(), ["hooks"]);
	put(join(app, ".git", "lfs", "objects", "ab", "x"));
	assert.deepEqual(keys(), ["hooks", "lfs"]);
});

it("has every git of the script go through one place", () => {
	const { stdout } = run(at);
	assert.match(stdout, /@end\n$/);
	const script = readFileSync(new URL("../script.ts", import.meta.url), "utf8");
	const code = script.slice(script.indexOf("const REPOS"), script.indexOf("/** The command for"));
	const calls = code
		.split("\n")
		.filter((line) => /(^|[\s(;|&{"])(git|"?\$GIT"?)(\s|$)/.test(line.replace(/^\s*(\/\/|#|\*).*/, "")));
	assert.deepEqual(
		calls.map((line) => line.trim()).filter((line) => !line.startsWith("GIT=$(command -v git)")),
		['"$GIT" --no-pager -c core.fsmonitor= -c core.hooksPath=/dev/null -c core.untrackedCache=false \\\\'],
	);
});
