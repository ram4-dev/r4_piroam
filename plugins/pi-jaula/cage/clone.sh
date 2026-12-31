# Run by a session's agent, in a folder whose git is outside of its cage and so only to read: makes `clon` there, a folder
# with a git of its own and everything as it is now. The branch and every other, the commits, the stashes, the settings,
# what is staged, changed, new and ignored, a merge halfway, a sparse checkout and the submodules. It writes only in `clon`:
# whatever fails, the folder and its repository are as they were, and no clone is left.
set -eu
clone=$PWD/clon new=$PWD/clon.nuevo
# Ours, by the mark in it, or empty as one that was cut at its first step. A folder that is closed to writing goes too.
clean() {
	[ -e "$new" ] || [ -L "$new" ] || return 0
	[ -e "$new/.git/half" ] || { rmdir -- "$new" 2>/dev/null; return; }
	chmod -R u+rwX -- "$new"; rm -rf -- "$new"
}
no() { trap - EXIT HUP INT TERM; clean || :; echo "No clone was made, and nothing here changed: $1" >&2; exit 1; }
[ ! -e "$clone" ] && [ ! -L "$clone" ] || no "there is a \`clon\` here already. Go on in it, or give it another name first."
clean || { echo "No clone was made, and nothing here changed: there is a \`clon.nuevo\` here that this didn't make. Give it another name first." >&2; exit 1; }
trap 'no "the step before failed; what it said is above."' EXIT
trap 'no "it was cut. Run it again."' HUP INT TERM
export GIT_OPTIONAL_LOCKS=0
tab=$(printf '\t')
git=$(git rev-parse --path-format=absolute --git-common-dir)
own=$(git rev-parse --absolute-git-dir)
top=$(git rev-parse --show-toplevel)
prefix=$(git rev-parse --show-prefix)
# What is written from where it lies would mean something else in another place.
! git config --local -z --get-regexp '^include' | tr '\0\n' '\n\t' | grep -Eq "^[^$tab]*$tab[^/~]" ||
	no "the repository's settings include a file by a path that isn't whole (include.path). Ask a person to open the repository, or to write that path whole."
[ ! -f "$git/objects/info/alternates" ] || ! grep -Eq '^[^/#]' "$git/objects/info/alternates" ||
	no "the repository borrows objects by a path that isn't whole (objects/info/alternates). Ask a person to open the repository."
# How it is, in words, to compare; and the submodules that are here, by folder.
state() {
	git -C "$1" status --porcelain=v2 --branch --untracked-files=all --ignore-submodules=none -- . ":(exclude,top)${prefix}clon" ":(exclude,top)${prefix}clon.nuevo"
	git -C "$1" for-each-ref; git -C "$1" stash list; git -C "$1" ls-files -v
}
was=$(state "$top")
subs=$(git -C "$top" submodule foreach --quiet --recursive 'pwd -P') ||
	no "git can't tell its submodules, as it says above: one was added without its line in .gitmodules. Ask a person to open the repository."

to=$new/.git
mkdir -p "$to"; : >"$to/half"
# The names first and the objects last: what is committed there meanwhile is in one more object, and in no name without it.
for p in HEAD config packed-refs shallow description refs logs reftable info hooks lfs objects; do
	[ ! -e "$git/$p" ] || cp -a -- "$git/$p" "$to/$p"
done
if [ "$own" != "$git" ]; then
	# Those were of another folder.
	rm -rf -- "$to/logs/HEAD" "$to/refs/bisect" "$to/refs/worktree" "$to/refs/rewritten" "$to/info/sparse-checkout"
	mkdir -p "$to/refs" "$to/logs" "$to/info"
fi
for p in "$own"/*; do
	n=${p##*/}
	case $n in commondir | gitdir | locked | worktrees | *.lock | *.pid | config | packed-refs | shallow | description | hooks | lfs | objects) ;;
	refs | logs | info) cp -a -- "$p/." "$to/$n/" ;;
	reftable) ;;
	*) cp -a -- "$p" "$to/$n" ;; esac
done
for f in config config.worktree; do
	[ ! -f "$to/$f" ] || for p in core.worktree core.bare extensions.refstorage; do
		[ "$p" = extensions.refstorage ] && [ -d "$to/reftable" ] || git config -f "$to/$f" --unset-all "$p" || [ $? = 5 ]
	done
done
git config -f "$to/config" core.bare false
if [ -d "$to/reftable" ]; then
	# There the branch it is on is kept in a table.
	if branch=$(git symbolic-ref -q HEAD); then git --git-dir="$to" symbolic-ref HEAD "$branch"
	else git --git-dir="$to" update-ref --no-deref HEAD "$(git rev-parse HEAD)"; fi
fi
{
	tar -C "$top" --format=posix --anchored --no-wildcards --exclude=./.git --exclude="./${prefix}clon" --exclude="./${prefix}clon.nuevo" -cf - . ||
		: >"$to/failed"
} | tar -C "$new" -xpf -
[ ! -e "$to/failed" ]
# A submodule's git was with the repository's: it is copied with it, and each is told where the other is now.
IFS='
'
for sub in $subs; do
	from=$(git -C "$sub" rev-parse --absolute-git-dir) here=${sub#"$top"/}
	case $from in
		"$sub"/*) continue ;;
		"$own/modules"/*) at=${from#"$own"/} ;;
		*) no "the submodule $here keeps its git in $from, which this can't bring. Ask a person to open the repository." ;;
	esac
	# From one to the other, so that the clone may be moved or given another name.
	printf 'gitdir: %s\n' "$(realpath --relative-to="$new/$here" "$to/$at")" >"$new/$here/.git"
	git config -f "$to/$at/config" core.worktree "$(realpath --relative-to="$to/$at" "$new/$here")"
done
unset IFS
is=$(state "$new")
[ "$is" = "$was" ] || { printf '%s\n' "$was" >/tmp/clon-was; printf '%s\n' "$is" >/tmp/clon-is; no "it didn't come out the same: compare /tmp/clon-was and /tmp/clon-is. If somebody was at work in the repository, run this again; else ask a person to open it."; }
rm -f -- "$to/half"
trap - EXIT HUP INT TERM
mv -T -- "$new" "$clone"
echo "Made: go on in $clone, and commit and push from there. This folder stays as it was, and is not looked at any more."
