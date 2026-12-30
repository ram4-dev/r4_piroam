// GitHub, only read: whether a commit is there, and what became of a branch's pull requests. By the `gh` of the machine
// Pi runs on, with its own account.

import { execFile } from "node:child_process";
import { homedir } from "node:os";
import { delimiter } from "node:path";
import type { Repo } from "./script.ts";

/** Why it isn't known: a reason to keep the folder, never gh's own words. */
export class Unasked extends Error {
	readonly key: "github" | "ghMissing" | "ghAccount" | "ghRepo";
	readonly names: readonly string[];
	constructor(key: Unasked["key"], message: string, names: readonly string[] = []) {
		super(message);
		this.key = key;
		this.names = names;
	}
}

/** Asks for `path` of GitHub's API; `undefined`: GitHub says there is no such thing. Rejects when it doesn't answer. */
export type Ask = (path: string) => Promise<unknown>;

const ASK_MS = 15_000;

/** What `gh --include` printed, read; `undefined`: there is no such thing. Anything but a plain yes is no answer. */
export function readAnswer(stdout: string, failed: boolean): unknown {
	const status = Number(/^HTTP\/[\d.]+ (\d{3})/.exec(stdout)?.[1]);
	if (status === 404 || status === 422) return undefined;
	const body = /\r?\n\r?\n([\s\S]*)$/.exec(stdout)?.[1];
	if (failed || status !== 200 || body === undefined)
		throw new Unasked("github", status > 0 ? `GitHub answered ${status}` : "GitHub didn't answer");
	try {
		return JSON.parse(body);
	} catch {
		throw new Unasked("github", "GitHub's answer can't be read");
	}
}

export const askGithub: Ask = (path) => {
	const paths = [process.env.PATH, ...(process.platform === "darwin" ? ["/opt/homebrew/bin", "/usr/local/bin"] : [])];
	const { XDG_CONFIG_HOME, GH_CONFIG_DIR } = process.env;
	const env = {
		...{ PATH: paths.filter(Boolean).join(delimiter), HOME: homedir(), XDG_CONFIG_HOME, GH_CONFIG_DIR },
		...{
			GH_PROMPT_DISABLED: "1",
			GH_TELEMETRY: "false",
			DO_NOT_TRACK: "1",
			GH_NO_UPDATE_NOTIFIER: "1",
			NO_COLOR: "1",
		},
	};
	const args = ["api", "--hostname", "github.com", "--method", "GET", "--include", "--", path];
	return new Promise((resolve, reject) => {
		execFile("gh", args, { cwd: homedir(), env, timeout: ASK_MS, maxBuffer: 8 * 1024 * 1024 }, (error, stdout) => {
			// Never gh's own words: they may carry the address asked for.
			if (error?.code === "ENOENT") return reject(new Unasked("ghMissing", "gh is not installed"));
			if (error?.code === 4) return reject(new Unasked("ghAccount", "gh has no account"));
			try {
				resolve(readAnswer(stdout, error !== null));
			} catch (why) {
				reject(why);
			}
		});
	});
};

type Json = Record<string, unknown>;
const isJson = (value: unknown): value is Json => typeof value === "object" && value !== null;
const rowsOf = (value: unknown): Json[] => {
	if (value === undefined) return [];
	if (!Array.isArray(value)) throw new Unasked("github", "GitHub's answer can't be read");
	return value.filter(isJson);
};

/** `owner/name` of an address on github.com; `undefined`: it is somewhere else, a folder of the machine included. */
export function repoOf(url: string): string | undefined {
	const found =
		/^(?:https?:\/\/(?:[^/@]*@)?|ssh:\/\/git@|git:\/\/|git@)(?:www\.)?github\.com[/:]([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/i.exec(
			url,
		);
	return found?.[1];
}
/** What is asked of GitHub about a repo: its commits by branch, and the repos there it has as remotes. */
export type Asked = {
	/** Of a worktree, its branch; its commits are its repo's. */
	readonly branch: string;
	readonly tips: Repo["tips"];
	/** Commits brought from its remotes, by the name each has here (`origin/x`) and the branch it was there. */
	readonly far: readonly { readonly sha: string; readonly name: string; readonly branch: string }[];
	readonly remotes: readonly string[];
};
/** Without the remotes' addresses, which may carry a password. */
export const askedOf = ({ branch, tips, far, remotes }: Repo): Asked => ({
	...{ branch, tips },
	far: far.map(({ sha, ref }) => {
		const remote = remotes.find(({ name }) => ref.startsWith(`${name}/`))?.name;
		return { sha, name: ref, branch: remote === undefined ? "" : ref.slice(remote.length + 1) };
	}),
	remotes: [...new Set(remotes.flatMap(({ url }) => repoOf(url) ?? []))],
});

/** Asks each thing once. */
export function once(ask: Ask): Ask {
	const asked = new Map<string, Promise<unknown>>();
	return (path) => {
		const had = asked.get(path) ?? ask(path);
		asked.set(path, had);
		return had;
	};
}

const inPath = (branch: string) => branch.split("/").map(encodeURIComponent).join("/");

/** How many pages of branches are read of a repo, of a hundred each. */
const PAGES = 20;
/** The commit each branch has on GitHub now. */
async function headsOf(
	repo: string,
	ask: Ask,
): Promise<{ readonly heads: Map<string, string>; readonly whole: boolean }> {
	const heads = new Map<string, string>();
	for (let page = 1; page <= PAGES; page++) {
		const rows = rowsOf(await ask(`repos/${repo}/branches?per_page=100&page=${page}`));
		for (const { name, commit } of rows) if (isJson(commit)) heads.set(String(name), String(commit.sha));
		if (rows.length < 100) return { heads, whole: true };
	}
	return { heads, whole: false };
}

async function isThere(sha: string, branch: string, repo: string, ask: Ask): Promise<boolean> {
	const about = await ask(`repos/${repo}`);
	if (!isJson(about)) throw new Unasked("ghRepo", `the account can't see ${repo}`, [repo]);
	const { heads, whole } = await headsOf(repo, ask);
	if ([...heads.values()].includes(sha)) return true;
	const main = String(about.default_branch);
	for (const base of new Set([branch, main])) {
		if (base === "" || (whole && !heads.has(base))) continue;
		// The second page has no files, which may be many; `ahead_by` is of the whole.
		const compared = await ask(`repos/${repo}/compare/${inPath(base)}...${sha}?per_page=1&page=2`);
		if (isJson(compared) && compared.ahead_by === 0) return true;
	}
	return rowsOf(await ask(`repos/${repo}/commits/${sha}/pulls`)).some((pull) => typeof pull.merged_at === "string");
}

/** The most commits asked about one by one, once those that are the head of a branch there are known. */
export const MOST_ASKED = 40;

/**
 * The branches (`HEAD`: a loose one) with commits that aren't on GitHub nor in a merged pull request, those brought from
 * there included; `"many"`: there are too many to ask about.
 */
export async function unsaved({ tips, far, remotes }: Asked, ask: Ask): Promise<string[] | "many"> {
	const all = [
		...tips.map(({ sha, branch }) => ({ sha, branch, name: branch || "HEAD" })),
		...far.filter(({ sha }) => !tips.some((tip) => tip.sha === sha)),
	];
	const known = new Set<string>();
	for (const remote of remotes) {
		// One that can't be read is told below, by the first commit that isn't in the others.
		const { heads } = await headsOf(remote, ask).catch(() => ({ heads: new Map<string, string>() }));
		for (const sha of heads.values()) known.add(sha);
	}
	const left = all.filter(({ sha }) => !known.has(sha));
	if (remotes.length > 0 && left.length > MOST_ASKED) return "many";
	const names: string[] = [];
	for (const { sha, branch, name } of left) {
		let there = false;
		let failed: unknown;
		for (const remote of remotes) {
			try {
				there ||= await isThere(sha, branch, remote, ask);
			} catch (error) {
				failed = error;
			}
		}
		if (there) continue;
		// One that didn't answer may have it: that isn't known, which is not that it doesn't.
		if (failed !== undefined) throw failed;
		names.push(name);
	}
	return names;
}

export type Pull = { readonly url: string; readonly merged: boolean; readonly open: boolean; readonly endedAt: number };

/** The pull requests of the branches of `repo`, from whichever of its remotes to whichever. */
export async function pullsOf({ branch: own, tips, remotes }: Asked, ask: Ask): Promise<Pull[]> {
	const owners = [...new Set(remotes.map((remote) => remote.split("/")[0]!))];
	const branches = new Set([own, ...tips.map(({ branch }) => branch)].filter((branch) => branch !== ""));
	const found = new Map<string, Pull>();
	for (const remote of remotes) {
		const about = await ask(`repos/${remote}`);
		if (!isJson(about)) throw new Unasked("ghRepo", `the account can't see ${remote}`, [remote]);
		for (const branch of branches) {
			if (branch === about.default_branch) continue;
			for (const owner of owners) {
				const head = encodeURIComponent(`${owner}:${branch}`);
				for (const pull of rowsOf(await ask(`repos/${remote}/pulls?state=all&per_page=100&head=${head}`))) {
					const url = String(pull.html_url);
					const endedAt = Date.parse(String(pull.closed_at));
					found.set(url, {
						...{ url, merged: typeof pull.merged_at === "string", open: pull.state !== "closed" },
						endedAt: Number.isFinite(endedAt) ? endedAt : 0,
					});
				}
			}
		}
	}
	return [...found.values()];
}
