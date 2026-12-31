// What a session's agents read of their worktree, word by word: every state, for all that may have been asked for.
import assert from "node:assert/strict";
import { it } from "node:test";
import type { MyTree } from "../contract.ts";
import { treeText } from "../tree-prompt.ts";

const NOTHING = { wantsBranch: "", wants: "", wantsPr: 0, tip: "" };
/** What may be asked for: a worker has a branch; a verifier, or whoever gives a commit or a pull request, has none. */
const ASKED = {
	worker: { ...NOTHING, wantsBranch: "agent/x" },
	"verifier, nothing given": NOTHING,
	commit: { ...NOTHING, wants: "aaaaaaa" },
	"pull request": { ...NOTHING, wantsPr: 7, tip: "aaaaaaa1" },
	"commit and pull request": { ...NOTHING, wants: "aaaaaaa", wantsPr: 7, tip: "bbbbbbb1" },
};
type Asked = keyof typeof ASKED;
const tree = (asked: Asked, now: Partial<MyTree>): MyTree => ({
	...{ state: "ready", how: "made", repo: "acme/tienda", folder: "/s/1", clone: "/c.git", main: "main", why: "" },
	...{ commit: "aaaaaaa1", branch: "", notes: [] },
	...ASKED[asked],
	...now,
});
const all = Object.keys(ASKED) as Asked[];
const WORK =
	" Work there; don't clone the repository again. The clone behind it, /c.git, is other sessions' too: never work in it, nor delete it.";
const NOT = " It is NOT at that one: change to it, or say in your answer which you worked on.";
const table = (rows: readonly (readonly [Asked, Partial<MyTree>, string])[]) => {
	for (const [asked, now, text] of rows)
		assert.equal(treeText(tree(asked, now)), text, `${asked} ${JSON.stringify(now)}`);
};

it("just made: where it is, what the try that made it saw to, and what was asked for", () => {
	const MADE = "This session's folder, /s/1, is a git worktree of acme/tienda, made for it on ";
	const NONE = `${MADE}no branch, at the commit aaaaaaa1.`;
	table([
		[
			"worker",
			{ branch: "agent/x" },
			`${MADE}the branch \`agent/x\`, at the commit aaaaaaa1. The branch is new, from the newest commit of \`main\`.${WORK}`,
		],
		[
			"worker",
			{ branch: "agent/x-2" },
			`${MADE}the branch \`agent/x-2\`, at the commit aaaaaaa1. The branch is new, from the newest commit of \`main\`. \`agent/x\` was there already: it is someone else's.${WORK}`,
		],
		[
			"verifier, nothing given",
			{},
			`${NONE} No commit nor pull request was asked for. So that is the newest commit of \`main\`.${WORK}`,
		],
		["commit", {}, `${NONE} You were opened to look at the commit aaaaaaa. It is at that one.${WORK}`],
		[
			"pull request",
			{},
			`${NONE} You were opened to look at the pull request 7. The newest commit of the pull request 7 was aaaaaaa1 when it was looked up. It is at that one.${WORK}`,
		],
		[
			"commit and pull request",
			{},
			`${NONE} You were opened to look at the commit aaaaaaa. It is at that one. The newest commit of the pull request 7 was bbbbbbb1 when it was looked up.${WORK}`,
		],
		[
			"commit",
			{ notes: ["lfs", "submodules"] },
			`${NONE} You were opened to look at the commit aaaaaaa. It is at that one. Its Git LFS files are pointers: this machine could not bring them (\`git lfs pull\`). Its submodules are empty: \`git submodule update --init\` brings them, if you need them.${WORK}`,
		],
	]);
});

it("found there: where it was, and what was asked for, with nothing of how it came there", () => {
	const FOUND = "This session's folder, /s/1, is a git worktree of acme/tienda. It was on ";
	const NONE = `${FOUND}no branch, at the commit aaaaaaa1, when it was looked at.`;
	const ELSE = `${FOUND}no branch, at the commit ccccccc1, when it was looked at.`;
	const how = "found" as const;
	const commit = "ccccccc1";
	table([
		[
			"worker",
			{ how, branch: "agent/x" },
			`${FOUND}the branch \`agent/x\`, at the commit aaaaaaa1, when it was looked at.${WORK}`,
		],
		[
			"worker",
			{ how, branch: "mine" },
			`${FOUND}the branch \`mine\`, at the commit aaaaaaa1, when it was looked at. The branch asked for was \`agent/x\`.${WORK}`,
		],
		["worker", { how }, `${NONE} The branch asked for was \`agent/x\`.${WORK}`],
		["verifier, nothing given", { how }, `${NONE} No commit nor pull request was asked for.${WORK}`],
		["commit", { how }, `${NONE} You were opened to look at the commit aaaaaaa. It is at that one.${WORK}`],
		["commit", { how, commit }, `${ELSE} You were opened to look at the commit aaaaaaa.${NOT}${WORK}`],
		[
			"pull request",
			{ how },
			`${NONE} You were opened to look at the pull request 7. The newest commit of the pull request 7 was aaaaaaa1 when it was looked up. It is at that one.${WORK}`,
		],
		[
			"pull request",
			{ how, commit },
			`${ELSE} You were opened to look at the pull request 7. The newest commit of the pull request 7 was aaaaaaa1 when it was looked up.${NOT}${WORK}`,
		],
		[
			"pull request",
			{ how, tip: "" },
			`${NONE} You were opened to look at the pull request 7. Its newest commit was not looked up.${WORK}`,
		],
		[
			"commit and pull request",
			{ how },
			`${NONE} You were opened to look at the commit aaaaaaa. It is at that one. The newest commit of the pull request 7 was bbbbbbb1 when it was looked up.${WORK}`,
		],
		[
			"commit and pull request",
			{ how, commit },
			`${ELSE} You were opened to look at the commit aaaaaaa.${NOT} The newest commit of the pull request 7 was bbbbbbb1 when it was looked up.${WORK}`,
		],
		[
			"commit and pull request",
			{ how, tip: "" },
			`${NONE} You were opened to look at the commit aaaaaaa. It is at that one.${WORK}`,
		],
	]);
});

it("seen later, after it was not known: what is there, whatever was asked for", () => {
	const SEEN = "This session's folder, /s/1, is a git worktree of acme/tienda. It was on ";
	const how = "later" as const;
	for (const asked of all)
		table([
			[asked, { how }, `${SEEN}no branch, at the commit aaaaaaa1, when it was looked at.${WORK}`],
			[
				asked,
				{ how, branch: "mine" },
				`${SEEN}the branch \`mine\`, at the commit aaaaaaa1, when it was looked at.${WORK}`,
			],
			[
				asked,
				{ how, state: "none" },
				"This session's folder, /s/1, was empty when it was looked at: there is no copy of acme/tienda in it, and none will be made. If you need the repository, get it yourself, and say in your answer that you had to.",
			],
			[
				asked,
				{ how, state: "other" },
				"This session's folder, /s/1, had something in it when it was looked at, but no copy of acme/tienda made for this session, and none will be made. If you put it there, go on with it.",
			],
		]);
});

it("not there, or not yet: why, whatever was asked for", () => {
	const why = "there is no disk space left there";
	for (const asked of all)
		table([
			[
				asked,
				{ state: "making", how: "found" },
				"A copy of acme/tienda is still being made for this session in /s/1. Don't write there nor clone it yourself. Do what doesn't need it, or `sleep 60` and look again, without ending your turn: you are told as soon as it is there, or if it can't be.",
			],
			[
				asked,
				{ state: "none", how: "found", why },
				"No copy of acme/tienda could be made in this session's folder, /s/1: there is no disk space left there. The folder was empty when it was looked at. If you need the repository, get it yourself, and say in your answer that you had to.",
			],
			[
				asked,
				{ state: "other", how: "found", why },
				"No copy of acme/tienda could be made in this session's folder, /s/1: there is no disk space left there. What is in the folder was left as it was. If you need the repository and that isn't it, get it in another folder, and say in your answer that you had to.",
			],
		]);
});

it("not known: that it isn't, and what was asked for", () => {
	const said = (asked: string) =>
		`It is not known whether there is a copy of acme/tienda in this session's folder, /s/1: it could not be looked at (no answer in 30 s). ${asked}Look before you do anything there: \`git -C "/s/1" status\`. If there is one, see its branch and its commit yourself. If the folder is empty and you need the repository, get it yourself, and say in your answer that you had to.`;
	const now = { state: "unknown", how: "found", why: "no answer in 30 s" } as const;
	table([
		["worker", now, said("It was asked for a new branch `agent/x`. ")],
		["verifier, nothing given", now, said("")],
		["commit", now, said("It was asked for the commit aaaaaaa. ")],
		["pull request", now, said("It was asked for the pull request 7. ")],
		["commit and pull request", now, said("It was asked for the commit aaaaaaa and the pull request 7. ")],
	]);
});

it("one with a git of its own: that its commits are only there, and what to do when git fails", () => {
	const OWN = ` Work there; don't clone the repository again. What you commit is only in this folder until you push it: push often. If a push is refused because someone else has that branch on GitHub, rename yours (\`git branch -m\`) and push that, never force. Older commits are read from /c.git, as other sessions do: never write there nor delete it. If git stops working (\`bad object\`, \`unable to read tree\`, \`unable to read\`, \`Failed to traverse parents\`, \`unable to normalize alternate object path\`), something is missing from that folder or damaged: your files and commits are still here, so delete nothing. Run \`git fetch origin aaaaaaa1\`, and the same with any other commit that git names. If that says \`did not send all necessary objects\`, or git still fails, run \`git --git-dir="/c.git" fsck\` and tell your collie, or the person, what it says: that folder is every session's, so don't rename, mend nor delete it yourself. Its README, of the Balancer, says what to do: rename it and open another session.`;
	const notes = ["own"];
	table([
		[
			"worker",
			{ notes, branch: "agent/x" },
			`This session's folder, /s/1, is a git clone of acme/tienda, made for it on the branch \`agent/x\`, at the commit aaaaaaa1. The branch is new, from the newest commit of \`main\`.${OWN}`,
		],
		[
			"commit",
			{ notes },
			`This session's folder, /s/1, is a git clone of acme/tienda, made for it on no branch, at the commit aaaaaaa1. You were opened to look at the commit aaaaaaa. It is at that one.${OWN}`,
		],
		[
			"pull request",
			{ notes, how: "found" },
			`This session's folder, /s/1, is a git clone of acme/tienda. It was on no branch, at the commit aaaaaaa1, when it was looked at. You were opened to look at the pull request 7. The newest commit of the pull request 7 was aaaaaaa1 when it was looked up. It is at that one.${OWN}`,
		],
		[
			"worker",
			{ notes, how: "later", branch: "mine" },
			`This session's folder, /s/1, is a git clone of acme/tienda. It was on the branch \`mine\`, at the commit aaaaaaa1, when it was looked at.${OWN}`,
		],
	]);
});
