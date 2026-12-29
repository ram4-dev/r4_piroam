// What a machine tells of one folder, by a script for the `sh` of Linux and macOS that only reads: it writes no file, not
// even git's index, and asks nothing of the network. It stops by itself when its time is up, and what it started with it.
//
// A line is a key, a tab and a value. Names may have any byte: a line break in one is sent as \001. `@end` is the last
// line of one that got to the end: without it nothing of the rest counts.

/** A repo at a time: `$@`, the `.git` of each. `ROOT`: the folder looked at. */
const REPOS = `
real() { (cd -P -- "$1" 2>/dev/null && pwd -P && printf x); }
line() { printf '%s\\t' "$1"; printf '%s' "$2" | tr '\\n' '\\001'; echo; }
lines() { tr '\\n\\000' '\\001\\n' | awk -v key="$1" -v most="$2" '{ if (++n <= most || /^@rc /) print key "\\t" $0 } END { if (n > most + 1) print key "\\t@more" }'; }
for dot; do
	at=\${dot%/.git}
	line repo "$at"
	here=$(real "$at")
	top=$(git -C "$at" rev-parse --show-toplevel 2>/dev/null && printf x)
	own=$(cd -P -- "$at" 2>/dev/null && cd -P -- "$(git rev-parse --git-dir 2>/dev/null || echo /dev/null)" 2>/dev/null && pwd -P)
	all=$(cd -P -- "$at" 2>/dev/null && cd -P -- "$(git rev-parse --git-common-dir 2>/dev/null || echo /dev/null)" 2>/dev/null && pwd -P)
	if [ -z "$here" ] || [ "$here" != "$top" ] || [ -z "$own" ] || [ -z "$all" ]; then
		line bad ''
		line done ''
		continue
	fi
	kind=clone
	if [ "$own" != "$all" ]; then
		kind=worktree
		case "$all/" in "$ROOT"/*) kind=inner ;; esac
	fi
	line kind "$kind"
	{
		git -c core.fsmonitor=false -c core.untrackedCache=false -C "$at" status --porcelain -z --untracked-files=all --ignored=matching --ignore-submodules=none 2>/dev/null
		printf '@rc %s\\000' "$?"
	} | lines status 2000
	line hidden "$(git -C "$at" ls-files -v 2>/dev/null | grep -c '^[a-zS]')"
	if [ -d "$own/rebase-merge" ] || [ -d "$own/rebase-apply" ]; then line rebase ''; fi
	if [ -n "$(ls -A "$own/modules" 2>/dev/null)" ]; then line modules ''; fi
	git -C "$at" remote -v 2>/dev/null | sort -u | while IFS= read -r each; do line remote "$each"; done
	branch=$(git -C "$at" symbolic-ref -q --short HEAD)
	head=$(git -C "$at" rev-parse -q --verify HEAD)
	if [ "$kind" = worktree ]; then
		line branch "$branch"
		if [ -z "$branch" ] && [ -z "$(git -C "$at" for-each-ref --contains "$head" refs/heads 2>/dev/null)" ]; then line tip "$head"; fi
	fi
	if [ "$kind" = clone ]; then
		if git -C "$at" rev-parse -q --verify refs/stash >/dev/null; then line stash ''; fi
		git -C "$at" for-each-ref --format='%(objectname) %(refname:short)' refs/heads 2>/dev/null | while IFS= read -r each; do line tip "$each"; done
		{
			git -C "$at" worktree list --porcelain -z 2>/dev/null
			printf '@rc %s\\000' "$?"
		} | lines worktree 2000
		heads=$(git -C "$at" worktree list --porcelain 2>/dev/null | sed -n 's/^HEAD \\([0-9a-f]*[1-9a-f][0-9a-f]*\\)$/\\1/p')
		# Split on purpose: a commit each.
		# shellcheck disable=SC2086
		other=$(git -C "$at" rev-list --max-count=1 --exclude=refs/stash --all --not --remotes --branches $heads 2>/dev/null || echo failed)
		if [ -n "$other" ]; then line other "$other"; fi
	fi
	line done ''
done
exit 0
`;

/** `$1` seconds, `$2` the folder, `$3` its session's id, `$4` the script for repos; the rest: folders to tell the real path of. */
export const LOOK = `
LC_ALL=C; export LC_ALL
unset CDPATH ENV GIT_DIR GIT_WORK_TREE GIT_COMMON_DIR GIT_INDEX_FILE GIT_OBJECT_DIRECTORY GIT_ALTERNATE_OBJECT_DIRECTORIES GIT_NAMESPACE
GIT_OPTIONAL_LOCKS=0; GIT_TERMINAL_PROMPT=0; GIT_NO_LAZY_FETCH=1; PATH="$PATH:/usr/sbin:/sbin"
export GIT_OPTIONAL_LOCKS GIT_TERMINAL_PROMPT GIT_NO_LAZY_FETCH PATH
limit=$1; ROOT=$2; id=$3; repos=$4; export ROOT
shift 4
real() { (cd -P -- "$1" 2>/dev/null && pwd -P && printf x); }
line() { printf '%s\\t' "$1"; printf '%s' "$2" | tr '\\n' '\\001'; echo; }
place() { found=$(real "$2"); found=\${found%x}; line "$1" "\${found%?}"; }
programs() {
	if [ "$(uname -s)" = Linux ]; then
		[ -r /proc/self/fd ] || { line failed programs; return; }
		{
			ls -l /proc/[0-9]*/cwd /proc/[0-9]*/root /proc/[0-9]*/exe /proc/[0-9]*/fd 2>/dev/null | awk -v id="/$id" '
				/^\\/proc\\/[0-9]+\\/fd:$/ { split($0, part, "/"); pid = part[3] }
				index($0, " -> ") && index(substr($0, index($0, " -> ")), id) {
					if (match($0, /\\/proc\\/[0-9]+\\/(cwd|root|exe) -> /)) { split(substr($0, RSTART), part, "/"); print part[3] } else print pid
				}'
			grep -l -F "/$id" /proc/[0-9]*/maps 2>/dev/null | cut -d/ -f3
		} | sort -un | while read -r pid; do line program "$(cat "/proc/$pid/comm" 2>/dev/null || echo "$pid")"; done
		for each in /proc/[0-9]*; do
			if [ -O "$each" ] && [ ! -r "$each/fd" ] && name=$(cat "$each/comm" 2>/dev/null); then line unseen "$name"; fi
		done
	else
		seen=$(lsof -n -P -w -u "$(id -u)" -F pcn 2>/dev/null)
		[ -n "$seen" ] || { line failed programs; return; }
		printf '%s\\n' "$seen" | awk -v id="/$id" '/^p/ { told = 0 } /^c/ { name = substr($0, 2) } /^n/ && index($0, id) && !told { told = 1; print name }' |
			while IFS= read -r each; do line program "$each"; done
	fi
}
work() {
	if [ ! -e "$ROOT" ] && [ ! -L "$ROOT" ]; then line gone ''; echo @end; return; fi
	place real "$ROOT"
	for each; do place place "$each"; done
	# Anything but the very folder of that session is left alone here, before a look inside.
	case "$ROOT" in /*/"$id") ;; *) echo @end; return ;; esac
	if [ -z "$id" ] || [ "$(real "$ROOT")" != "$ROOT
x" ]; then echo @end; return; fi
	renice -n 10 -p "$$" >/dev/null 2>&1
	programs
	mounts=$(mount) || line failed mounts
	case "$mounts" in *"/$id"*) line mounted '' ;; esac
	if size=$(du -sk "$ROOT" 2>/dev/null); then line size "\${size%%[!0-9]*}"; else line failed size; fi
	find "$ROOT" -name .git -prune -exec sh -c "$repos" sh {} + 2>/dev/null || line failed repos
	{
		find "$ROOT" -type d -exec sh -c '[ -e "$1/.git" ]' sh {} \\; -prune -o ! -type d -print0 2>/dev/null
		printf '@rc %s\\000' "$?"
	} | tr '\\n\\000' '\\001\\n' | awk '{ if (++n <= 20 || /^@rc /) print "loose\\t" $0 }'
	echo @end
}
children() { ps -A -o pid= -o ppid= | awk -v of="$1" '$2 == of { print $1 }'; }
# The one it is told, and all it started.
stop() {
	# shellcheck disable=SC2046
	set -- "$1" $(children "$1")
	kill "$1"
	shift
	for each; do stop "$each"; done
}
work "$@" &
job=$!
(
	trap 'kill "$nap"; exit 0' TERM
	sleep "$limit" &
	nap=$!
	wait "$nap"
	stop "$job"
) >/dev/null 2>&1 &
clock=$!
# Stopped, the clock is waited for: it goes on to what the script had started.
if wait "$job" 2>/dev/null; then kill "$clock"; else echo @stopped; wait "$clock"; fi 2>/dev/null
exit 0
`;

/** The command for `folder` of `session`: `places`, of which its real path is told, in their order. */
export const lookAt = (folder: string, session: string, places: readonly string[], seconds: number): string[] => [
	...["sh", "-c", LOOK, "sh", String(seconds), folder, session, REPOS],
	...places,
];

export type Repo = {
	readonly at: string;
	/** `inner`: a worktree of a clone that is in the folder too, whose commits are looked at there. */
	kind: "clone" | "worktree" | "inner" | "unreadable";
	readonly changed: string[];
	readonly ignored: string[];
	hidden: number;
	rebase: boolean;
	modules: boolean;
	stash: boolean;
	/** Commits only a tag or another ref has. */
	other: boolean;
	branch: string;
	readonly remotes: { readonly name: string; readonly url: string }[];
	/** What must be somewhere else: a branch's commit, or that of a loose HEAD (`branch` is `""`). */
	readonly tips: { readonly sha: string; readonly branch: string }[];
	/** Its worktrees out of the folder that are there. */
	readonly outside: string[];
};
export type Told = {
	readonly gone: boolean;
	/** `""`: it couldn't be resolved. */
	readonly real: string;
	readonly places: readonly string[];
	/** Whether it looked inside: not for one that is not the very folder it was asked about. */
	readonly inside: boolean;
	readonly programs: readonly string[];
	readonly unseen: readonly string[];
	readonly mounted: boolean;
	/** The parts it couldn't look at. */
	readonly failed: readonly string[];
	readonly sizeKb: number;
	readonly repos: readonly Repo[];
	readonly loose: readonly string[];
};

const SHA = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
/**
 * They let nobody look at them, and there is no need: the first ones go to `/` as they start, and what `timeout` runs
 * is where it is, and can be looked at.
 */
const NEVER_THERE = /^(\(sd-pam\)|sshd.*|ssh-agent|gpg-agent|timeout)$/;

/** Reads what the script said of `folder`. `"cut"`: it isn't whole; `"slow"`: its time was up. */
export function readLook(output: string, folder: string): Told | "cut" | "slow" {
	const lines = output.split("\n");
	if (lines.includes("@stopped")) return "slow";
	if (lines.at(-1) !== "" || lines.at(-2) !== "@end") return "cut";
	const [programs, unseen, places, failed, loose]: string[][] = [[], [], [], [], []];
	const repos: Repo[] = [];
	let [real, sizeKb, gone, mounted] = ["", -1, false, false];
	let repo: Repo | undefined;
	let looseEnded = false;
	for (const line of lines.slice(0, -2)) {
		const at = line.indexOf("\t");
		if (at < 0) return "cut";
		const [key, value] = [line.slice(0, at), line.slice(at + 1).replaceAll("\u0001", "\n")];
		if (key === "gone") gone = true;
		else if (key === "real") real = value;
		else if (key === "place") places!.push(value);
		else if (key === "program") programs!.push(value);
		else if (key === "unseen") {
			if (!NEVER_THERE.test(value)) unseen!.push(value);
		} else if (key === "mounted") mounted = true;
		else if (key === "failed") failed!.push(value);
		else if (key === "size") sizeKb = value === "" ? -1 : Number(value);
		else if (key === "loose") {
			const rc = /^@rc (\d+)$/.exec(value)?.[1];
			if (rc === undefined) loose!.push(value);
			else looseEnded = rc === "0";
		} else if (key === "repo") {
			if (repo !== undefined) return "cut";
			repo = {
				...{ at: value, kind: "unreadable", changed: [], ignored: [], hidden: 0, rebase: false, modules: false },
				...{ stash: false, other: false, branch: "", remotes: [], tips: [], outside: [] },
			};
			repos.push(repo);
		} else if (repo === undefined) return "cut";
		else if (key === "done") {
			settle(repo, folder);
			repo = undefined;
		} else readRepo(repo, key, value);
	}
	if (repo !== undefined) return "cut";
	const inside = looseEnded || loose!.length > 0 || sizeKb >= 0 || failed!.length > 0;
	if (inside && !looseEnded) failed!.push("loose");
	return {
		...{ gone, real, places: places!, inside, programs: [...new Set(programs)], unseen: [...new Set(unseen)] },
		...{ mounted, failed: failed!, sizeKb, repos, loose: loose! },
	};
}

/** What is read of a repo before it is known whether each part came whole. */
const parts = new WeakMap<Repo, { status?: string; worktrees?: string; readonly blocks: string[][] }>();
const partsOf = (repo: Repo) => {
	const has = parts.get(repo) ?? { blocks: [[]] };
	parts.set(repo, has);
	return has;
};

function readRepo(repo: Repo, key: string, value: string): void {
	const rest = partsOf(repo);
	const rc = /^@rc (\d+)$/.exec(value)?.[1];
	if (key === "kind") repo.kind = value as Repo["kind"];
	else if (key === "status") {
		if (rc !== undefined) rest.status = rc;
		else if (value.startsWith("!! ")) repo.ignored.push(value.slice(3));
		// After a file that was moved comes its old name, with nothing before it: one more change does no harm.
		else repo.changed.push(value === "@more" ? "…" : value.slice(3));
	} else if (key === "hidden") repo.hidden = Number(value) || 0;
	else if (key === "rebase") repo.rebase = true;
	else if (key === "modules") repo.modules = true;
	else if (key === "stash") repo.stash = true;
	else if (key === "other") repo.other = true;
	else if (key === "branch") repo.branch = value;
	else if (key === "remote") {
		const [name = "", url = ""] = value.replace(/ \((fetch|push)\)$/, "").split("\t");
		if (!repo.remotes.some((each) => each.name === name && each.url === url)) repo.remotes.push({ name, url });
	} else if (key === "tip") repo.tips.push({ sha: value.split(" ")[0]!, branch: value.split(" ").slice(1).join(" ") });
	else if (key === "worktree") {
		if (rc !== undefined) rest.worktrees ??= rc;
		else if (value === "@more") rest.worktrees = value;
		else if (value === "") rest.blocks.push([]);
		else rest.blocks.at(-1)!.push(value);
	}
}

/** Reads its worktrees; one of which a part is missing can't be told about. */
function settle(repo: Repo, folder: string): void {
	const { status, worktrees, blocks } = partsOf(repo);
	const { kind, tips } = repo;
	if (kind === "unreadable") return;
	const known = status === "0" && (kind !== "clone" || worktrees === "0") && tips.every(({ sha }) => SHA.test(sha));
	if (!known) repo.kind = "unreadable";
	for (const lines of blocks) {
		const head = lines.find((line) => line.startsWith("HEAD "))?.slice(5) ?? "";
		if (lines.includes("detached") && !tips.some(({ sha }) => sha === head)) tips.push({ sha: head, branch: "" });
		const path = lines[0]?.replace(/^worktree /, "");
		if (path === undefined || lines.some((line) => line.startsWith("prunable"))) continue;
		if (path !== folder && !path.startsWith(`${folder}/`)) repo.outside.push(path);
	}
}
