// What runs on a machine to make a session's worktree (`trees.ts`): two scripts of POSIX sh, for macOS and Linux. Both
// can be run again after a cut anywhere in them. They answer lines of `@name`, a tab and a value; `@no`: why not.
//
// The clone behind the worktrees is theirs alone, at `<root>/<owner>/<name>.git`. Nothing else is written but the
// session's folder: no clone of a person's, nor their git's settings, whose credentials are used as they are. A
// worktree is made beside and moved in whole, so what an agent finds in its folder is all of it or nothing.

/** The text as written, but for the backslash that keeps the shell's braces from being the template's. */
const sh = (text: TemplateStringsArray, ...values: readonly string[]) =>
	String.raw(text, ...values).replaceAll("\\${", "${");

const COMMON = sh`LC_ALL=C; export LC_ALL
PATH="$PATH:/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin"; export PATH
unset CDPATH GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_COMMON_DIR GIT_OBJECT_DIRECTORY SSH_ASKPASS
tab=$(printf '\t')
tell() { printf '@%s\t%s\n' "$1" "$2"; }
no() { tell no "$1"; exit 0; }
# On a Mac without the developer tools, /usr/bin/git opens a window that offers them.
at=$(command -v git) || no "git is not installed there"
[ "$(uname -s)" != Darwin ] || [ "$at" != /usr/bin/git ] || xcode-select -p >/dev/null 2>&1 ||
	no "git is not installed there"
# It asks nobody and runs no hook of a person's; a link gone dead ends by itself.
GIT_TERMINAL_PROMPT=0; GCM_INTERACTIVE=never; export GIT_TERMINAL_PROMPT GCM_INTERACTIVE
GIT_SSH_COMMAND="\${GIT_SSH_COMMAND:-$(git config --get core.sshCommand || echo ssh)} -o BatchMode=yes -o ConnectTimeout=15 -o ServerAliveInterval=15"
export GIT_SSH_COMMAND
g() {
	git -c gc.auto=0 -c maintenance.auto=false -c core.hooksPath=/dev/null -c http.lowSpeedLimit=1000 \
		-c http.lowSpeedTime=30 "$@"
}
# In the clone behind, named: git never looks for another in the folders above.
b() { g --git-dir="$base" "$@"; }
# Why git failed, in words; what it said may hold a credential in an address.
because() {
	line=$(printf '%s\n' "$1" | grep -E '^(fatal|error|ERROR|ssh|git@[^ ]*): ' | tail -1)
	[ -n "$line" ] || line=$(printf '%s\n' "$1" | tail -1)
	line=$(printf '%s' "$line" | sed 's#://[^/@ ]*@#://#g' | tr -d '\000-\037' | cut -c1-200)
	case "$1" in
	*"No space left"* | *"Disk quota exceeded"*) echo "there is no disk space left there" ;;
	*"ould not resolve"* | *"ailed to connect"* | *"ould not connect"* | *"ouldn't connect"* | *"timed out"* | \
		*"nreachable"* | *"onnection refused"* | *"onnection reset"* | *"too slow"*)
		echo "GitHub can't be reached from there ($line)" ;;
	*"not found"* | *"ermission denied"* | *"uthentication failed"* | *"could not read "* | *"access rights"* | \
		*"Host key verification"* | *"does not exist"* | *"does not appear to be a git repository"* | \
		*"error: 401"* | *"error: 403"*)
		echo "that machine's git may not read $repo, or it isn't there ($line)" ;;
	*) echo "git said: $line" ;;
	esac
}
# Megabytes free where the folder $1 is, and how many are always left.
room() { df -Pk "$1" | awk 'NR > 1 { at = int($4 / 1024) } END { print at }'; }
LEAVES=1024
`;

/**
 * Brings the clone behind up to date; one at a time for each. `root repo branch commit pr`, the last three may be empty.
 * Answers `@start`, the commit the worktree is to be at; `@main`, the main branch; and `@taken`, each branch on GitHub
 * whose name starts as `branch`.
 */
export const FETCH = sh`${COMMON}
root=$1 repo=$2 branch=$3 commit=$4 pr=$5
base="$root/$repo.git"
mkdir -p "$base" 2>/dev/null || no "its folder for clones, $root, can't be written there"
has=$(room "$base")
[ "$has" -ge "$LEAVES" ] || no "only $has MB of disk are free there"
# One cut as it began may have its first file empty, and git takes it for none of its own.
[ ! -e "$base/HEAD" ] || [ -s "$base/HEAD" ] || echo 'ref: refs/heads/main' >"$base/HEAD"
[ "$(b rev-parse --is-bare-repository 2>/dev/null)" = true ] ||
	said=$(g init -q --bare --template= "$base" 2>&1) || no "$(because "$said")"

https="https://github.com/$repo.git" ssh="git@github.com:$repo.git"
known=$(b config --local --get remote.origin.url)
# The way it went last, then the other. The first time, what this machine has: whether git holds a password is all that
# is seen of it.
if [ "$known" = "$https" ]; then ways="$https $ssh"
elif [ "$known" = "$ssh" ]; then ways="$ssh $https"
elif printf 'protocol=https\nhost=github.com\n\n' | git credential fill 2>/dev/null | grep -q '^password=.'; then
	ways="$https $ssh"
else ways="$ssh $https"; fi
found='' first=''
for url in $ways; do
	if said=$(b ls-remote --symref "$url" HEAD "refs/heads/\${branch:-HEAD}*" 2>&1); then found=$url; break; fi
	[ -n "$first" ] || first=$said
done
[ -n "$found" ] || no "$(because "$first")"
if [ "$found" != "$known" ]; then
	b config --local remote.origin.fetch '+refs/heads/*:refs/remotes/origin/*' &&
		b config --local remote.origin.url "$found" ||
		no "its clone there can't be written"
fi
main=$(printf '%s\n' "$said" | sed -n "s#^ref: refs/heads/\(.*\)$tab"'HEAD$#\1#p' | head -1)
start=$(printf '%s\n' "$said" | sed -n "s#^\([0-9a-f]*\)$tab"'HEAD$#\1#p' | head -1)
[ -n "$main" ] && [ -n "$start" ] || no "$repo has no commits yet"
[ -z "$branch" ] || printf '%s\n' "$said" | sed -n "s#^[0-9a-f]*$tab"'refs/heads/#@taken'"$tab#p"

# An agent's own fetch in a worktree may hold the same reference for a moment.
bring() {
	for try in 1 2 3 4; do
		said=$(b fetch -q origin "$@" 2>&1) && return 0
		case "$said" in *"cannot lock ref"* | *".lock"*) sleep 1 ;; *) return 1 ;; esac
	done
	return 1
}
[ "$(b rev-parse -q --verify "refs/remotes/origin/$main^{commit}")" = "$start" ] ||
	bring "+refs/heads/$main:refs/remotes/origin/$main" || no "$(because "$said")"
start=$(b rev-parse -q --verify "refs/remotes/origin/$main^{commit}") || no "git left no $main in its clone"
b symbolic-ref refs/remotes/origin/HEAD "refs/remotes/origin/$main"
if [ -n "$pr" ]; then
	bring "+refs/pull/$pr/head:refs/pi/pull/$pr" || no "the pull request $pr of $repo can't be brought"
	start=$(b rev-parse -q --verify "refs/pi/pull/$pr^{commit}")
fi
if [ -n "$commit" ]; then
	b cat-file -e "$commit^{commit}" 2>/dev/null || bring "$commit" ||
		no "the commit $commit isn't in $repo; it is asked for by its 40 characters"
	start=$(b rev-parse -q --verify "$commit^{commit}") || no "$commit is no commit of $repo"
fi
tell start "$start"
tell main "$main"
`;

/**
 * Makes the worktree and moves it into the session's empty folder. `root repo folder making start branch`, then the
 * branches taken on GitHub; `making` ends in `.` and the number of the try; `branch` empty: none. Answers `@folder` and
 * `@base`, their real paths; `@commit`; `@branch`, empty for none; and a `@note` for each thing that isn't in it.
 */
export const ADD = sh`${COMMON}
root=$1 repo=$2 folder=$3 making=$4 start=$5 branch=$6
shift 6
base="$root/$repo.git"
behind=$(cd "$base" && pwd -P) || no "its clone is gone"
mine() { [ "$(cd "$folder" && cd "$(git rev-parse --git-common-dir 2>/dev/null)" && pwd -P)" = "$behind" ]; }
drop() { b worktree remove --force --force "$1" >/dev/null 2>&1; }
# Gone: it was cut in the middle of the move.
[ -d "$folder" ] || mkdir "$folder" 2>/dev/null || no "its folder is gone"
if [ -e "$folder/.git" ]; then
	mine || no "its folder already holds another repository"
else
	[ -z "$(ls -A "$folder")" ] || no "its folder is no longer empty"
	needs=$(b ls-tree -r -l "$start" | awk '{ sum += $4 } END { print int(sum / 1048576) + 1 }')
	has=$(room "$folder")
	[ "$has" -ge "$((needs + LEAVES))" ] || no "only $has MB of disk are free there, and its files take $needs"
	mkdir -p "\${making%/*}" 2>/dev/null || no "its folder for clones, $root, can't be written there"
	# What the tries before this one left.
	for old in "\${making%.*}".*; do [ ! -e "$old" ] || drop "$old"; done
	# LFS files come after, on their own: one that can't be brought leaves no worktree half made.
	if ! said=$(b -c filter.lfs.smudge= -c filter.lfs.process= -c filter.lfs.required=false \
		worktree add --detach "$making" "$start" 2>&1); then
		drop "$making"
		no "$(because "$said")"
	fi
	if b grep -q filter=lfs "$start" -- '*.gitattributes'; then
		git config --get filter.lfs.process >/dev/null && command -v git-lfs >/dev/null &&
			g -C "$making" lfs pull >/dev/null 2>&1 || : >"$(git -C "$making" rev-parse --git-dir)/pi-no-lfs"
	fi
	if ! rmdir "$folder" 2>/dev/null; then
		drop "$making"
		[ -e "$folder/.git" ] && mine || no "its folder is no longer empty"
	elif ! said=$(b worktree move "$making" "$folder" 2>&1); then
		mkdir "$folder" 2>/dev/null
		drop "$making"
		no "$(because "$said")"
	fi
fi
on=$(git -C "$folder" symbolic-ref -q --short HEAD)
if [ -n "$branch" ] && [ -z "$on" ]; then
	number=1 try=$branch
	while [ "$number" -le 100 ]; do
		taken=''
		for each in "$@"; do [ "$each" != "$try" ] || taken=yes; done
		if [ -z "$taken" ] && ! b show-ref -q --verify "refs/heads/$try"; then
			if g -C "$folder" checkout -q -b "$try" 2>/dev/null; then on=$try; break; fi
			# Unless another session made it this moment, no name will do.
			b show-ref -q --verify "refs/heads/$try" || break
		fi
		number=$((number + 1))
		try=$branch-$number
	done
	[ -n "$on" ] || tell note branch
fi
tell folder "$(cd "$folder" && pwd -P)"
tell base "$behind"
tell commit "$start"
tell branch "$on"
[ ! -e "$(git -C "$folder" rev-parse --git-dir)/pi-no-lfs" ] || tell note lfs
[ ! -e "$folder/.gitmodules" ] || tell note submodules
`;
