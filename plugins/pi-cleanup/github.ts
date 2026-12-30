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

const ASK_MS = 30_000;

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
		execFile("gh", args, { cwd: homedir(), env, timeout: ASK_MS, maxBuffer: 64 * 1024 * 1024 }, (error, stdout) => {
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

const HOUR = 60 * 60_000;
/** The most this plugin asks of GitHub in an hour: a tenth of what its account has for all who use it. */
export const PER_HOUR = 500;
/** One that failed isn't asked again for so long, whichever folder needs it. */
const FAILED_MS = 5 * 60_000;
/** How many answers are kept before the old ones go. */
const KEPT = 5_000;

/** All it may ask in an hour was asked: nothing is known by this, and it is asked later. */
export class Later extends Error {}

type Said = {
	readonly at: number;
	readonly value: Promise<unknown>;
	readonly forever: boolean;
	readonly failed: boolean;
};

/**
 * All that is asked of GitHub goes through this one: what several folders need is asked once, and no more than so much in
 * an hour.
 */
export class Hub {
	readonly #ask: Ask;
	readonly #now: () => number;
	readonly #perHour: number;
	#said: ReadonlyMap<string, Said> = new Map();
	#asked: readonly number[] = [];

	constructor(ask: Ask, now: () => number, perHour = PER_HOUR) {
		this.#ask = ask;
		this.#now = now;
		this.#perHour = perHour;
	}

	/** When it may ask again; 0: now. */
	get freeAt(): number {
		const now = this.#now();
		this.#asked = this.#asked.filter((at) => at <= now && now - at < HOUR);
		return this.#asked.length < this.#perHour ? 0 : this.#asked[0]! + HOUR;
	}

	/** Answers no older than `after`, and when the oldest of those it gave is of. */
	from(after: number): Dated {
		return new Dated((path, pick, forever) => this.#get(path, pick, forever, after), this.#now());
	}

	async #get(path: string, pick: (data: unknown) => unknown, forever: boolean, after: number): Promise<Answered> {
		const had = this.#said.get(path);
		const good = had?.failed
			? this.#now() - had.at < FAILED_MS
			: had !== undefined && (had.forever || had.at >= after);
		if (had !== undefined && good)
			return { at: had.forever ? Number.POSITIVE_INFINITY : had.at, value: await had.value };
		if (this.freeAt > 0) throw new Later("enough was asked of GitHub for an hour");
		const at = this.#now();
		this.#asked = [...this.#asked, at];
		const value = this.#ask(path).then(pick);
		this.#keep(path, { at, value, forever: false, failed: false });
		try {
			const got = await value;
			// That there is no such thing may change: it may be sent there later.
			const lasts = forever && got !== undefined;
			if (lasts) this.#keep(path, { at, value, forever: true, failed: false });
			return { at: lasts ? Number.POSITIVE_INFINITY : at, value: got };
		} catch (error) {
			this.#keep(path, { at, value, forever: false, failed: true });
			throw error;
		}
	}

	#keep(path: string, said: Said): void {
		const all = [...this.#said].filter(([key]) => key !== path);
		// The oldest go first; those that last too, which are only asked again.
		this.#said = new Map([...(all.length < KEPT ? all : all.slice(KEPT / 2)), [path, said]]);
	}
}
type Get = (path: string, pick: (data: unknown) => unknown, forever: boolean) => Promise<Answered>;
type Answered = { readonly at: number; readonly value: unknown };

/** What is asked for one folder. */
export class Dated {
	readonly #get: Get;
	/** When the oldest answer it was given is of. */
	at: number;
	constructor(get: Get, now: number) {
		this.#get = get;
		this.at = now;
	}
	/** `pick`: what is kept of the answer; `forever`: what it says never changes. */
	async ask<T>(path: string, pick: (data: unknown) => T, forever = false): Promise<T> {
		const { at, value } = await this.#get(path, pick, forever);
		this.at = Math.min(this.at, at);
		return value as T;
	}
}

type Head = { readonly name: string; readonly sha: string };
type Listed = Pull & { readonly head: string; readonly sha: string };
export type Pull = { readonly url: string; readonly merged: boolean; readonly open: boolean; readonly endedAt: number };

/** Pages of a hundred, up to `most`; `whole`: there are no more. */
async function paged<T>(
	path: string,
	most: number,
	pick: (row: Json) => T,
	hub: Dated,
): Promise<{ readonly rows: readonly T[]; readonly whole: boolean }> {
	const all: T[] = [];
	for (let page = 1; page <= most; page++) {
		const rows = await hub.ask(`${path}${path.endsWith("?") ? "" : "&"}per_page=100&page=${page}`, (data) =>
			rowsOf(data).map(pick),
		);
		all.push(...rows);
		if (rows.length < 100) return { rows: all, whole: true };
	}
	return { rows: all, whole: false };
}

const mainOf = (repo: string, hub: Dated): Promise<string> =>
	hub.ask(`repos/${repo}`, (about) => {
		if (!isJson(about)) throw new Unasked("ghRepo", `the account can't see ${repo}`, [repo]);
		return String(about.default_branch);
	});
/** The commit each branch has on GitHub now. */
const headsOf = (repo: string, hub: Dated) =>
	paged(
		`repos/${repo}/branches?`,
		20,
		({ name, commit }): Head => ({ name: String(name), sha: isJson(commit) ? String(commit.sha) : "" }),
		hub,
	);

const pullOf = (pull: Json): Listed => {
	const endedAt = Date.parse(String(pull.closed_at));
	const head = isJson(pull.head) ? pull.head : {};
	return {
		...{ url: String(pull.html_url), merged: typeof pull.merged_at === "string", open: pull.state !== "closed" },
		...{ endedAt: Number.isFinite(endedAt) ? endedAt : 0, head: String(head.label), sha: String(head.sha) },
	};
};
const openIn = (repo: string, hub: Dated) => paged(`repos/${repo}/pulls?state=open`, 5, pullOf, hub);
/** Those that ended, the last ones: one list for all the folders of a repo. */
const endedIn = (repo: string, hub: Dated) =>
	paged(`repos/${repo}/pulls?state=closed&sort=updated&direction=desc`, 2, pullOf, hub);

/**
 * The pull requests of the branches of a repo, from whichever of its remotes to whichever. `listed`: only those among the
 * last ones, with nothing asked for a branch alone.
 */
export async function pullsOf(
	{ branch: own, tips, remotes }: Pick<Asked, "branch" | "tips" | "remotes">,
	hub: Dated,
	listed = false,
): Promise<Pull[]> {
	const owners = [...new Set(remotes.map((remote) => remote.split("/")[0]!))];
	const branches = new Set([own, ...tips.map(({ branch }) => branch)].filter((branch) => branch !== ""));
	const found = new Map<string, Pull>();
	for (const remote of remotes) {
		const main = await mainOf(remote, hub);
		const heads = [...branches]
			.filter((branch) => branch !== main)
			.flatMap((branch) => owners.map((owner) => `${owner}:${branch}`));
		if (heads.length === 0) continue;
		const open = await openIn(remote, hub);
		const ended = await endedIn(remote, hub);
		for (const head of heads) {
			let those = [...open.rows, ...ended.rows].filter((pull) => pull.head === head);
			// Not in the lists, or one that is open may be further down.
			if (!listed && ((those.length === 0 && !ended.whole) || (!open.whole && !those.some((pull) => pull.open))))
				those = await hub.ask(
					`repos/${remote}/pulls?state=all&per_page=100&head=${encodeURIComponent(head)}`,
					(data) => rowsOf(data).map(pullOf),
				);
			for (const { url, merged, open, endedAt } of those) found.set(url, { url, merged, open, endedAt });
		}
	}
	return [...found.values()];
}

/** The commit of a branch there that had this one behind it; `""`: it is in a merged pull request, which lasts. */
export type Proof = { readonly sha: string; readonly head: string };

/** Whether `base` has `sha` behind it: of two commits, that never changes. `undefined`: GitHub doesn't know one of them. */
const isBehind = (sha: string, base: string, repo: string, hub: Dated): Promise<boolean | undefined> =>
	// The second page has no files, which may be many; `ahead_by` is of the whole.
	hub.ask(
		`repos/${repo}/compare/${base}...${sha}?per_page=1&page=2`,
		(compared) => (isJson(compared) ? compared.ahead_by === 0 : undefined),
		true,
	);

async function proofOf(
	{ sha, branch }: { readonly sha: string; readonly branch: string },
	before: Proof | undefined,
	repo: string,
	hub: Dated,
): Promise<Proof | undefined> {
	const main = await mainOf(repo, hub);
	const { rows } = await headsOf(repo, hub);
	const heads = new Map(rows.map((head) => [head.name, head.sha]));
	const bases = new Set([heads.get(branch), heads.get(main)].filter((base) => base !== undefined));
	for (const base of bases) {
		// By the one that had it before, which many folders share: a branch that went on still has it.
		if (before !== undefined && (await isBehind(before.head, base, repo, hub)) === true) return { sha, head: base };
		if ((await isBehind(sha, base, repo, hub)) === true) return { sha, head: base };
	}
	if ((await endedIn(repo, hub)).rows.some((pull) => pull.merged && pull.sha === sha)) return { sha, head: "" };
	const merged = await hub.ask(`repos/${repo}/commits/${sha}/pulls`, (data) =>
		rowsOf(data).some((pull) => typeof pull.merged_at === "string"),
	);
	return merged ? { sha, head: "" } : undefined;
}

/** The most commits asked about one by one, once those that are the head of a branch there are known. */
export const MOST_ASKED = 40;

export type Unsaved = {
	/**
	 * The branches (`HEAD`: a loose one) with commits that aren't on GitHub nor in a merged pull request, those brought from
	 * there included; `"many"`: there are too many to ask about.
	 */
	readonly names: readonly string[] | "many";
	readonly proofs: readonly Proof[];
};
/** `before`: what was found the last time, which spares most questions. */
export async function unsaved(
	{ tips, far, remotes }: Asked,
	hub: Dated,
	before: readonly Proof[] = [],
): Promise<Unsaved> {
	const all = [
		...tips.map(({ sha, branch }) => ({ sha, branch, name: branch || "HEAD" })),
		...far.filter(({ sha }) => !tips.some((tip) => tip.sha === sha)),
	];
	const heads = new Set<string>();
	for (const remote of remotes) {
		try {
			for (const { sha } of (await headsOf(remote, hub)).rows) heads.add(sha);
		} catch (error) {
			if (error instanceof Later) throw error;
			// One that can't be read is told below, by the first commit that isn't in the others.
		}
	}
	const known = new Map(before.map((proof) => [proof.sha, proof]));
	const proofs: Proof[] = [];
	const left: typeof all = [];
	for (const one of all) {
		const had = known.get(one.sha);
		if (heads.has(one.sha)) proofs.push({ sha: one.sha, head: one.sha });
		else if (had !== undefined && (had.head === "" || heads.has(had.head))) proofs.push(had);
		else left.push(one);
	}
	if (remotes.length > 0 && left.length > MOST_ASKED) return { names: "many", proofs };
	const names: string[] = [];
	for (const one of left) {
		let proof: Proof | undefined;
		let failed: unknown;
		for (const remote of remotes) {
			try {
				proof ??= await proofOf(one, known.get(one.sha), remote, hub);
			} catch (error) {
				if (error instanceof Later) throw error;
				failed = error;
			}
		}
		if (proof !== undefined) proofs.push(proof);
		// One that didn't answer may have it: that isn't known, which is not that it doesn't.
		else if (failed !== undefined) throw failed;
		else names.push(one.name);
	}
	return { names, proofs };
}
