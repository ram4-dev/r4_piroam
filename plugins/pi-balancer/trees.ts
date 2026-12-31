// A copy of its repository for each session opened with one (a worktree, as they were first): made in the session's empty folder once it is open, beside
// everything else, so that nobody waits for a clone. The first request of its agents waits for it a moment, and says
// where it is or why there is none (`tree-prompt.ts`). What each is stays noted for whoever cleans up (`Worktrees`,
// `contract.server.ts`): nothing is deleted here, but what a try that failed left beside.

import {
	BACKGROUND_CONTEXT,
	type Context,
	type Ctx,
	epochNow,
	foldName,
	type PiRoamPrincipal,
	reportError,
	type SessionId,
} from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { Things } from "@earendil-works/pi-roam/v1/server";
import { type MachineHost, reachMachine, scratchRootOf } from "@earendil-works/pi-roam/v1/server/environments";
import { SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import { CLONES } from "./contract.server.ts";
import type { MyTree, TreeAsked } from "./contract.ts";
import { inTime, type Server, why } from "./gauge.ts";
import { lines } from "./lines.ts";
import { outputOf } from "./measure.ts";
import { OWN } from "./own-script.ts";
import { balancerPlugin } from "./plugin.ts";
import { BalancerStore, type Tree } from "./store.ts";
import { treeText } from "./tree-prompt.ts";
import { ADD, FETCH, LOOK, MEND } from "./tree-scripts.ts";

type Root = Ctx<PiRoamPrincipal>;

const GITHUB_REPO = /^\w[\w-]*\/[\w.-]+$/;
/** How long one try may take: the first clone of a large repo, on a slow line. */
const TRY_MS = 30 * 60_000;
/** How often one is tried whose machine went away in the middle. */
const TRIES = 5;
/**
 * How long after the last try: what a cut one runs there is killed by `pi-env` 30 seconds after it last heard of Pi, by
 * a machine of Radius after 60 (its `docs/protocol.md` and `docs/agent.md`). Twice that.
 */
const AGAIN_MS = 120_000;
const again = Number(process.env.RAM4_BALANCER_LOOK_MS ?? AGAIN_MS);
/** Whether one `tried` last then may be tried anew, by a server that `began` then: its try may be of the one before. */
export const mayTry = (tried: number, began: number, now: number, wait = AGAIN_MS): boolean =>
	Math.min(Math.abs(now - tried), Math.abs(now - began)) >= wait;

/** How long a look at a folder may take; and one not seen is looked at again this often, for a day. */
const LOOK_MS = 30_000;
const UNSEEN_MS = Number(process.env.RAM4_BALANCER_LOOK_MS ?? 10 * 60_000);
const DAY_MS = 24 * 60 * 60_000;

/** How many sessions a script is told of at once: a command takes no list without end. */
const MENDED_AT_ONCE = 200;

/** How long a session's first request waits for those being opened now, one of which may be it. */
const OPENING_MS = 15_000;

/** The part of a branch's name that says what it is for: a few words of the session's name. */
export function slugOf(name: string, issue?: number): string {
	const words = foldName(name)
		.split(/[^a-z0-9]+/)
		.filter((word) => word !== "" && word !== "issue" && word !== String(issue));
	let slug = "";
	for (const word of words) {
		const longer = slug === "" ? word.slice(0, 40) : `${slug}-${word}`;
		if (longer.length > 40) break;
		slug = longer;
	}
	return slug;
}

/** The branch a session's work goes on; `""`: none, it looks at a commit that is there. */
export function branchOf({ role, issue, commit, pr }: TreeAsked, name: string, session: SessionId): string {
	if (role === "verifier" || commit !== undefined || pr !== undefined) return "";
	const slug = slugOf(name, issue);
	const parts = issue === undefined ? [slug, session.slice(-6)] : [`issue-${issue}`, slug];
	return `agent/${parts.filter((part) => part !== "").join("-")}`;
}

/** What a script told, by name. */
const told = (output: string) => {
	const all = output.split("\n").flatMap((line) => {
		const [, name, value] = /^@(\w+)\t(.*)$/.exec(line) ?? [];
		return name === undefined ? [] : [{ name, value: value! }];
	});
	const every = (name: string) => all.filter((each) => each.name === name).map(({ value }) => value);
	return { every, one: (name: string) => every(name)[0] };
};

/** It was tried and can't be: trying again changes nothing. */
class NoTree extends Error {}

export class Trees {
	readonly #server: () => Server;
	readonly #began = epochNow();
	/** The clones being mended, by machine and repository. */
	readonly #mending = new Set<string>();
	/** One at a time brings a clone up to date; making the worktrees goes side by side. */
	readonly #line = lines<string>();
	readonly #going = new Set<SessionId>();
	/** The sessions being made that will have one. */
	readonly #opening = new Set<Promise<unknown>>();

	constructor(server: () => Server) {
		this.#server = server;
	}

	/** Runs `make`, whose session is to have one: its agents, already asked for work, wait to know of it. */
	async opening<T>(make: () => Promise<T>): Promise<T> {
		const making = make();
		const over = making.catch(() => undefined);
		this.#opening.add(over);
		try {
			return await making;
		} finally {
			this.#opening.delete(over);
		}
	}

	/** Notes that `session`, just made in its empty `folder`, is to have one, and goes on by itself. */
	async begin(
		at: { readonly session: SessionId; readonly machine: MachineId; readonly folder: string },
		asked: TreeAsked & { readonly repo: string },
		name: string,
		root: Root,
	): Promise<void> {
		const { repo, commit = "", pr = 0 } = asked;
		const branch = branchOf(asked, name, at.session);
		const row = { ...at, repo: repo.toLowerCase(), branch, commit, pr };
		const added = await (await root.get(BalancerStore, {})).addTree({ row }, root);
		if (added) this.#go(at.session);
	}

	/** Goes on with those a cut left halfway, and looks again at the folders it could not see. */
	async pass(root: Root): Promise<void> {
		const now = epochNow();
		for (const { session, state, at, tried } of await (await root.get(BalancerStore, {})).trees(
			{ open: true },
			root,
		)) {
			const since = Math.abs(now - tried);
			if (
				state === "making"
					? mayTry(tried, this.#began, now, again)
					: since >= UNSEEN_MS && Math.abs(now - at) < DAY_MS
			)
				this.#go(session);
		}
	}

	/** The one of `session`, as its agents are to read it. `left`: they were told it isn't ready, and are to hear. */
	async of(session: SessionId, left: boolean, root: Root): Promise<MyTree | null> {
		const store = await root.get(BalancerStore, {});
		let row = await store.tree({ session }, root);
		if (row === null) {
			const late = new Promise((resolve) => setTimeout(resolve, OPENING_MS).unref());
			await Promise.race([Promise.all(this.#opening), late]);
			row = await store.tree({ session }, root);
		}
		if (row === null) return null;
		if (left && row.state === "making") row = await store.awaitTree({ session }, root);
		return row === null ? null : shown(row);
	}

	#go(session: SessionId): void {
		if (this.#going.has(session)) return;
		this.#going.add(session);
		void this.#server()
			.host.root((root) => this.#make(session, root as Root), BACKGROUND_CONTEXT)
			.catch((error: unknown) => {
				reportError("balancer: a worktree was not made", error, BACKGROUND_CONTEXT);
				return undefined;
			})
			.finally(() => this.#going.delete(session))
			.then((made) => made && this.#server().host.root((root) => this.#mend(made, root as Root), BACKGROUND_CONTEXT))
			// Apart: the session has its copy whatever becomes of this.
			.catch((error: unknown) =>
				reportError(
					"balancer: what older sessions read was not brought to their clone; the next opening tries again",
					error,
					BACKGROUND_CONTEXT,
				),
			);
	}

	/** Answers the one it made just now. */
	async #make(session: SessionId, root: Root): Promise<Tree | undefined> {
		const store = await root.get(BalancerStore, {});
		const row = await store.tryTree({ session }, root);
		if (row === null) {
			const unseen = await store.tree({ session }, root);
			if (unseen?.state === "unknown")
				await store.endTree({ session, ...(await this.#look(unseen, "", true, root)), how: "later" }, root);
			return undefined;
		}
		let end: TreeEnd;
		try {
			end = await inTime(TRY_MS, (context) => this.#on(row, root, context), root);
		} catch (error) {
			const answered = error instanceof NoTree;
			if (!answered && row.tries < TRIES) {
				await store.noteTree({ session, why: why(error) }, root);
				return undefined;
			}
			end = await this.#look(row, why(error), !answered || row.tries > 1, root);
		}
		const now = await store.endTree({ session, ...end }, root);
		if (now?.awaited) await this.#tell(now, root);
		return end.how === "made" ? row : undefined;
	}

	/**
	 * Brings to the clone what the sessions there read in it and it lacks. After the one that opens, which doesn't wait
	 * for it; what fails now, the next one tries again.
	 */
	async #mend({ machine, repo, session }: Tree, root: Root): Promise<void> {
		const key = `${machine} ${repo}`;
		if (this.#mending.has(key)) return;
		this.#mending.add(key);
		try {
			const all = (await (await root.get(BalancerStore, {})).trees({}, root)).filter(
				(row) => row.repo === repo && row.machine === machine && row.session !== session,
			);
			for (let at = 0; at < all.length; at += MENDED_AT_ONCE) {
				const some = all.slice(at, at + MENDED_AT_ONCE);
				// Those archived may come back; of those deleted nobody reads anything.
				const there = await (await root.get(Things, {})).archivedOf(
					{ workspaces: some.map((row) => row.session) },
					root,
				);
				const args = some.flatMap((row) =>
					there.some(({ workspace }) => workspace === row.session) ? [row.folder, row.commit] : [],
				);
				if (args.length === 0) continue;
				await inTime(
					TRY_MS,
					async (context) => {
						const { host, clones } = await this.#reach(session, machine, root, context);
						await outputOf(host, MEND, context, [clones, repo, ...args]);
					},
					root,
				);
			}
		} finally {
			this.#mending.delete(key);
		}
	}

	/**
	 * What is in the folder now that no more is tried, because of `reason`: a try whose answer was lost may have put its
	 * worktree there. `close`: one may be at it still, and is stopped.
	 */
	async #look(row: Tree, reason: string, close: boolean, root: Root): Promise<TreeEnd> {
		const { session, machine, folder, repo } = row;
		try {
			const { every, one } = await inTime(
				LOOK_MS,
				async (context) => {
					const { host, clones } = await this.#reach(session, machine, root, context);
					// One that is no repo's name has no clone, and goes into no path.
					const args = [clones, GITHUB_REPO.test(repo) ? repo : "-", folder, signOf(row), close ? "close" : ""];
					return told(await outputOf(host, LOOK, context, args));
				},
				root,
			);
			const is = one("is");
			if (is === "worktree") return seen(every);
			if (is === "empty") return { state: "none", why: reason, branch: "" };
			if (is === "other") return { state: "other", why: reason, branch: "" };
			throw new Error(one("no") ?? "it was cut as it was looked at");
		} catch (error) {
			root.abortSignal?.throwIfAborted();
			return { state: "unknown", why: why(error).replace(/\s+/g, " ").trim().slice(0, 300) };
		}
	}

	async #reach(session: SessionId, machine: MachineId, root: Root, context: Context) {
		const things = await root.get(Things, {});
		const { keep } = this.#server();
		const host =
			(await reachMachine(things, keep, session, machine, context)) ??
			// Its session was archived or deleted meanwhile; its folder is still there.
			(await reachMachine(things, keep, await things.pi({}, root), machine, context));
		if (host === undefined) throw new Error("its machine can't be reached");
		if (host.platform !== "posix") throw new NoTree("only macOS and Linux machines have them");
		return { host, clones: cloneRootOf(host) };
	}

	async #on(row: Tree, root: Root, context: Context): Promise<TreeEnd> {
		const { session, machine, folder, repo, asked: branch, commit, pr, tries } = row;
		// Its name goes into paths there.
		if (!GITHUB_REPO.test(repo)) throw new NoTree(`${repo} is no repository of GitHub`);
		const { host, clones } = await this.#reach(session, machine, root, context);
		const run = async (script: string, args: readonly string[]) => {
			const { every, one } = told(await outputOf(host, script, context, args));
			const no = one("no");
			if (no !== undefined) throw new NoTree(no);
			return { every, one };
		};
		const fetched = await this.#line(`${machine} ${repo}`, () =>
			run(FETCH, [clones, repo, branch, commit, pr === 0 ? "" : String(pr)]),
		);
		const making = `${signOf(row)}.${tries}`;
		const start = fetched.one("start") ?? stopped("start");
		const store = await root.get(BalancerStore, {});
		const given = await store.nameTree({ session, taken: fetched.every("taken") }, root);
		const { every } = await run(ADD, [clones, repo, folder, making, start, given, OWN]);
		return { ...seen(every), tip: fetched.one("tip") ?? "" };
	}

	/** To the agents that were told it was still being made. */
	async #tell(row: Tree, root: Root): Promise<void> {
		await (await root.get(SessionControl, { session: row.session })).send(
			{
				text: `You were told that a copy of the repository was still being made. ${treeText(shown(row))}`,
				author: { kind: "plugin", plugin: balancerPlugin.name, name: "Balancer" },
				requestId: `balancer:tree:${row.session}`,
				whenBusy: "steer",
			},
			root,
		);
	}
}

/** How one ended; what is left out stays as it was noted. */
type TreeEnd = Pick<Tree, "state" | "why"> & { readonly state: Exclude<Tree["state"], "making"> } & Partial<
		Pick<Tree, "folder" | "clone" | "commit" | "branch" | "main" | "notes" | "how" | "tip">
	>;

/** A worktree as it was read in its folder. */
function seen(every: (name: string) => string[]): TreeEnd {
	const need = (name: string) => every(name)[0] ?? stopped(name);
	// The last thing told: without it, the rest may be missing too.
	const main = need("main");
	return {
		...{ state: "ready", why: "", folder: need("folder"), clone: need("base"), main },
		...{ commit: need("commit"), branch: need("branch") },
		...{ how: every("made").length > 0 ? "made" : "found" },
		notes: [...every("note"), ...(every("own").length > 0 ? ["own"] : [])],
	};
}

const stopped = (name: string): never => {
	throw new Error(`it was cut before its ${name} was known`);
};

/** Where the tries of a session are made: beside its folder, so on the same disk, wherever the clones are. */
const signOf = ({ folder, session }: Pick<Tree, "folder" | "session">) =>
	`${folder.replace(/\/+[^/]+\/*$/, "")}/.ram4.balancer/${session}`;

/** Where a machine's clones are: in Pi's data folder there, beside the sessions' own. */
export const cloneRootOf = (host: Pick<MachineHost, "uploads">) =>
	`${scratchRootOf(host).replace(/\/[^/]+\/*$/, "")}/${CLONES}`;

const shown = ({
	state,
	repo,
	folder,
	branch,
	asked,
	wants,
	wantsPr,
	tip,
	how,
	commit,
	main,
	clone,
	notes,
	why,
}: Tree) => ({
	...{ state, repo, folder, commit, branch, how, wantsBranch: asked, wants, wantsPr, tip },
	...{ main, clone, notes: [...notes], why },
});
