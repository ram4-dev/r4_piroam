// Folders and repos made up for the tests, each under one of its own that `mkdtemp` made and that alone is taken out.
import { execFileSync, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { lookAt, readLook, type Told } from "../script.ts";

/** Of each run alone: programs are looked for by it. */
export const ID: string = randomUUID();
export const URL_AT = "https://github.com/acme/app.git";

/** The real path of a new folder, and how to take that one out. */
export async function box(name = "cleanup-") {
	const at = await realpath(await mkdtemp(join(tmpdir(), name)));
	return { at, close: () => rm(at, { recursive: true, force: true }) };
}
export const put = (path: string, text = "x\n") => {
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, text);
};
export const git = (at: string, ...args: string[]) =>
	execFileSync("git", ["-C", at, "-c", "user.name=T", "-c", "user.email=t@example.com", ...args], {
		encoding: "utf8",
		stdio: ["ignore", "pipe", "ignore"],
		env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" },
	}).trim();
/** A repo with a commit in `main`, and GitHub as its remote. */
export function repo(at: string, remote: string | null = URL_AT): string {
	mkdirSync(at, { recursive: true });
	git(at, "init", "-q", "-b", "main");
	put(join(at, "a.txt"));
	put(join(at, ".gitignore"), "node_modules/\n.env\ndist/\n");
	git(at, "add", ".");
	// Of its own: two made in the same second would be the same commit.
	git(at, "commit", "-qm", at);
	if (remote !== null) git(at, "remote", "add", "origin", remote);
	return git(at, "rev-parse", "HEAD");
}
/** `path`: a folder whose commands go first; `only`: the only one there is. */
export type Run = {
	sh?: string[];
	seconds?: number;
	places?: string[];
	id?: string;
	path?: string;
	only?: string;
	cwd?: string;
	env?: Record<string, string>;
};
/** Runs the machine's script here, as a machine would. */
export function run(
	folder: string,
	{ sh = ["sh"], seconds = 60, places = ["/"], id = ID, path = "", only, cwd = "/", env = {} }: Run = {},
) {
	const [, ...args] = lookAt(folder, id, places, seconds);
	return spawnSync(sh[0]!, [...sh.slice(1), ...args], {
		cwd,
		encoding: "utf8",
		env: { ...process.env, ...env, PATH: only ?? `${path === "" ? "" : `${path}:`}${process.env.PATH}` },
	});
}
export function told(folder: string, how: Run = {}): Told {
	const { stdout } = run(folder, how);
	const read = readLook(stdout, folder);
	if (typeof read === "string") throw new Error(`${read}: ${stdout}`);
	// Those of the machine the tests run on.
	return { ...read, unseen: [] };
}
