// What a session's agents are told of their worktree, before their first request: where it is, or why there is none.

import type { MyTree } from "./contract.ts";

/** How long the first request waits for one being made: a clone that is there takes seconds, a first one may not. */
export const HOLD_MS = Number(process.env.RAM4_BALANCER_HOLD_MS ?? 60_000);
const LOOK_MS = 500;

const NOTES: Record<string, string> = {
	lfs: "Its Git LFS files are pointers: this machine could not bring them (`git lfs pull`).",
	submodules: "Its submodules are empty: `git submodule update --init` brings them, if you need them.",
	branch: "No branch could be made for it: make your own.",
};

export function treeText({ state, repo, folder, branch, instead, commit, main, clone, notes, why }: MyTree): string {
	if (state === "none")
		return `No worktree of ${repo} could be made in this session's folder, ${folder}: ${why}. The folder is empty; if you need the repository, get it there yourself, and say in your answer that you had to.`;
	if (state === "making")
		return `A git worktree of ${repo} is still being made for this session in ${folder}. Don't write there nor clone it yourself. Do what doesn't need it, or \`sleep 60\` and look again, without ending your turn: you are told as soon as it is there, or if it can't be.`;
	const at = commit.slice(0, 10);
	const on =
		branch === ""
			? `at the commit ${at}, on no branch`
			: `on its own new branch \`${branch}\`, from \`${main}\` at ${at}${instead === "" ? "" : ` (\`${instead}\` was there already, someone else's)`}`;
	return [
		`This session's folder, ${folder}, is a git worktree of ${repo} made for it, ${on}. Work there; don't clone the repository again. The clone behind it, ${clone}, is other sessions' too: never work in it, nor delete it.`,
		...notes.flatMap((note) => NOTES[note] ?? []),
	].join(" ");
}

/** The balancer's `myWorktree`; `stopped` throws once nobody waits for the answer any more. */
type Asking = { readonly ask: (left: boolean) => Promise<MyTree | null>; readonly stopped: () => void };

/** Tells a session of its worktree at each request; the words are kept once they no longer change. */
export function treeTeller(hold = HOLD_MS) {
	let over: { readonly text: string | undefined } | undefined;
	let waited = false;
	const wait = async ({ ask, stopped }: Asking) => {
		const until = Date.now() + hold;
		for (;;) {
			const tree = await ask(waited);
			if (tree?.state !== "making" || waited) return tree;
			if (Date.now() >= until) {
				waited = true;
				continue;
			}
			await new Promise((resolve) => setTimeout(resolve, LOOK_MS));
			stopped();
		}
	};
	return async (asking: Asking): Promise<string | undefined> => {
		if (over !== undefined) return over.text;
		const tree = await wait(asking);
		const text = tree === null ? undefined : treeText(tree);
		if (tree?.state !== "making") over = { text };
		return text;
	};
}
