// What runs on a machine to make a session's worktree (`trees.ts`): scripts of POSIX sh, for macOS and Linux. They
// can be run again after a cut anywhere in them. They answer lines of `@name`, a tab and a value; `@no`: why not.
//
// The clone behind the worktrees is theirs alone, at `<root>/<owner>/<name>.git`. Nothing else is written but the
// session's folder: no clone of a person's, nor their git's settings, whose credentials are used as they are. A
// worktree is made beside and moved in whole, so what an agent finds in its folder is all of it or nothing.

/** The text as written, but for the backslash that keeps the shell's braces from being the template's. */
const sh = (text: TemplateStringsArray, ...values: readonly string[]) =>
	String.raw(text, ...values).replaceAll("\\${", "${");

const BASICS = sh`LC_ALL=C; export LC_ALL
PATH="$PATH:/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin"; export PATH
unset CDPATH GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_COMMON_DIR GIT_OBJECT_DIRECTORY SSH_ASKPASS
tab=$(printf '\t')
tell() { printf '@%s\t%s\n' "$1" "$2"; }
no() { tell no "$1"; exit 0; }
at=$(command -v git)
# Every git here is this one: it runs no hook nor watcher of a person's.
git() {
	command git -c gc.auto=0 -c maintenance.auto=false -c core.hooksPath=/dev/null -c core.fsmonitor=false \
		-c http.lowSpeedLimit=1000 -c http.lowSpeedTime=30 "$@"
}
# In the clone behind, named: git never looks for another in the folders above.
b() { git --git-dir="$base" "$@"; }
# A worktree still beside, that nobody was told of, and the branch its try made for it. The branch stays if anybody is on
# it or it moved. What git won't remove was cut before it was a worktree.
drop() {
	case "$1" in */.ram4.balancer/*.[0-9]*) ;; *) return 0 ;; esac
	own="$base/worktrees/\${1##*/}"
	was=$(sed -n 's#^ref: refs/heads/##p' "$own/HEAD" 2>/dev/null)
	from=$(cat "$own/pi-start" 2>/dev/null)
	b worktree remove --force --force "$1" >/dev/null 2>&1
	if [ -d "$1" ] && [ ! -L "$1" ]; then
		rm -r -- "$1" 2>/dev/null
		[ -e "$1" ] || [ ! -d "$own" ] || rm -r -- "$own" 2>/dev/null
	fi
	[ ! -e "$1" ] && [ ! -e "$own" ] && [ -n "$was" ] && [ -n "$from" ] || return 0
	b worktree list --porcelain | grep -qxF "branch refs/heads/$was" ||
		b update-ref -d "refs/heads/$was" "$from" 2>/dev/null
}
# What the tries of the session $1 left beside.
clean() { for old in "$1".[0-9]*; do [ ! -d "$old" ] || drop "$old"; done; }
`;

const COMMON = sh`${BASICS}
# On a Mac without the developer tools, /usr/bin/git opens a window that offers them.
[ -n "$at" ] || no "git is not installed there"
[ "$(uname -s)" != Darwin ] || [ "$at" != /usr/bin/git ] || xcode-select -p >/dev/null 2>&1 ||
	no "git is not installed there"
# It asks nobody and runs no hook of a person's; a link gone dead ends by itself.
GIT_TERMINAL_PROMPT=0; GCM_INTERACTIVE=never; export GIT_TERMINAL_PROMPT GCM_INTERACTIVE
GIT_SSH_COMMAND="\${GIT_SSH_COMMAND:-$(git config --get core.sshCommand || echo ssh)} -o BatchMode=yes -o ConnectTimeout=15 -o ServerAliveInterval=15"
export GIT_SSH_COMMAND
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
 * In a script that has `folder`, `base` and `behind`: what the folder holds, read there and nowhere else. Every end of
 * a try goes by it, so nothing is said of a folder nobody looked at.
 */
const REPORT = sh`
# A worktree of the clone; or one that the Jaula gave a git of its own, that reads the clone's objects.
mine() {
	[ "$(cd "$folder" && cd "$(git rev-parse --git-common-dir 2>/dev/null)" && pwd -P)" != "$behind" ] || return 0
	[ -d "$folder/.git" ] && [ ! -L "$folder/.git" ] && [ -f "$folder/.git/objects/info/alternates" ] || return 1
	objects=$(cd "$behind/objects" && pwd -P) || return 1
	while IFS= read -r each; do
		[ -z "$each" ] || [ "$(cd "$folder/.git/objects" && cd "$each" 2>/dev/null && pwd -P)" != "$objects" ] || return 0
	done <"$folder/.git/objects/info/alternates"
	return 1
}
# A try is putting its worktree in place, or was cut as it did: that takes a moment.
settle() {
	left=5
	while [ -e "$sign.end" ] && [ ! -e "$folder/.git" ] && [ "$left" -gt 0 ]; do sleep 1; left=$((left - 1)); done
}
report() {
	head=$(git -C "$folder" rev-parse -q --verify 'HEAD^{commit}' 2>/dev/null) || no "the worktree in its folder can't be read"
	real=$(cd "$folder" && pwd -P) || no "its folder can't be read"
	# One cut as it was moved is still noted by its place before.
	[ -d "$folder/.git" ] || b worktree repair "$folder" >/dev/null 2>&1
	main=$(b symbolic-ref -q --short refs/remotes/origin/HEAD)
	tell is worktree
	tell folder "$real"
	tell base "$behind"
	tell commit "$head"
	tell branch "$(git -C "$folder" symbolic-ref -q --short HEAD)"
	tell main "\${main#origin/}"
}
`;

/**
 * Brings the clone behind up to date; one at a time for each. `root repo branch commit pr`, the last three may be empty.
 * Answers `@start`, the commit the worktree is to be at; `@main`, the main branch; `@tip`, the newest of the pull
 * request; and `@taken`, each branch on GitHub whose name starts as `branch`.
 */
export const FETCH = sh`${COMMON}
root=$1 repo=$2 branch=$3 commit=$4 pr=$5
base="$root/$repo.git"
mkdir -p "$base" 2>/dev/null || no "its folder for clones, $root, can't be written there"
# What a fetch that was killed left: an hour old and open in no program. Where that can't be told, a day old.
objects=$(cd "$base/objects" 2>/dev/null && pwd -P)
if [ -n "$objects" ]; then
	age=1440 open=''
	if [ -d /proc/self/fd ]; then age=60 open=$(ls -l /proc/[0-9]*/fd 2>/dev/null)
	elif command -v lsof >/dev/null; then age=60; fi
	find "$objects" -maxdepth 2 -type f -name 'tmp_*' -mmin +$age 2>/dev/null | while IFS= read -r old; do
		if [ -d /proc/self/fd ]; then case "$open" in *" -> $old"*) continue ;; esac
		elif [ "$age" = 60 ] && lsof -- "$old" >/dev/null 2>&1; then continue; fi
		rm -f -- "$old"
	done
fi
has=$(room "$base")
[ "$has" -ge "$LEAVES" ] || no "only $has MB of disk are free there"
# One cut as it began may have its first file empty, and git takes it for none of its own.
[ ! -e "$base/HEAD" ] || [ -s "$base/HEAD" ] || echo 'ref: refs/heads/main' >"$base/HEAD"
[ "$(b rev-parse --is-bare-repository 2>/dev/null)" = true ] ||
	said=$(git init -q --bare --template= "$base" 2>&1) || no "$(because "$said")"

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
	tell tip "$start"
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
 * Makes the worktree beside, on its branch, and moves it into the session's empty folder: that is the last it does, so
 * one going on late changes nothing in a folder that has something. `root repo folder making start branch`, then the
 * branches taken on GitHub; `making` is `sign`, `.` and the number of the try, on the
 * disk of the folder: moving is then one step; `branch` empty: none. Answers as `LOOK` does
 * of a worktree. When this very try put it there, also `@made`, and a `@note` for each thing that isn't in it: `lfs`,
 * `submodules`, `branch`.
 */
export const ADD = sh`${COMMON}${REPORT}
root=$1 repo=$2 folder=$3 making=$4 start=$5 branch=$6
shift 6
base="$root/$repo.git"
behind=$(cd "$base" && pwd -P) || no "its clone is gone"
sign="\${making%.*}"
# Gone: it was cut in the middle of the move.
[ -d "$folder" ] || mkdir "$folder" 2>/dev/null || no "its folder is gone"
made='' notes=''
if [ -e "$folder/.git" ]; then
	mine || no "its folder already holds another repository"
else
	[ ! -e "$sign.over" ] || no "it was given up"
	inside=$(ls -A "$folder" 2>/dev/null) || no "its folder can't be read"
	[ -z "$inside" ] || no "something else was put in its folder first"
	needs=$(b ls-tree -r -l "$start" | awk '{ sum += $4 } END { print int(sum / 1048576) + 1 }')
	has=$(room "$folder")
	[ "$has" -ge "$((needs + LEAVES))" ] || no "only $has MB of disk are free there, and its files take $needs"
	mkdir -p "\${making%/*}" 2>/dev/null || no "the folder of its folder can't be written there"
	# What the tries before this one left, and those of sessions given up on, whose mark goes after a day.
	clean "$sign"
	for over in "\${sign%/*}"/*.over; do
		for old in "\${over%.over}".[0-9]*; do [ ! -d "$base/worktrees/\${old##*/}" ] || drop "$old"; done
		rmdir "\${over%.over}.end" 2>/dev/null
		[ -z "$(find "$over" -prune -type d -mmin +1440 2>/dev/null)" ] || rmdir "$over" 2>/dev/null
	done
	# LFS files come after, on their own: one that can't be brought leaves no worktree half made.
	if ! said=$(b -c filter.lfs.smudge= -c filter.lfs.process= -c filter.lfs.required=false \
		worktree add --detach "$making" "$start" 2>&1); then
		drop "$making"
		no "$(because "$said")"
	fi
	if b grep -q filter=lfs "$start" -- '*.gitattributes'; then
		git config --get filter.lfs.process >/dev/null && command -v git-lfs >/dev/null &&
			git -C "$making" lfs pull >/dev/null 2>&1 || notes=lfs
	fi
	[ ! -e "$making/.gitmodules" ] || notes="$notes submodules"
	# On its branch before there is one: whoever finds it cut knows whose it was, and nobody takes it for one left.
	own="$base/worktrees/\${making##*/}"
	echo "$start" >"$own/pi-start"
	on='' number=1 try=$branch
	while [ -n "$branch" ] && [ -z "$on" ] && [ "$number" -le 100 ]; do
		taken=''
		for each in "$@"; do [ "$each" != "$try" ] || taken=yes; done
		if [ -z "$taken" ] && ! b show-ref -q --verify "refs/heads/$try"; then
			git -C "$making" symbolic-ref HEAD "refs/heads/$try" 2>/dev/null || break
			# Only if it isn't there: of two at once, one makes it.
			if b update-ref "refs/heads/$try" "$start" '' 2>/dev/null; then
				on=$try
				break
			fi
			b show-ref -q --verify "refs/heads/$try" || break
		fi
		number=$((number + 1))
		try=$branch-$number
	done
	[ -n "$on" ] || git -C "$making" update-ref --no-deref HEAD "$start"
	[ -z "$branch" ] || [ -n "$on" ] || notes="$notes branch"
	# It says it is about to, and then looks whether it was given up; who gives it up says so, and then looks for this.
	if ! mkdir "$sign.end" 2>/dev/null; then settle; [ -d "$sign.end" ] || mkdir "$sign.end" 2>/dev/null; fi
	if [ -e "$sign.over" ]; then
		drop "$making"
		rmdir "$sign.end" 2>/dev/null
		no "it was given up"
	elif ! rmdir "$folder" 2>/dev/null; then
		drop "$making"
		rmdir "$sign.end" 2>/dev/null
		[ -e "$folder/.git" ] && mine || no "something else was put in its folder first"
	elif ! said=$(b worktree move "$making" "$folder" 2>&1); then
		mkdir "$folder" 2>/dev/null
		drop "$making"
		rmdir "$sign.end" 2>/dev/null
		no "$(because "$said")"
	else
		made=yes
		rmdir "$sign.end" 2>/dev/null
	fi
fi
report
if [ -n "$made" ]; then
	tell made yes
	for each in $notes; do tell note "$each"; done
fi
`;

/**
 * Looks at a session's folder once no more is tried. `root repo folder sign`, and `close` where a try may still be
 * running there, its link cut: it is kept from putting its worktree there after this. Answers `@is`: `empty`, `other`
 * (something, but no worktree of the clone) or `worktree`, and of that what it is: `@folder`, `@base`, `@commit`,
 * `@branch` (empty for none) and `@main`.
 */
export const LOOK = sh`${BASICS}
root=$1 repo=$2 folder=$3 sign=$4 close=$5
base="$root/$repo.git"
[ -d "$folder" ] || mkdir "$folder" 2>/dev/null || no "its folder is gone"
if [ -n "$close" ] && [ -d "$base" ]; then
	mkdir -p "$sign.over" 2>/dev/null || no "the folder of its folder can't be written there"
	left=5
	while [ -e "$sign.end" ] && [ ! -e "$folder/.git" ] && [ "$left" -gt 0 ]; do sleep 1; left=$((left - 1)); done
	[ -z "$at" ] || clean "$sign"
	rmdir "$sign.end" 2>/dev/null
fi
inside=$(ls -A "$folder" 2>/dev/null) || no "its folder can't be read"
if [ -z "$inside" ]; then tell is empty; exit 0; fi
# The Jaula is giving it a git of its own.
[ -e "$folder/.git" ] || [ ! -e "$folder/.git.jaula" ] || no "its git is being changed"
if [ ! -e "$folder/.git" ] || [ ! -d "$base" ]; then tell is other; exit 0; fi
${COMMON}${REPORT}
behind=$(cd "$base" && pwd -P) || no "its clone can't be read"
mine || { tell is other; exit 0; }
report
`;
