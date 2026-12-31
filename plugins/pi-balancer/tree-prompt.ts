// What a session's agents are told of the copy of their repository, before their first request: where it is, or why there is none.

import type { MyTree } from "./contract.ts";

/** How long the first request waits for one being made: a clone that is there takes seconds, a first one may not. */
export const HOLD_MS = Number(process.env.RAM4_BALANCER_HOLD_MS ?? 60_000);
const LOOK_MS = 500;

const NOTES: Record<string, string> = {
	lfs: "Its Git LFS files are pointers: this machine could not bring them (`git lfs pull`).",
	submodules: "Its submodules are empty: `git submodule update --init` brings them, if you need them.",
};

const NOT_THERE = "It is NOT at that one: change to it, or say in your answer which you worked on.";

/** What was asked for, beside where it is: nothing of how it came there. */
function askedText({ commit, branch, wantsBranch, wants, wantsPr, tip }: MyTree): string[] {
	const newest = `The newest commit of the pull request ${wantsPr} was ${tip} when it was looked up.`;
	if (wants !== "")
		return [
			`You were opened to look at the commit ${wants}.`,
			...(commit.startsWith(wants) ? ["It is at that one."] : [NOT_THERE]),
			...(wantsPr === 0 || tip === "" ? [] : [newest]),
		];
	if (wantsPr !== 0) {
		const asked = `You were opened to look at the pull request ${wantsPr}.`;
		if (tip === "") return [asked, "Its newest commit was not looked up."];
		return [asked, newest, commit === tip ? "It is at that one." : NOT_THERE];
	}
	if (wantsBranch === "") return ["No commit nor pull request was asked for."];
	return branch === wantsBranch ? [] : [`The branch asked for was \`${wantsBranch}\`.`];
}

/** What the agents of a session read: what was seen in its folder, when, and apart from it what was asked for. */
export function treeText(tree: MyTree): string {
	const { state, repo, folder, branch, how, wantsBranch, wants, wantsPr, commit, main, clone, notes, why } = tree;
	const needed = "If you need the repository, get it yourself, and say in your answer that you had to.";
	if (state === "none")
		return how === "later"
			? `This session's folder, ${folder}, was empty when it was looked at: there is no copy of ${repo} in it, and none will be made. ${needed}`
			: `No copy of ${repo} could be made in this session's folder, ${folder}: ${why}. The folder was empty when it was looked at. ${needed}`;
	if (state === "other")
		return how === "later"
			? `This session's folder, ${folder}, had something in it when it was looked at, but no copy of ${repo} made for this session, and none will be made. If you put it there, go on with it.`
			: `No copy of ${repo} could be made in this session's folder, ${folder}: ${why}. What is in the folder was left as it was. If you need the repository and that isn't it, get it in another folder, and say in your answer that you had to.`;
	if (state === "making")
		return `A copy of ${repo} is still being made for this session in ${folder}. Don't write there nor clone it yourself. Do what doesn't need it, or \`sleep 60\` and look again, without ending your turn: you are told as soon as it is there, or if it can't be.`;
	if (state === "unknown") {
		const asked = [
			...(wantsBranch === "" ? [] : [`a new branch \`${wantsBranch}\``]),
			...(wants === "" ? [] : [`the commit ${wants}`]),
			...(wantsPr === 0 ? [] : [`the pull request ${wantsPr}`]),
		].join(" and ");
		return `It is not known whether there is a copy of ${repo} in this session's folder, ${folder}: it could not be looked at (${why}). ${asked === "" ? "" : `It was asked for ${asked}. `}Look before you do anything there: \`git -C "${folder}" status\`. If there is one, see its branch and its commit yourself. If the folder is empty and you need the repository, get it yourself, and say in your answer that you had to.`;
	}
	const at = `${branch === "" ? "on no branch" : `on the branch \`${branch}\``}, at the commit ${commit}`;
	const own = notes.includes("own");
	const what = own ? "git clone" : "git worktree";
	const shared = own
		? `Work there; don't clone the repository again. What you commit is only in this folder until you push it: push often. If a push is refused because someone else has that branch on GitHub, rename yours (\`git branch -m\`) and push that, never force. Older commits are read from ${clone}, as other sessions do: never write there nor delete it. If git stops working (\`bad object\`, \`unable to read tree\`, \`unable to read\`, \`Failed to traverse parents\`, \`unable to normalize alternate object path\`), something is missing from that folder or damaged: your files and commits are still here, so delete nothing. Run \`git fetch origin ${commit}\`, and the same with any other commit that git names. If that says \`did not send all necessary objects\`, or git still fails, run \`git --git-dir="${clone}" fsck\` and tell your collie, or the person, what it says: that folder is every session's, so don't rename, mend nor delete it yourself. Its README, of the Balancer, says what to do: rename it and open another session.`
		: `Work there; don't clone the repository again. The clone behind it, ${clone}, is other sessions' too: never work in it, nor delete it.`;
	if (how !== "made")
		return [
			`This session's folder, ${folder}, is a ${what} of ${repo}. It was ${at}, when it was looked at.`,
			...(how === "later" ? [] : askedText(tree)),
			shared,
		].join(" ");
	return [
		`This session's folder, ${folder}, is a ${what} of ${repo}, made for it ${at}.`,
		...(wantsBranch !== "" && branch !== "" ? [`The branch is new, from the newest commit of \`${main}\`.`] : []),
		...(wantsBranch !== "" && branch !== "" && branch !== wantsBranch
			? [`\`${wantsBranch}\` was there already: it is someone else's.`]
			: wantsBranch !== "" && branch !== ""
				? []
				: askedText(tree)),
		...(wantsBranch === "" && wants === "" && wantsPr === 0 ? [`So that is the newest commit of \`${main}\`.`] : []),
		...notes.flatMap((note) => NOTES[note] ?? []),
		shared,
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
		if (tree?.state !== "making" && tree?.state !== "unknown") over = { text };
		return text;
	};
}
