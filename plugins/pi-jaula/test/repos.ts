// Repositories to try the git of its own on (`own_git` in `enter.sh`), and that function alone, as the script has it.
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { ENTER } from "../cage/scripts.ts";
import { furnish, HOME, madeUp, SCRATCH } from "./world.ts";

/** This process's home folder is the made-up one from here on. */
export function settle(): void {
	process.env.HOME = HOME;
	mkdirSync(HOME, { recursive: true });
	furnish();
	const config = join(HOME, ".gitconfig");
	writeFileSync(config, `${readFileSync(config, "utf8")}[protocol "file"]\n\tallow = always\n`);
}

export const git = (at: string, ...args: string[]): string =>
	execFileSync("git", ["-C", madeUp(at), ...args], {
		...{ encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
		// To look at a worktree changes nothing in the repository behind.
		env: { ...process.env, GIT_OPTIONAL_LOCKS: "0" },
	}) as string;
export const commit = (at: string, name: string) => {
	writeFileSync(join(madeUp(at), name), `${name}\n`);
	git(at, "add", name);
	git(at, "commit", "-qm", name);
};
/** A repository with one commit pushed and one that isn't, some branches, packed, and a worktree of it. */
export function made(name: string, ...init: string[]) {
	const [origin, repo, at] = [join(HOME, `${name}.git`), join(HOME, name), join(SCRATCH, `s-${name}`)];
	git(HOME, "init", "-q", "--bare", ...init, origin);
	git(HOME, "init", "-q", ...init, repo);
	commit(repo, "base");
	for (const branch of ["vieja", "otra"]) git(repo, "branch", branch);
	git(repo, "remote", "add", "origin", origin);
	git(repo, "push", "-q", "origin", "main");
	git(repo, "fetch", "-q");
	git(repo, "pack-refs", "--all");
	commit(repo, "sin-subir");
	git(repo, "worktree", "add", "-q", "-b", `rama-${name}`, at);
	return { origin, repo, at };
}
/** Work of every kind that isn't pushed: a commit, two stashes, what is staged, changed and new. */
export function messUp(at: string) {
	commit(at, "suyo");
	for (const each of ["uno", "dos"]) {
		writeFileSync(join(at, "suyo"), each);
		git(at, "stash", "push", "-q", "-m", `guardado ${each}`);
	}
	writeFileSync(join(at, "preparado"), "preparado\n");
	git(at, "add", "preparado");
	writeFileSync(join(at, "base"), "cambiado\n");
	writeFileSync(join(at, "nuevo"), "nuevo\n");
}
/** All that somebody would miss in the folder `at`, as git tells it there. */
export const workIn = (at: string): Record<string, string> => ({
	branch: git(at, "rev-parse", "--abbrev-ref", "HEAD"),
	log: git(at, "log", "--format=%H %s"),
	status: git(at, "status", "--porcelain"),
	staged: git(at, "ls-files", "--stage"),
	changes: git(at, "diff-index", "-p", "HEAD"),
	stashes: git(at, "stash", "list", "--format=%H %gs"),
	refs: git(at, "for-each-ref"),
});
export const bytesOf = (repo: string): Record<string, string> => {
	const at = madeUp(repo);
	return Object.fromEntries(
		readdirSync(at, { recursive: true, withFileTypes: true }).map((entry) => {
			const path = join(entry.parentPath, entry.name);
			return [path, entry.isFile() ? readFileSync(path, "base64") : ""];
		}),
	);
};

// --- Without a cage: the function alone, as the script has it.

const OWN = `set -u; umask 077
no() { printf 'JAULA-NO %s %s\\n' "$1" "$2"; exit 3; }
home=$(realpath -- "$HOME")
${ENTER.slice(ENTER.indexOf("# Sets `behind`"), ENTER.indexOf('if [ "$what" = shut ]'))}
own_git "$1"`;
const tools = () => join(dirname(madeUp(HOME)), "tools");
const PROGRAMS = [
	"git",
	"cp",
	"mv",
	"mkdir",
	"awk",
	"rm",
	"cat",
	"tac",
	"sync",
	"cksum",
	"ls",
	"realpath",
	"sed",
	"grep",
];
/** Its programs, that count and do what `how` says at the `nth`: `cut` ends everything there, as a machine that goes off. */
function toolsOf(): string {
	mkdirSync(tools(), { recursive: true });
	for (const name of PROGRAMS) {
		const real = execFileSync("sh", ["-c", `command -v ${name}`], { encoding: "utf8" }).trim();
		writeFileSync(
			join(tools(), name),
			`#!/bin/bash
[ "${name}:\${OLD_MV:-}" != mv:1 ] || case " $* " in *" --exchange "*) exit 1 ;; esac
n=$(wc -c <"$COUNT"); printf x >>"$COUNT"
if [ "$n" = "$NTH" ]; then
	case $HOW in
		before) kill -9 0 ;;
		meanwhile) PATH="$PATH_OUTSIDE" git -C "$AT" commit -q --allow-empty -m afuera ;;
		full) echo "${name}: write error: No space left on device" >&2; exit 28 ;;
	esac
fi
${real} "$@"; code=$?
[ "$n:$HOW" != "$NTH:after" ] || kill -9 0
exit $code
`,
		);
		chmodSync(join(tools(), name), 0o755);
	}
	return tools();
}
export function own(at: string, how = "", nth = -1, oldMv = false) {
	const count = join(dirname(madeUp(HOME)), "count");
	writeFileSync(count, "");
	const ran = spawnSync("setsid", ["--wait", "/bin/sh", "-c", OWN, "jaula", madeUp(at)], {
		encoding: "utf8",
		timeout: 30_000,
		env: {
			...{ AT: at, PATH_OUTSIDE: process.env.PATH },
			...{ HOME, COUNT: count, HOW: how, NTH: String(nth), OLD_MV: oldMv ? "1" : "", LC_ALL: "C" },
			PATH: how === "" && !oldMv ? process.env.PATH : `${toolsOf()}:${process.env.PATH}`,
		},
	});
	return { said: ran.stdout, steps: readFileSync(count, "utf8").length };
}
