// What a repo keeps in `.git`, told by what is known to be harmless: one that is used as usual isn't kept by it, and
// anything else there keeps the folder, whatever it is and in whichever of its worktrees.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { askedOf, unsaved } from "../github.ts";
import { byContent } from "../rules.ts";
import { asking, fakeGithub } from "./fake-github.ts";
import { box, git, ID, put, repo, told, URL_AT } from "./repos.ts";

let b: Awaited<ReturnType<typeof box>>;
let at: string;
beforeEach(async () => {
	b = await box();
	at = join(b.at, ID);
	mkdirSync(at);
});
afterEach(() => b.close());

const found = () => byContent(at, told(at));
const keys = () => found().map(({ key }) => key);
const strange = () => found().find(({ key }) => key === "strange")?.names;

/** Where it is cloned from: a repo with a branch, a pull request of somebody else's, and a tag. */
function origin(): string {
	const from = join(b.at, "origin.git");
	const made = join(b.at, "made");
	repo(made);
	git(made, "tag", "v1");
	git(made, "checkout", "-q", "-b", "theirs");
	git(made, "commit", "-q", "--allow-empty", "-m", "theirs");
	git(made, "update-ref", "refs/pull/7/head", "theirs");
	git(made, "checkout", "-q", "main");
	execFileSync("git", ["clone", "-q", "--mirror", made, from]);
	return from;
}
describe("used as usual", () => {
	/** What an agent does in a day, and leaves nothing half done. */
	const day = (app: string, from: string, own: string) => {
		const tries = (...args: string[]) => {
			try {
				git(app, ...args);
			} catch {
				// One that stops at a conflict is gone on with, or taken back, below.
			}
		};
		const change = (text: string) => {
			put(join(app, "a.txt"), text);
			git(app, "commit", "-qam", text.trim());
		};
		const solve = (text: string, ...go: string[]) => {
			put(join(app, "a.txt"), text);
			git(app, "add", ".");
			git(app, "-c", "core.editor=true", ...go);
		};
		git(app, "fetch", "-q", "--prune", "origin");
		git(app, "checkout", "-q", "-b", `${own}-a`);
		change("one\n");
		git(app, "commit", "-q", "--amend", "-m", "one, better");
		git(app, "checkout", "-q", "-b", `${own}-b`, "HEAD~1");
		change("two\n");
		tries("rebase", `${own}-a`);
		assert.ok(existsSync(git(app, "rev-parse", "--path-format=absolute", "--git-path", "rebase-merge")));
		solve("both\n", "rebase", "--continue");
		// Git itself leaves this one.
		assert.ok(existsSync(git(app, "rev-parse", "--path-format=absolute", "--git-path", "REBASE_HEAD")));
		git(app, "checkout", "-q", "-b", `${own}-c`, `${own}-a`);
		change("three\n");
		tries("merge", `${own}-b`);
		solve("all\n", "commit", "-q", "--no-edit");
		git(app, "checkout", "-q", "-b", `${own}-d`, `${own}-a`);
		change("four\n");
		tries("cherry-pick", `${own}-b`);
		git(app, "cherry-pick", "--abort");
		put(join(app, "a.txt"), "kept aside\n");
		git(app, "stash", "-q");
		git(app, "stash", "pop", "-q");
		git(app, "stash", "-q");
		git(app, "stash", "drop", "-q");
		git(app, "bisect", "start", "HEAD", "HEAD~1");
		git(app, "bisect", "reset");
		git(app, "reset", "-q", "--hard", "HEAD~1");
		git(app, "tag", `${own}-v`, "-m", "mine");
		// As `gh pr checkout` does: of the same repo, and of somebody else's.
		git(app, "fetch", "-q", "origin", "+refs/heads/theirs:refs/remotes/origin/theirs", "--no-tags");
		git(app, "checkout", "-q", "-b", `${own}-theirs`, "--track", "origin/theirs");
		git(app, "fetch", "-q", "origin", `refs/pull/7/head:${own}-pr`, "--no-tags");
		git(app, "checkout", "-q", `${own}-pr`);
		git(app, "config", `branch.${own}-pr.merge`, "refs/pull/7/head");
		git(app, "pull", "-q", "--ff-only", from, "theirs");
		git(app, "push", "-q", from, `${own}-a`);
		git(app, "gc", "-q");
		change("after\n");
	};
	it("a clone just made, a shallow one, and one made with no template", () => {
		const from = origin();
		for (const [name, ...how] of [["plain"], ["shallow", "--depth=1"], ["bare", "--template="]])
			execFileSync("git", ["clone", "-q", ...how, `file://${from}`, join(at, name!)]);
		assert.deepEqual(found(), []);
	});
	it("a clone, and a worktree of it, after a day's work", () => {
		const from = origin();
		const app = join(at, "app");
		execFileSync("git", ["clone", "-q", from, app]);
		day(app, from, "x");
		assert.deepEqual(found(), []);
		git(app, "worktree", "add", "-q", join(at, "linked"), "-b", "linked");
		day(join(at, "linked"), from, "y");
		assert.deepEqual(found(), []);
	});
	it("a worktree of a clone elsewhere, that is the folder itself", () => {
		const from = origin();
		const base = join(b.at, "base.git");
		execFileSync("git", ["clone", "-q", "--bare", from, base]);
		git(base, "config", "remote.origin.fetch", "+refs/heads/*:refs/remotes/origin/*");
		git(base, "worktree", "add", "-q", at, "-b", "mine");
		day(at, from, "x");
		assert.deepEqual(found(), []);
	});
});

/** A clone with a worktree in it, in the folder; and a worktree that is the folder, of a clone elsewhere. */
const PLACES: Record<string, () => { app: string; own: string; main?: string }> = {
	"a clone": () => {
		const app = join(at, "app");
		repo(app);
		return { app, own: join(app, ".git"), main: app };
	},
	"a worktree in the folder, of a clone there": () => {
		const [main, app] = [join(at, "app"), join(at, "linked")];
		repo(main);
		git(main, "worktree", "add", "-q", app, "-b", "linked");
		return { app, own: join(main, ".git", "worktrees", "linked"), main };
	},
	"a worktree whose folder is gone, of a clone there": () => {
		const [main, app] = [join(at, "app"), join(b.at, "linked")];
		repo(main);
		git(main, "worktree", "add", "-q", app, "-b", "linked");
		return { app, own: join(main, ".git", "worktrees", "linked"), main };
	},
	"a worktree that is the folder, of a clone elsewhere": () => {
		const main = join(b.at, "base");
		repo(main);
		git(main, "worktree", "add", "-q", at, "-b", "linked");
		return { app: at, own: join(main, ".git", "worktrees", ID) };
	},
};
/** A commit that nothing else has. */
const only = (app: string) => git(app, "commit-tree", "HEAD^{tree}", "-p", "HEAD", "-m", "nobody else's");

for (const [where, make] of Object.entries(PLACES))
	describe(where, () => {
		const isGone = where.includes("is gone");
		/** Its folder goes last: git needs it until then. */
		const leave = (app: string) => isGone && renameSync(app, `${app}-moved`);
		for (const ref of ["refs/worktree/mine", "refs/bisect/bad", "refs/rewritten/x"])
			it(`is kept by a commit that only ${ref} has`, () => {
				const { app } = make();
				git(app, "update-ref", ref, only(app));
				leave(app);
				assert.ok(keys().includes("strange"), JSON.stringify(found()));
			});
		for (const file of [
			...["MERGE_HEAD", "CHERRY_PICK_HEAD", "REVERT_HEAD", "AUTO_MERGE", "BISECT_LOG", "MERGE_MSG"],
			...["SQUASH_MSG", "index.lock", "HEAD.lock", "notes.txt", "HEAD index", ".hidden", "sequencer/todo", "x/y/z"],
			...["refs/heads/x.lock", "info/sparse-checkout", "config.worktree"],
		])
			it(`is kept by ${file}`, () => {
				const { app, own } = make();
				leave(app);
				put(join(own, ...file.split("/")));
				assert.deepEqual(keys(), ["strange"]);
				assert.equal(strange()!.length, 1);
			});
		it("is kept by a link in the place of what is known", () => {
			const { app, own } = make();
			leave(app);
			renameSync(join(own, "logs"), join(b.at, "logs"));
			symlinkSync(join(b.at, "logs"), join(own, "logs"));
			assert.deepEqual(keys(), ["strange"]);
		});
		it("is kept by a HEAD on a ref that is no branch, with its commit", () => {
			const { app } = make();
			const sha = only(app);
			git(app, "update-ref", "refs/worktree/on", sha);
			git(app, "symbolic-ref", "HEAD", "refs/worktree/on");
			git(app, "reset", "-q", "--hard");
			leave(app);
			assert.ok(keys().includes("strange"));
			assert.ok(isGone || told(at).repos.some(({ tips }) => tips.some((tip) => tip.sha === sha)));
		});
	});

describe("what the whole repo shares", () => {
	it("is kept by any other ref, packed too: notes, replaced commits, one of somebody's own", () => {
		for (const ref of [
			"refs/notes/commits",
			`refs/replace/${"a".repeat(40)}`,
			"refs/prefetch/remotes/origin/main",
			"refs/mine",
			"refs/stash2",
		]) {
			const app = join(at, "app");
			if (!existsSync(app)) repo(app);
			git(app, "update-ref", ref, only(app));
			assert.deepEqual(strange(), [ref]);
			git(app, "pack-refs", "--all");
			assert.deepEqual(strange(), [ref], "packed");
			git(app, "update-ref", "-d", ref);
			assert.deepEqual(found(), []);
		}
	});
	it("is kept by a tag of what is no commit, and not by one of a commit", () => {
		const app = join(at, "app");
		repo(app);
		git(app, "tag", "plain");
		git(app, "tag", "said", "-m", "said");
		assert.deepEqual(found(), []);
		git(app, "tag", "file", git(app, "rev-parse", "HEAD:a.txt"));
		git(app, "tag", "file-said", "-m", "said", git(app, "rev-parse", "HEAD:a.txt"));
		assert.deepEqual(strange(), ["refs/tags/file", "refs/tags/file-said"]);
	});
	it("is kept by a branch that git can't read", () => {
		const app = join(at, "app");
		repo(app);
		put(join(app, ".git", "refs", "heads", "broken"), "nothing\n");
		assert.ok(keys().includes("strange"), JSON.stringify(found()));
	});
	it("is kept by what it doesn't know of in its folders of objects", () => {
		const app = join(at, "app");
		repo(app);
		put(join(app, ".git", "objects", "info", "http-alternates"));
		put(join(app, ".git", "objects", "tmp_mine", "x"));
		put(join(app, ".git", "branches", "old"));
		put(join(app, ".git", "lfs", "tmp", "x"));
		assert.deepEqual(strange()?.toSorted(), [
			"app/.git/branches/old",
			"app/.git/lfs",
			"app/.git/objects/info/http-alternates",
			"app/.git/objects/tmp_mine",
		]);
	});
	it("is kept when its refs are of a format that isn't known", (t) => {
		const app = join(at, "app");
		try {
			execFileSync("git", ["init", "-q", "--ref-format=reftable", app], { stdio: "ignore" });
		} catch {
			return t.skip("this git has no other");
		}
		assert.ok(strange()?.includes("app/.git/reftable"));
	});
});

describe("a clone with a .git of its own that reads the objects of another, as Balancer is to leave them", () => {
	const made = () => {
		const base = join(b.at, "base.git");
		execFileSync("git", ["clone", "-q", "--bare", origin(), base]);
		execFileSync("git", ["clone", "-q", "--shared", "--template=", base, at]);
		git(at, "remote", "set-url", "origin", URL_AT);
		git(at, "checkout", "-q", "-b", "mine");
		assert.equal(
			readFileSync(join(at, ".git", "objects", "info", "alternates"), "utf8").trim(),
			join(base, "objects"),
		);
		return git(at, "rev-parse", "HEAD");
	};
	it("is as any other clone: with all of it elsewhere there is nothing against it but what GitHub is asked", () => {
		const sha = made();
		const [one, ...more] = told(at).repos;
		assert.deepEqual([more.length, one!.kind, one!.at], [0, "clone", at]);
		assert.deepEqual(one!.tips.map(({ branch }) => branch).toSorted(), ["main", "mine"]);
		assert.ok(one!.tips.every((tip) => tip.sha === sha));
		assert.deepEqual(found(), []);
	});
	it("tells of a commit, a branch and a stash that only it has", () => {
		const sha = made();
		git(at, "commit", "-q", "--allow-empty", "-m", "not pushed");
		git(at, "branch", "another", sha);
		git(at, "checkout", "-q", "another");
		git(at, "commit", "-q", "--allow-empty", "-m", "not pushed either");
		const tips = Object.fromEntries(told(at).repos[0]!.tips.map((tip) => [tip.branch, tip.sha]));
		assert.deepEqual(tips, {
			main: sha,
			mine: git(at, "rev-parse", "mine"),
			another: git(at, "rev-parse", "another"),
		});
		assert.notEqual(tips.mine, sha);
		assert.deepEqual(found(), []);
		put(join(at, "a.txt"), "aside\n");
		git(at, "stash", "-q");
		assert.deepEqual(keys(), ["stash"]);
	});
	it("isn't kept by the program that Balancer leaves in it, and is by one that was cut and by what wasn't pushed", async () => {
		const sha = made();
		const theirs = git(at, "rev-parse", "origin/theirs");
		put(join(at, ".git", "pi-mend"), "#!/bin/sh\n");
		/** With `mine` and `main` on GitHub at that commit, and the branch that was brought from there. */
		const unpushed = async () => {
			const hub = asking(fakeGithub({ on: { main: [sha], mine: [sha], theirs: [theirs, sha] } }));
			return (await unsaved(askedOf(told(at).repos[0]!), hub)).names;
		};
		assert.deepEqual(found(), []);
		assert.deepEqual(await unpushed(), []);
		git(at, "commit", "-q", "--allow-empty", "-m", "not pushed");
		assert.deepEqual(await unpushed(), ["mine"]);
		git(at, "reset", "-q", "--hard", sha);
		assert.deepEqual(await unpushed(), []);
		// Where it brings the history to, before any of it goes in.
		mkdirSync(join(at, ".git", "pi-mend.d", "new"), { recursive: true });
		assert.deepEqual(strange(), [".git/pi-mend.d"]);
	});
});
