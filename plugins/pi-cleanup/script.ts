// What a machine tells of one folder, by a script for the `sh` of Linux and macOS that only reads: it writes no file, not
// even git's index, and asks nothing of the network. It stops by itself when its time is up, and what it started with it.
//
// A line is a key, a tab and a value. Names may have any byte: a line break in one is sent as \001. `@end` is the last
// line of one that got to the end: without it nothing of the rest counts.

/** With more branches than these, brought ones included, a repo is kept: they aren't gone over. */
const MOST_REFS = 2_000;

/**
 * A repo at a time: `$@`, the `.git` of each. `ROOT`: the folder looked at. `GIT`: git's full path, or nothing.
 *
 * Git runs what a repo's configuration, its attributes or the environment say, so all of it goes through `g`: with no
 * environment, no configuration of the machine or of its person, and what a repo's own could start turned off. What
 * can't be turned off, a filter, keeps the repo and is asked of before the command that would run it.
 *
 * What a repo keeps in `.git` is told by what is known to be harmless, never by what is known to matter: a ref, a file or
 * a folder there that isn't in these lists keeps the repo, whatever it is. The same in the folder that each worktree has
 * of its own in `worktrees`, whose refs git tells to nobody but that worktree.
 */
const REPOS = `
real() { (cd -P -- "$1" 2>/dev/null && pwd -P && printf x); }
line() { printf '%s\\t' "$1"; printf '%s' "$2" | tr '\\n' '\\001'; echo; }
lines() { tr '\\n\\000' '\\001\\n' | awk -v key="$1" -v most="$2" '{ if (++n <= most || /^@rc /) print key "\\t" $0 } END { if (n > most + 1) print key "\\t@more" }'; }
raw() {
	env -i PATH="\${GIT%/*}:/usr/bin:/bin" LC_ALL=C HOME=/dev/null XDG_CONFIG_HOME=/dev/null \\
		GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_SYSTEM=/dev/null GIT_CONFIG_NOSYSTEM=1 GIT_ATTR_NOSYSTEM=1 \\
		GIT_OPTIONAL_LOCKS=0 GIT_TERMINAL_PROMPT=0 GIT_NO_LAZY_FETCH=1 GIT_ALLOW_PROTOCOL=none \\
		"$GIT" --no-pager -c core.fsmonitor= -c core.hooksPath=/dev/null -c core.untrackedCache=false \\
		-c core.attributesFile=/dev/null -c log.showSignature=false -C "$at" "$@"
}
g() { raw "$@" 2>/dev/null; }
# What there is in folder $1 but the files $2 and the folders $3; a link is neither.
known() {
	if [ ! -e "$1" ] && [ ! -L "$1" ]; then return 0; fi
	if [ -L "$1" ] || [ ! -r "$1" ] || [ ! -x "$1" ]; then line strange "$1"; fi
	for each in "$1"/* "$1"/.[!.]* "$1"/..?*; do
		if [ ! -e "$each" ] && [ ! -L "$each" ]; then continue; fi
		name=\${each##*/}
		case "$name" in *[!A-Za-z0-9_.-]*) name=/ ;; esac
		if [ -L "$each" ]; then :
		elif [ -f "$each" ]; then case " $2 " in *" $name "*) continue ;; esac
		elif [ -d "$each" ]; then case " $3 " in *" $name "*) continue ;; esac
		fi
		line strange "$each"
	done
}
# Any file in folder $1 of refs, but those that $2 lets be.
refs() {
	[ -d "$1" ] || return 0
	found=$(cd -P -- "$1" && find . ! -type d \\( -name '*.lock' -o ! -path "$2/heads/*" ! -path "$2/remotes/*" ! -path "$2/tags/*" ! -path "$2/stash" \\) 2>/dev/null) || line strange "$1"
	[ -z "$found" ] || printf '%s\\n' "$found" | while IFS= read -r each; do line strange "$1/\${each#./}"; done
}
inside() { (cd -P -- "$at" 2>/dev/null && cd -P -- "$(g rev-parse "$1" || echo /dev/null)" 2>/dev/null && pwd -P); }
for dot; do
	at=\${dot%/.git}
	line repo "$at"
	here=$(real "$at")
	top=$(g rev-parse --show-toplevel && printf x)
	own=$(inside --git-dir)
	all=$(inside --git-common-dir)
	filters=$(g config --name-only --get-regexp '^filter[.].*[.](clean|process)$')
	asked=$?
	# An index in two parts: reading it is enough for git to write when it was read.
	if [ -z "$here" ] || [ "$here" != "$top" ] || [ -z "$own" ] || [ -z "$all" ] || [ "$asked" -gt 1 ] || ls "$own"/sharedindex.* >/dev/null 2>&1; then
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
	index=$({
		g ls-files -v --stage
		echo "@rc $?"
	} | awk '/^@rc / { rc = $2 } /^[a-zS] / { hidden = 1 } $2 == "160000" { modules = 1 } END { print rc + 0, hidden + 0, modules + 0 }')
	line index "$index"
	modules=\${index##* }
	if [ -n "$(ls -A "$own/modules" 2>/dev/null)" ]; then modules=1; fi
	if [ -n "$filters" ]; then
		line filters "$filters"
	elif [ "$modules" = 1 ]; then
		# Git would look into each with that one's own configuration.
		line modules ''
	else
		{
			g status --porcelain -z --untracked-files=all --ignored=matching --ignore-submodules=all
			printf '@rc %s\\000' "$?"
		} | lines status 2000
	fi
	if [ -d "$own/rebase-merge" ] || [ -d "$own/rebase-apply" ]; then line rebase ''; fi
	g remote -v | sort -u | while IFS= read -r each; do line remote "$each"; done
	branch=$(g symbolic-ref -q HEAD)
	# On a ref that is no branch, its commit is as loose as on none.
	case "$branch" in refs/heads/*) branch=\${branch#refs/heads/} ;; *) branch= ;; esac
	head=$(g rev-parse -q --verify HEAD)
	# The last three stay there after a rebase, a merge or a fetch that ended. What only they have, only the reflog had.
	each_has='HEAD index COMMIT_EDITMSG FETCH_HEAD ORIG_HEAD REBASE_HEAD'
	if [ "$kind" = worktree ]; then
		known "$own" "$each_has commondir gitdir" 'logs refs modules rebase-merge rebase-apply'
		refs "$own/refs" none
		line branch "$branch"
		if [ -z "$branch" ] && [ -z "$(g for-each-ref --contains "$head" refs/heads)" ]; then line tip "$head"; fi
	fi
	if [ "$kind" = clone ]; then
		# pi-mend: the program that Balancer leaves in what it makes.
		if ls -A "$all/hooks" 2>/dev/null | grep -qv '[.]sample$'; then line hooks ''; fi
		lfs=
		if [ -n "$(ls -A "$all/lfs/objects" 2>/dev/null)" ]; then
			line lfs ''
			lfs=lfs
		fi
		known "$all" "$each_has config description packed-refs shallow pi-mend" "objects refs logs hooks info branches worktrees modules rebase-merge rebase-apply $lfs"
		known "$all/info" 'exclude refs' ''
		if [ -d "$all/branches" ]; then known "$all/branches" '' ''; fi
		known "$all/objects/info" 'alternates commit-graph packs' 'commit-graphs'
		for each in "$all/objects"/* "$all/objects"/.[!.]* "$all/objects"/..?*; do
			if [ ! -e "$each" ] && [ ! -L "$each" ]; then continue; fi
			case "\${each##*/}" in [0-9a-f][0-9a-f] | pack | info) ;; *) line strange "$each" ;; esac
		done
		refs "$all/refs" .
		# Those of all its worktrees, there or not: what one keeps to itself goes with this repo.
		for tree in "$all/worktrees"/* "$all/worktrees"/.[!.]* "$all/worktrees"/..?*; do
			if [ ! -e "$tree" ] && [ ! -L "$tree" ]; then continue; fi
			known "$tree" "$each_has commondir gitdir" 'logs refs'
			refs "$tree/refs" none
		done
		g for-each-ref --format='%(objecttype) %(*objecttype) %(objectname) %(refname)' |
			awk '!(($1 == "commit" || ($1 == "tag" && $2 == "commit")) && $NF ~ "^refs/((heads|remotes|tags)/.|stash$)") { print $NF }' |
			while IFS= read -r each; do line strange "$each"; done
		# One that git can't read is only said aside.
		if [ -n "$(raw for-each-ref 2>&1 >/dev/null)" ]; then line strange refs; fi
		{
			g for-each-ref --format='%(objectname) %(refname)' refs/heads refs/stash
			echo "@rc $?"
		} | while IFS= read -r each; do line ref "$each"; done
		# What was brought from a remote may be nowhere else by now. Of those commits, only the ones no other has behind it.
		shas=$(g for-each-ref --format='%(objectname)' refs/heads refs/remotes | sort -u)
		if [ "$(printf '%s\\n' "$shas" | wc -l)" -gt ${MOST_REFS} ]; then
			line many ''
			line far '@rc 0'
		elif [ -n "$shas" ]; then
			# Split on purpose: a commit each.
			# shellcheck disable=SC2086
			alone=$(g merge-base --independent $shas) || line far failed
			{
				printf '%s\\n' "$alone"
				echo
				g for-each-ref --format='%(objectname) %(refname)' refs/remotes
				echo "@rc $?"
			} | awk '/^@rc / { print "far\\t" $0; next } $0 == "" { told = 1; next } !told { alone[$1] = 1; next } ($1 in alone) && !said[$1]++ { print "far\\t" $0 }'
		else
			line far '@rc 0'
		fi
		{
			g worktree list --porcelain -z
			printf '@rc %s\\000' "$?"
		} | lines worktree 2000
		heads=$(g worktree list --porcelain | sed -n 's/^HEAD \\([0-9a-f]*[1-9a-f][0-9a-f]*\\)$/\\1/p')
		# Split on purpose: a commit each.
		# shellcheck disable=SC2086
		other=$(g rev-list --max-count=1 --tags --not --remotes --branches $heads || echo failed)
		if [ -n "$other" ]; then line other "$other"; fi
	fi
	line done ''
done
exit 0
`;

/** `$1` seconds, `$2` the folder, `$3` its session's id, `$4` the script for repos; the rest: folders to tell the real path of. */
export const LOOK = `
LC_ALL=C; export LC_ALL
unset CDPATH ENV
PATH="$PATH:/usr/sbin:/sbin"
# Never one found from where it stands: that could be the repo's.
GIT=$(command -v git); case "$GIT" in /*) ;; *) GIT=/dev/null/git ;; esac
export PATH GIT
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
	hidden: boolean;
	rebase: boolean;
	modules: boolean;
	/** The filters its configuration has: git would run them to tell what changed, so it wasn't asked. */
	readonly filters: string[];
	/** Hooks of its own. */
	hooks: boolean;
	/** Files that git-lfs keeps apart: GitHub may have what names them, and not them. */
	lfs: boolean;
	stash: boolean;
	/** What git keeps there that isn't known to be harmless: refs by their name, files and folders by their path. */
	readonly strange: string[];
	/** Commits only a tag has. */
	other: boolean;
	branch: string;
	readonly remotes: { readonly name: string; readonly url: string }[];
	/** What must be somewhere else: a branch's commit, or that of a loose HEAD (`branch` is `""`). */
	readonly tips: { readonly sha: string; readonly branch: string }[];
	/**
	 * What was brought from its remotes and none of `tips`, nor another of these, has behind it: a branch there may have
	 * been deleted or written over since.
	 */
	readonly far: { readonly sha: string; readonly ref: string }[];
	/** It has too many branches to go over. */
	many: boolean;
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
				...{
					at: value,
					kind: "unreadable",
					changed: [],
					ignored: [],
					hidden: false,
					rebase: false,
					modules: false,
				},
				...{
					filters: [],
					hooks: false,
					lfs: false,
					stash: false,
					other: false,
					branch: "",
					remotes: [],
					tips: [],
					far: [],
					strange: [],
					many: false,
					outside: [],
				},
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
const parts = new WeakMap<
	Repo,
	{ index?: string; status?: string; refs?: string; far?: string; worktrees?: string; readonly blocks: string[][] }
>();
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
	} else if (key === "index") {
		const [index, hidden] = value.split(" ");
		rest.index = index!;
		repo.hidden = hidden === "1";
	} else if (key === "filters") repo.filters.push(...value.split("\n"));
	else if (key === "hooks") repo.hooks = true;
	else if (key === "lfs") repo.lfs = true;
	else if (key === "rebase") repo.rebase = true;
	else if (key === "modules") repo.modules = true;
	else if (key === "other") repo.other = true;
	else if (key === "branch") repo.branch = value;
	else if (key === "remote") {
		const [name = "", url = ""] = value.replace(/ \((fetch|push)\)$/, "").split("\t");
		if (!repo.remotes.some((each) => each.name === name && each.url === url)) repo.remotes.push({ name, url });
	} else if (key === "tip") repo.tips.push({ sha: value, branch: "" });
	else if (key === "strange") repo.strange.push(value);
	else if (key === "many") repo.many = true;
	else if (key === "far") {
		if (rc !== undefined) rest.far ??= rc;
		else if (value === "failed") rest.far = value;
		else repo.far.push({ sha: value.split(" ")[0]!, ref: value.slice(value.indexOf(" refs/remotes/") + 14) });
	} else if (key === "ref") {
		const [, sha = "", ref = ""] = /^(\S*) (.*)$/.exec(value) ?? [];
		if (rc !== undefined) rest.refs = rc;
		else if (ref === "refs/stash") repo.stash = true;
		else repo.tips.push({ sha, branch: ref.replace(/^refs\/heads\//, "") });
	} else if (key === "worktree") {
		if (rc !== undefined) rest.worktrees ??= rc;
		else if (value === "@more") rest.worktrees = value;
		else if (value === "") rest.blocks.push([]);
		else rest.blocks.at(-1)!.push(value);
	}
}

/** Reads its worktrees; one of which a part is missing can't be told about. */
function settle(repo: Repo, folder: string): void {
	const { index, status, refs, far, worktrees, blocks } = partsOf(repo);
	const { kind, tips } = repo;
	if (kind === "unreadable") return;
	const asked = status === "0" || repo.filters.length > 0 || repo.modules;
	const whole = kind !== "clone" || (refs === "0" && far === "0" && worktrees === "0");
	const known = index === "0" && asked && whole && [...tips, ...repo.far].every(({ sha }) => SHA.test(sha));
	if (!known) repo.kind = "unreadable";
	for (const lines of blocks) {
		const head = lines.find((line) => line.startsWith("HEAD "))?.slice(5) ?? "";
		if (lines.includes("detached") && !tips.some(({ sha }) => sha === head)) tips.push({ sha: head, branch: "" });
		const on = lines.find((line) => line.startsWith("branch "))?.slice(7);
		if (on !== undefined && !on.startsWith("refs/heads/") && /[1-9a-f]/.test(head))
			tips.push({ sha: head, branch: "" });
		const path = lines[0]?.replace(/^worktree /, "");
		if (path === undefined || lines.some((line) => line.startsWith("prunable"))) continue;
		if (path !== folder && !path.startsWith(`${folder}/`)) repo.outside.push(path);
	}
}
