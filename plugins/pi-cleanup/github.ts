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

export const askGithub: Ask = (path) => {
	const paths = [process.env.PATH, ...(process.platform === "darwin" ? ["/opt/homebrew/bin", "/usr/local/bin"] : [])];
	const { XDG_CONFIG_HOME, GH_CONFIG_DIR } = process.env;
	const env = {
		...{ PATH: paths.filter(Boolean).join(delimiter), HOME: homedir(), XDG_CONFIG_HOME, GH_CONFIG_DIR },
		...{ GH_PROMPT_DISABLED: "1", GH_NO_UPDATE_NOTIFIER: "1", NO_COLOR: "1" },
	};
	const args = ["api", "--hostname", "github.com", "--method", "GET", "--include", "--", path];
	return new Promise((resolve, reject) => {
		execFile("gh", args, { cwd: homedir(), env, timeout: ASK_MS, maxBuffer: 8 * 1024 * 1024 }, (error, stdout) => {
			// Never gh's own words: they may carry the address asked for.
			if (error?.code === "ENOENT") return reject(new Unasked("ghMissing", "gh is not installed"));
			if (error?.code === 4) return reject(new Unasked("ghAccount", "gh has no account"));
			const status = Number(/^HTTP\/[\d.]+ (\d{3})/.exec(stdout)?.[1]);
			if (status === 404 || status === 422) return resolve(undefined);
			const body = /\r?\n\r?\n([\s\S]*)$/.exec(stdout)?.[1];
			if (error || status !== 200 || body === undefined)
				return reject(new Unasked("github", status > 0 ? `GitHub answered ${status}` : "GitHub didn't answer"));
			try {
				resolve(JSON.parse(body));
			} catch {
				reject(new Unasked("github", "GitHub's answer can't be read"));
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
const reposOf = ({ remotes }: Repo): { name: string; repo: string }[] =>
	remotes.flatMap(({ name, url }) => {
		const repo = repoOf(url);
		return repo === undefined ? [] : [{ name, repo }];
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

async function isThere(sha: string, branch: string, repo: string, ask: Ask): Promise<boolean> {
	const about = await ask(`repos/${repo}`);
	if (!isJson(about)) throw new Unasked("ghRepo", `the account can't see ${repo}`, [repo]);
	const main = String(about.default_branch);
	for (const base of branch === "" || branch === main ? [main] : [branch, main]) {
		// The second page has no files, which may be many; `ahead_by` is of the whole.
		const compared = await ask(`repos/${repo}/compare/${inPath(base)}...${sha}?per_page=1&page=2`);
		if (isJson(compared) && compared.ahead_by === 0) return true;
	}
	return rowsOf(await ask(`repos/${repo}/commits/${sha}/pulls`)).some((pull) => typeof pull.merged_at === "string");
}

/** The branches (`HEAD`: a loose one) with commits that aren't on GitHub nor in a merged pull request, and whether it has a repo there. */
export async function unsaved(
	repo: Repo,
	ask: Ask,
): Promise<{ readonly remote: boolean; readonly branches: string[] }> {
	const remotes = [...new Set(reposOf(repo).map((each) => each.repo))];
	const branches: string[] = [];
	for (const { sha, branch } of repo.tips) {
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
		branches.push(branch || "HEAD");
	}
	return { remote: remotes.length > 0, branches };
}

export type Pull = { readonly url: string; readonly merged: boolean; readonly open: boolean; readonly endedAt: number };

/** The pull requests of the branches of `repo`, from whichever of its remotes to whichever. */
export async function pullsOf(repo: Repo, ask: Ask): Promise<Pull[]> {
	const remotes = [...new Set(reposOf(repo).map((each) => each.repo))];
	const owners = [...new Set(remotes.map((remote) => remote.split("/")[0]!))];
	const branches = new Set([repo.branch, ...repo.tips.map(({ branch }) => branch)].filter((branch) => branch !== ""));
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
