// The program that each session's repository has in its `.git` (`pi-mend`), for when the clone whose objects it reads is
// damaged or gone: it brings the whole history from GitHub, and the folder reads the clone no more. POSIX sh, for macOS
// and Linux, with any git that the clones work with.
//
// Everything is brought and checked beside, in `.git/pi-mend.d`, where the session's own objects are seen without the
// clone's. Until that is whole nothing else is written, so a failure leaves the folder as it was. Then it goes in: the
// packs, the references to GitHub that would point at nothing, and last, in one step, `alternates` goes out. Cut
// anywhere, run again it begins anew or ends.

export const OWN = String.raw`#!/bin/sh
# Gives this repository all of its history, from GitHub, so that it no longer reads the clone it was made from.
# Run it with: sh .git/pi-mend
set -u
LC_ALL=C GIT_TERMINAL_PROMPT=0; export LC_ALL GIT_TERMINAL_PROMPT
unset CDPATH GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_COMMON_DIR GIT_OBJECT_DIRECTORY GIT_ALTERNATE_OBJECT_DIRECTORIES
own=$(cd "$(dirname "$0")" && pwd -P) || exit 1
[ -f "$own/HEAD" ] && [ -d "$own/objects" ] || { echo "This is not in a repository's .git: nothing was done."; exit 1; }
side=$own/pi-mend.d new=$own/pi-mend.d/new view=$own/pi-mend.d/view links=$own/objects/info/alternates
in_() { at=$1; shift; git --git-dir="$at" -c core.hooksPath=/dev/null -c gc.auto=0 -c maintenance.auto=false "$@"; }
tell="Tell your collie, or the person, what this says."
clear_() { [ ! -d "$side" ] || rm -r -- "$side"; }
no() { clear_; echo "Nothing was changed. $1 $tell"; exit 1; }
# What the session has: where it is, its branches and its stashes.
theirs() {
	in_ "$own" rev-parse -q --verify HEAD
	in_ "$own" for-each-ref --format='%(objectname)' refs/heads refs/stash
	[ ! -f "$own/logs/refs/stash" ] || cut -d' ' -f2 "$own/logs/refs/stash"
}
# Whether all that the commits of $1 need is in the repository $2: else what is missing, by its number.
lacks() {
	rm -f -- "$2/packed-refs"
	sort -u "$1" | grep -E '^[0-9a-f]{40}$' | grep -v '^0*$' | awk '{ print $1 " refs/pi/" NR }' >"$side/refs"
	mv -- "$side/refs" "$2/packed-refs"
	in_ "$2" fsck --connectivity-only --no-dangling --no-reflogs --no-progress >"$side/said" 2>&1
	sed -n -e 's/^missing [a-z]* \([0-9a-f]\{40\}\).*/\1/p' -e 's/.*invalid sha1 pointer \([0-9a-f]\{40\}\).*/\1/p' "$side/said" | sort -u
}
ended() {
	theirs >"$side/tips" 2>/dev/null
	mkdir -p "$side/x"
	in_ "$own" fsck --connectivity-only --no-dangling --no-reflogs --no-progress >"$side/said" 2>&1 || {
		mv -- "$side/alternates" "$links"
		no "It could not be made whole: $(grep -E 'missing|error|fatal' "$side/said" | head -1)."
	}
	clear_
	echo "Done. This folder has all of its history now and reads no other. Go on with your work."
	rm -f -- "$own/pi-mend"
	exit 0
}

# Cut the last time, right after the last step, or before.
[ -e "$links" ] || [ ! -f "$side/alternates" ] || ended
clear_
[ -e "$links" ] || { echo "This folder reads no other already. If git still fails: $tell"; rm -f -- "$own/pi-mend"; exit 0; }
url=$(in_ "$own" config --get remote.origin.url) || no "It has no origin to ask."
mkdir "$side" 2>/dev/null || no "Its .git can't be written."
trap 'no "It was stopped."' HUP INT TERM

echo "Bringing the history from GitHub. It may take a while."
git init -q --bare --template= "$new" && git init -q --bare --template= "$view" || no "Its .git can't be written."
bring() { said=$(in_ "$new" -c fetch.unpackLimit=1 fetch -q --no-tags "$url" "$@" 2>&1); }
bring '+refs/heads/*:refs/heads/*' '+refs/tags/*:refs/tags/*' ||
	no "GitHub could not be asked: $(printf '%s\n' "$said" | grep -E '^(fatal|error)' | head -1 | sed 's#://[^/@ ]*@#://#g')."

# The session's own objects and those brought, and nothing of the clone.
for each in "$own"/objects/[0-9a-f][0-9a-f]; do [ ! -d "$each" ] || ln -s "$each" "$view/objects/"; done
packs() { for each in "$1"/objects/pack/pack-*; do [ ! -e "$each" ] || ln -sf "$each" "$view/objects/pack/"; done; }
packs "$own"; packs "$new"
theirs >"$side/tips" 2>/dev/null
# What the index has, which may be in no commit; and what is of use where it still is: a merge or a rebase under way, and
# where the branches were.
in_ "$own" ls-files -s 2>/dev/null | cut -d' ' -f2 | sort -u >"$side/index"
cat "$own/ORIG_HEAD" "$own/MERGE_HEAD" "$own/rebase-merge/onto" "$own/rebase-merge/orig-head" "$own/logs/HEAD" \
	"$own"/logs/refs/heads/* 2>/dev/null | grep -oE '[0-9a-f]{40}' | sort -u >"$side/before"
gone=' '
round() {
	missing=$({ lacks "$1" "$view"; [ -z "$2" ] || in_ "$view" cat-file --batch-check <"$2" | sed -n 's/ missing$//p'; } | sort -u)
	asked=''
	for each in $missing; do case "$gone" in *" $each "*) ;; *) asked="$asked $each" ;; esac; done
	[ -n "$asked" ] || return 1
	# GitHub may not have them all: then those it has. Split on purpose.
	bring $asked || for each in $asked; do bring "$each" || gone="$gone$each "; done
	packs "$new"
}
while round "$side/tips" "$side/index"; do :; done
[ -z "$missing" ] || {
	commit=$(sed -n 's/^missing commit //p' "$side/said" | head -1)
	no "\${commit:-$(printf '%s\n' "$missing" | head -1)} is missing: it is neither here nor on GitHub."
}
while round "$side/before" ''; do :; done

# The references to GitHub: those that would point at nothing are put where they are there now, or go.
in_ "$own" for-each-ref --format='%(objectname) %(refname) %(symref)' refs/remotes refs/tags >"$side/remote" 2>/dev/null
cut -d' ' -f1 "$side/remote" >"$side/all"
in_ "$view" cat-file --batch-check <"$side/all" | sed -n 's/ missing$//p' >"$side/not"
# Of those that are here, one that something behind it lacks: seldom any, so all at once first.
grep -vxF -f "$side/not" "$side/all" >"$side/are"
[ -z "$(lacks "$side/are" "$view")" ] || sort -u "$side/are" | while read -r id; do
	echo "$id" >"$side/one"
	[ -z "$(lacks "$side/one" "$view")" ] || echo "$id"
done >>"$side/not"
while read -r id ref to; do
	[ -z "$to" ] && grep -qxF "$id" "$side/not" || continue
	case "$ref" in refs/remotes/origin/*) there=refs/heads/\${ref#refs/remotes/origin/} ;; *) there=$ref ;; esac
	if now=$(in_ "$new" rev-parse -q --verify "$there"); then echo "update $ref $now"; else echo "delete $ref"; fi
done <"$side/remote" >"$side/change"

# All of it is here: now it goes in. Until the last line the folder reads the clone still.
trap '' HUP INT TERM
mkdir -p "$own/objects/pack"
for kind in pack rev bitmap idx; do
	for each in "$new"/objects/pack/pack-*."$kind"; do [ ! -e "$each" ] || mv -f -- "$each" "$own/objects/pack/" || no "Its .git can't be written."; done
done
# Without what they were before, that nobody has.
while read -r _ ref _; do rm -f -- "$own/logs/$ref"; done <"$side/change"
in_ "$own" -c core.logAllRefUpdates=false update-ref --no-deref --stdin <"$side/change" 2>"$side/said" || no "Its references can't be written: $(head -1 "$side/said")."
in_ "$own" for-each-ref --format='%(refname) %(symref)' refs/remotes 2>/dev/null | while read -r ref to; do
	[ -z "$to" ] || in_ "$own" show-ref -q --verify "$to" || in_ "$own" symbolic-ref -d "$ref"
done
mv -- "$links" "$side/alternates"
ended
`.replaceAll("\\${", "${");
