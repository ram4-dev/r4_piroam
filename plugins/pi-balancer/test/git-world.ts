// github.com as a folder of the test's own: git's `insteadOf` leads there, by settings of the test's own.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

export function gitWorld(top: string) {
	const hub = join(top, "hub");
	const home = join(top, "home");
	mkdirSync(hub, { recursive: true });
	mkdirSync(home, { recursive: true });
	const config = (name: string, to: string) => {
		const path = join(home, `${name}.gitconfig`);
		writeFileSync(
			path,
			`[user]\n\tname = Test\n\temail = test@example.com\n[init]\n\tdefaultBranch = main\n[uploadpack]\n\tallowAnySHA1InWant = true\n` +
				`[url "${to}"]\n\tinsteadOf = https://github.com/\n\tinsteadOf = git@github.com:\n`,
		);
		return path;
	};
	const env = { GIT_CONFIG_GLOBAL: config("git", `${hub}/`), GIT_CONFIG_NOSYSTEM: "1" };
	const git = (cwd: string, ...args: string[]) =>
		execFileSync("git", args, { cwd, env: { ...process.env, ...env }, encoding: "utf8", stdio: "pipe" }).trim();
	const bare = (repo: string) => join(hub, `${repo}.git`);
	/** Puts `files` on `branch` of `repo`, from its main one; answers the commit. */
	const commit = (repo: string, files: Readonly<Record<string, string>>, branch = "main") => {
		const work = join(top, "work", repo);
		git(work, "checkout", "-q", "-B", branch, "main");
		for (const [path, text] of Object.entries(files)) {
			mkdirSync(dirname(join(work, path)), { recursive: true });
			writeFileSync(join(work, path), text);
		}
		git(work, "add", "-A");
		git(work, "commit", "-qm", "change");
		git(work, "push", "-q", "-f", "origin", branch);
		const made = git(work, "rev-parse", "HEAD");
		git(work, "checkout", "-q", "main");
		return made;
	};
	return {
		env,
		git,
		bare,
		commit,
		config,
		settings: () => readFileSync(env.GIT_CONFIG_GLOBAL, "utf8"),
		settingsOf: (gitDir: string) => readFileSync(join(gitDir, "config"), "utf8"),
		/** Makes `repo` with `files` on its main branch; with none, one with no commits. */
		repo: (repo: string, files: Readonly<Record<string, string>>) => {
			git(top, "init", "-q", "--bare", bare(repo));
			const work = join(top, "work", repo);
			git(top, "init", "-q", work);
			git(work, "remote", "add", "origin", bare(repo));
			if (Object.keys(files).length === 0) return;
			git(work, "commit", "-q", "--allow-empty", "-m", "first");
			commit(repo, files);
		},
	};
}
