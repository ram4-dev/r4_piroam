// A worktree of its own for each session opened with a repo: made in the session's empty folder once it is open, beside
// everything else, so that nobody waits for a clone. The first request of its agents waits for it a moment, and says
// where it is or why there is none (`tree-prompt.ts`). What each is stays noted for whoever cleans up (`Worktrees`,
// `contract.server.ts`): nothing is deleted here, but what a try that failed left beside.

import {
	BACKGROUND_CONTEXT,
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
import type { MyTree, TreeAsked } from "./contract.ts";
import { inTime, type Server, why } from "./gauge.ts";
import { lines } from "./lines.ts";
import { outputOf } from "./measure.ts";
import { balancerPlugin } from "./plugin.ts";
import { BalancerStore, type Tree } from "./store.ts";
import { ADD, FETCH } from "./tree-scripts.ts";

type Root = Ctx<PiRoamPrincipal>;

const GITHUB_REPO = /^\w[\w-]*\/[\w.-]+$/;
/** How long one try may take: the first clone of a large repo, on a slow line. */
const TRY_MS = 30 * 60_000;
/** How often one is tried whose machine went away in the middle, and how long after the last time. */
const TRIES = 5;
const AGAIN_MS = Number(process.env.RAM4_BALANCER_LOOK_MS ?? 30_000);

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

	/** Goes on with those a cut left halfway. */
	async pass(root: Root): Promise<void> {
		for (const row of await (await root.get(BalancerStore, {})).trees({ making: true }, root))
			if (Math.abs(epochNow() - row.tried) >= AGAIN_MS) this.#go(row.session);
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
			.catch((error: unknown) => reportError("balancer: a worktree was not made", error, BACKGROUND_CONTEXT))
			.finally(() => this.#going.delete(session));
	}

	async #make(session: SessionId, root: Root): Promise<void> {
		const store = await root.get(BalancerStore, {});
		const row = await store.tryTree({ session }, root);
		if (row === null) return;
		let now: Tree | null;
		try {
			const made = await inTime(TRY_MS, (context) => this.#on(row, root, context), root);
			now = await store.endTree({ session, state: "ready", why: "", ...made }, root);
		} catch (error) {
			const again = !(error instanceof NoTree) && row.tries < TRIES;
			const said = why(error);
			if (again) return void (await store.noteTree({ session, why: said }, root));
			now = await store.endTree({ session, state: "none", why: said }, root);
		}
		if (now?.awaited) await this.#tell(now, root);
	}

	async #on(row: Tree, root: Root, context: Parameters<typeof outputOf>[2]) {
		const { session, machine, folder, repo, asked: branch, commit, pr, tries } = row;
		// Its name goes into paths there.
		if (!GITHUB_REPO.test(repo)) throw new NoTree(`${repo} is no repository of GitHub`);
		const { keep } = this.#server();
		const host = await reachMachine(await root.get(Things, {}), keep, session, machine, context);
		if (host === undefined) throw new Error("its machine can't be reached");
		if (host.platform !== "posix") throw new NoTree("only macOS and Linux machines have them");
		const clones = cloneRootOf(host);
		const run = async (script: string, args: readonly string[]) => {
			const { every, one } = told(await outputOf(host, script, context, args));
			const no = one("no");
			if (no !== undefined) throw new NoTree(no);
			return { every, need: (name: string) => one(name) ?? stopped(name) };
		};
		const fetched = await this.#line(`${machine} ${repo}`, () =>
			run(FETCH, [clones, repo, branch, commit, pr === 0 ? "" : String(pr)]),
		);
		const making = `${clones}/${repo}.making/${session}.${tries}`;
		const added = await run(ADD, [
			...[clones, repo, folder, making, fetched.need("start"), branch],
			...fetched.every("taken"),
		]);
		return {
			folder: added.need("folder"),
			clone: added.need("base"),
			commit: added.need("commit"),
			branch: added.need("branch"),
			main: fetched.need("main"),
			notes: [...added.every("note")],
		};
	}

	/** To the agents that were told it was still being made. */
	async #tell(row: Tree, root: Root): Promise<void> {
		const text =
			row.state === "ready"
				? `The worktree of ${row.repo} is in your folder now, ${row.folder}${row.branch === "" ? "" : `, on the branch ${row.branch}`}. Go on with your work.`
				: `There will be no worktree of ${row.repo} in your folder: ${row.why}. Go on without it.`;
		await (await root.get(SessionControl, { session: row.session })).send(
			{
				text,
				author: { kind: "plugin", plugin: balancerPlugin.name, name: "Balancer" },
				requestId: `balancer:tree:${row.session}`,
				whenBusy: "steer",
			},
			root,
		);
	}
}

const stopped = (name: string): never => {
	throw new Error(`it was cut before its ${name} was known`);
};

/** Where a machine's clones are: in Pi's data folder there, beside the sessions' own. */
export const cloneRootOf = (host: Pick<MachineHost, "uploads">) =>
	`${scratchRootOf(host).replace(/\/[^/]+\/*$/, "")}/ram4.balancer/repos`;

const shown = ({ state, repo, folder, branch, asked, commit, main, clone, notes, why }: Tree): MyTree => ({
	...{ state, repo, folder, branch, commit, main, clone, notes: [...notes], why },
	/** Another had the name first. */
	instead: state === "ready" && branch !== asked ? asked : "",
});
