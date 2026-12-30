# Puts pi-env inside a session's cage, making the cage first if it isn't up. Runs on the machine, as a child of pi-env.
#   enter.sh run <id> <folder> <want> <accounts> [grant...] -- <guard> <pi-env args...>
#   enter.sh end <id> [forget | unless <want>]   stops the cage; `forget` also deletes what it kept
#   enter.sh save <id>            keeps a copy, apart, of the repository behind the session's worktree; and closes to others
#                                 the accounts' files
#   enter.sh restore <copy> | discard <copy>   a person's answer about an emptied repository
#   enter.sh check                says whether cages can be made here
# A grant is r:<path>, w:<path> or p:<port>. `want` names what the cage was asked to be: another one replaces it.
# On trouble it prints `JAULA-NO <why> <detail>` and nothing runs. Else, before pi-env's own, `JAULA-IN <folder's inode>
# <empty|full>`: a folder made anew in its place, as a worktree that comes later is, needs a cage made anew.
# `JAULA-EMPTIED <copy> <time> <repository>`, whatever was asked: it was found emptied, and a copy of then waits.
set -u
umask 077
no() { printf 'JAULA-NO %s %s\n' "$1" "$2"; exit 3; }
home=$(realpath -- "$HOME" 2>/dev/null) || no home "$HOME"
root=$home/.local/share/pi/jaula

what=$1; shift
[ "$(uname -s)" = Linux ] || no system "$(uname -s)"
for program in bwrap nsenter flock setpriv setsid realpath find awk timeout; do
	command -v "$program" >/dev/null 2>&1 || no program "$program"
done

began() { sed 's/.*) //' "/proc/$1/stat" 2>/dev/null | cut -d' ' -f20; }
# Sets `pid`, `start`, `have`, `inodes` and `was` (its folder's inode) of the cage that is up; fails when there is none.
up() {
	pid= start= have= inodes= was=
	[ -f "$at/cage" ] && read -r pid start have inodes was <"$at/cage" || return 1
	[ -n "$pid" ] && [ "$(began "$pid")" = "$start" ]
}
stop() {
	up || return 0
	kill -KILL "$pid" 2>/dev/null
	n=0
	while [ -n "$(began "$pid")" ] && [ "$(began "$pid")" = "$start" ] && [ $n -lt 100 ]; do sleep 0.05; n=$((n + 1)); done
	rm -f -- "$at/cage"
}
enter() { nsenter -U --preserve-credentials -m -p -i -u -t "$pid" -- "$@"; }

if [ "$what" = check ]; then
	said=$(bwrap --ro-bind / / --dev /dev --proc /proc --unshare-user --disable-userns --unshare-pid --unshare-ipc --unshare-uts true 2>&1) || no bwrap "$(printf %s "$said" | tr '\n' ' ' | cut -c1-300)"
	py=0; command -v python3 >/dev/null 2>&1 && py=1
	printf 'JAULA-OK %s %s\n' "$py" "$home"
	exit 0
fi

# --- The copy of a person's repository. Pi writes in the repository only when a person asks for it, in `restore`.

anyfile() { [ -n "$(find "$@" -type f -print -quit 2>/dev/null)" ]; }
# `git` on the repository itself, whatever a session left in it.
repo() { GIT_DIR=$behind GIT_COMMON_DIR=$behind git -c core.hooksPath=/dev/null "$@"; }
# Whether it has no HEAD, no objects or no reference at all. A branch or a worktree that is missing is somebody's cleaning.
emptied() {
	[ -f "$behind/HEAD" ] && anyfile "$behind/objects" || return 0
	! anyfile "$behind/refs" && ! grep -qs '^[0-9a-f]' "$behind/packed-refs"
}
# Links where they can be, else copies of up to a gigabyte: a repository on another disk. What is there stays.
link() {
	[ -d "$1" ] && mkdir -p "$2" || return 0
	if [ "$(stat -c %d -- "$1")" = "$(stat -c %d -- "$2")" ]; then cp -Rln -- "$1/." "$2/"
	elif [ "$(du -sm -- "$1" | cut -f1)" -lt 1024 ]; then cp -Rn -- "$1/." "$2/"; fi 2>/dev/null
}
# Copies the repository apart, or says that it was emptied: from then on the copy waits as it is for a person.
keep() {
	[ -n "$behind" ] && mkdir -p "$root/git" || return 0
	name=$(printf %s "$behind" | cksum | tr ' ' -); kept=$root/git/$name
	exec 8>"$kept.lock"
	flock -w 20 8 || return 0
	if [ -e "$kept/emptied" ] || { [ "$(cat "$kept/of" 2>/dev/null)" = "$behind" ] && [ -s "$kept/refs" ] && emptied; }; then
		: >"$kept/emptied"
		printf 'JAULA-EMPTIED %s %s %s\n' "$name" "$(stat -c %Y "$kept/refs")" "$behind"
	else
		# Anew each day, or what git packed again would never leave the disk.
		[ -z "$(find "$kept/day" -mmin +1440 2>/dev/null)" ] || rm -rf -- "$kept"
		mkdir -p "$kept/worktrees" && { [ -e "$kept/day" ] || : >"$kept/day"; } && printf '%s\n' "$behind" >"$kept/of"
		for p in objects lfs; do link "$behind/$p" "$kept/$p"; done
		repo for-each-ref --format='%(refname) %(objectname) %(symref)' >"$kept/refs.new" 2>/dev/null
		[ ! -s "$kept/refs.new" ] || mv -- "$kept/refs.new" "$kept/refs"
		cp -- "$behind/HEAD" "$behind/config" "$kept/" 2>/dev/null
		rm -rf -- "$kept/logs"; cp -R -- "$behind/logs" "$kept/logs" 2>/dev/null
		if [ -s "$admin/HEAD" ]; then
			w=$kept/worktrees/${admin##*/}
			rm -rf -- "$w"; mkdir "$w"
			for f in HEAD commondir gitdir index logs; do [ ! -e "$admin/$f" ] || cp -R -- "$admin/$f" "$w/$f" 2>/dev/null; done
		fi
	fi
	exec 8>&-
}

if [ "$what" = restore ] || [ "$what" = discard ]; then
	case $1 in '' | *[!0-9-]*) no id "$1" ;; esac
	kept=$root/git/$1
	exec 8>"$kept.lock"
	flock -w 20 8 || no busy "$1"
	[ -e "$kept/emptied" ] || exit 0
	if [ "$what" = discard ]; then rm -rf -- "$kept"; exit 0; fi
	behind=$(cat "$kept/of")
	[ -d "$behind" ] || no gone "$behind"
	# Only what is missing: nothing that is there is written again, and git itself makes sure of the references.
	for p in objects lfs; do link "$kept/$p" "$behind/$p"; done
	for f in HEAD config; do [ -e "$behind/$f" ] || cp -- "$kept/$f" "$behind/$f"; done
	mkdir -p "$behind/refs"
	[ ! -d "$kept/logs" ] || cp -Rn -- "$kept/logs" "$behind/" 2>/dev/null
	if [ "$(repo config extensions.refstorage)" = reftable ]; then
		mkdir -p "$behind/reftable"
		[ -e "$behind/reftable/tables.list" ] || : >"$behind/reftable/tables.list"
		[ -e "$behind/refs/heads" ] || echo 'this repository uses the reftable format' >"$behind/refs/heads"
	fi
	repo for-each-ref >/dev/null || no git "$behind"
	while read -r ref sha sym; do
		if [ -z "$sym" ]; then repo update-ref --no-deref -m 'put back by a person' "$ref" "$sha" '' 2>/dev/null
		elif ! repo symbolic-ref -q "$ref" >/dev/null && ! repo show-ref --verify -q "$ref"; then repo symbolic-ref "$ref" "$sym"; fi
	done <"$kept/refs"
	# A worktree only where its folder still is.
	for w in "$kept"/worktrees/*/; do
		[ -s "$w/gitdir" ] || continue
		n=$(basename "$w"); a=$behind/worktrees/$n; t=$(cat "$w/gitdir")
		case $t in /*) ;; *) t=$(realpath -m -- "$a/$t") ;; esac
		[ -s "$a/HEAD" ] || [ ! -f "$t" ] || { mkdir -p "$a" && cp -Rn -- "$w/." "$a/"; } 2>/dev/null
	done
	rm -f -- "$kept/emptied"
	exit 0
fi

id=$1; shift
case $id in '' | *[!0-9a-zA-Z-]*) no id "$id" ;; esac
at=$root/$id
# The accounts' files are bound one by one, so a program outside that replaces one leaves the cage with the old one.
LOGINS=".claude/.credentials.json .codex/auth.json .local/share/opencode/auth.json .gemini/oauth_creds.json"
# A `chmod -R` inside reaches the file itself.
shut() { for f in $LOGINS; do [ ! -f "$home/$f" ] || [ -z "$(find "$home/$f" -perm /077 2>/dev/null)" ] || chmod go-rwx -- "$home/$f"; done; }

# A worktree writes in its repository's .git: only when that repository says so too, so that nobody gets one by asking.
# Sets `behind`, that .git, and `admin`, the worktree's own part of it; empty for none.
tree() {
	behind= admin=
	[ -f "$1/.git" ] || return 0
	g=$(sed -n '1s/^gitdir: //p' "$1/.git")
	case $g in /*) ;; *) g=$1/$g ;; esac
	g=$(realpath -- "$g" 2>/dev/null) && [ -f "$g/commondir" ] && [ -f "$g/gitdir" ] || return 0
	c=$(cat "$g/commondir"); case $c in /*) ;; *) c=$g/$c ;; esac
	c=$(realpath -- "$c" 2>/dev/null) || return 0
	t=$(cat "$g/gitdir"); case $t in /*) ;; *) t=$g/$t ;; esac
	[ "${g%/*}" = "$c/worktrees" ] && [ "$(realpath -- "$t" 2>/dev/null)" = "$1/.git" ] || return 0
	[ -f "$c/HEAD" ] && [ -d "$c/objects" ] || return 0
	case $home/ in "$c"/*) return 0 ;; esac
	behind=$c admin=$g
}
# The one the cage was made with, as noted then: out of the session's reach.
noted() {
	behind= admin=
	[ ! -f "$at/tree" ] || { read -r behind && read -r admin; } <"$at/tree"
	[ -n "$behind" ] && [ -n "$admin" ] && [ -d "$behind" ] || behind= admin=
}
# What a session can't write of that .git: settings, what runs by itself, and what is of other folders.
FIXED="HEAD config config.worktree hooks info modules index worktrees"
if [ "$what" = save ]; then
	[ -d "$at" ] || exit 0
	noted; keep; shut
	exit 0
fi

if [ "$what" = end ]; then
	[ -d "$at" ] || exit 0
	exec 9>"$at/lock"
	flock -w 20 9 || no busy "$id"
	# One made since, as it is wanted now, stays.
	if [ "${1:-}" != unless ] || { up && [ "$have" != "$2" ]; }; then stop; fi
	noted; keep; shut
	# Only ever this folder of ours, by its whole name.
	[ "${1:-}" != forget ] || case $at in "$home/.local/share/pi/jaula/$id") chmod -R u+rwX -- "$at" 2>/dev/null; rm -rf -- "$at" ;; esac
	exit 0
fi

asked=$1 want=$2 accounts=$3; shift 3
{ mkdir -p "$at" "$root/bin" && echo x >"$at/room" && [ -s "$at/room" ]; } 2>/dev/null || no disk "$home"
exec 9>"$at/lock"
flock -w 40 9 || no busy "$id"
: >"$at/grants"; ports=
while [ $# -gt 0 ] && [ "$1" != -- ]; do
	case $1 in p:*) ports=$ports,${1#p:} ;; *) printf '%s\n' "$1" >>"$at/grants" ;; esac
	shift
done
[ $# -gt 1 ] || no args ""
guard=$2; shift 2

folder=$(realpath -- "$asked" 2>/dev/null) && [ -d "$folder" ] || no folder "$asked"
case $home/ in "$folder"/*) no wide "$folder" ;; esac
[ "$folder" != / ] || no wide "$folder"
case $folder/ in "$root"/*) no wide "$folder" ;; esac

logins() { for f in $LOGINS; do stat -c %i -- "$home/$f" 2>/dev/null || echo 0; done | tr '\n' ,; }
if up; then
	if [ "$have" != "$want" ] || [ "$was" != "$(stat -c %i -- "$folder")" ]; then stop
	elif [ "$inodes" != "$(logins)" ] && [ "$(enter sh -c 'set -- /proc/[0-9]*; echo $#' 2>/dev/null || echo 9)" -le 4 ]; then stop
	fi
fi

# What the last one did is looked at before this one's is copied.
noted; keep; shut
tree "$folder"
keep

# pi-env itself: whoever started this.
exe=/proc/$PPID/exe
case $(readlink "$exe" 2>/dev/null) in *pi-env*) ;; *) no pi-env "$(readlink "$exe" 2>/dev/null)" ;; esac

if ! up; then
	inode=$(stat -c %i -- "$folder")
	bin=$root/bin/$(stat -Lc '%s-%Y' "$exe")
	if [ ! -x "$bin" ]; then cp -- "$exe" "$bin.$$" && chmod 700 "$bin.$$" && mv -f -- "$bin.$$" "$bin" || no disk "$bin"; fi
	mkdir -p "$at/tmp" "$at/run" "$at/home" "$at/cache"
	if [ -n "$behind" ]; then printf '%s\n%s\n' "$behind" "$admin" >"$at/tree"; else rm -f -- "$at/tree"; fi
	rm -f -- "$at/run/up" "$at/status"
	touch "$at/run/pi-env" "$at/run/lock"

	make() { # $1: whether caches are read from the shared ones
		shared=$1
		set -- --ro-bind / / --dev /dev --proc /proc --tmpfs /dev/shm --tmpfs /run --bind "$at/tmp" /tmp --bind "$at/tmp" /var/tmp
		for p in /run/systemd/resolve /run/resolvconf /run/NetworkManager/resolv.conf /run/nscd; do [ ! -e $p ] || set -- "$@" --ro-bind $p $p; done
		# Whose turn it is, among all the machine's sessions (heavy-turn).
		[ ! -d /run/lock/heavy-turn ] || set -- "$@" --bind /run/lock/heavy-turn /run/lock/heavy-turn
		# Inside, root looks like nobody, and ssh refuses the files its configuration includes.
		[ ! -d /etc/ssh/ssh_config.d ] || set -- "$@" --tmpfs /etc/ssh/ssh_config.d
		set -- "$@" --bind "$at/run" /run/jaula --ro-bind "$bin" /run/jaula/pi-env --ro-bind "$at/lock" /run/jaula/lock --tmpfs "$home"

		see() { for p; do [ ! -e "$home/$p" ] || printf '%s\n' "$home/$p"; done; }
		{
			for p in "$home"/*; do [ ! -e "$p" ] || printf '%s\n' "$p"; done
			see .agents .bash_logout .inputrc .editorconfig .gitconfig .gitignore .gitignore_global .config/git .bun .rustup .nvm .volta .asdf \
				.deno .npm-global .opencode .pyenv .rbenv .sdkman .tool-versions .vimrc .cargo/bin .cargo/env .cargo/config.toml .local/bin .local/lib \
				.local/share/claude .local/share/uv .local/share/mise .local/share/fnm .local/share/vite-plus .local/share/pipx \
				.local/share/man .local/share/bash-completion .local/share/fonts .local/share/pi-antigravity
			# A program linked there from a folder that doesn't show: that file alone.
			for p in "$home"/.local/bin/*; do
				[ -L "$p" ] && q=$(realpath -- "$p" 2>/dev/null) && [ -f "$q" ] || continue
				case $q in "$home"/.*) printf '%s\n' "$q" ;; esac
			done
			# What a shell or npm reads, unless it holds a key.
			for p in .bashrc .bash_profile .profile .zshrc .zshenv .zprofile .npmrc; do
				[ ! -f "$home/$p" ] || grep -qiE '(token|secret|passw|api_?key|_auth)[a-z_]*["'"'"']?[=:]' "$home/$p" || printf '%s\n' "$home/$p"
			done
			case " $accounts " in *" github "*) see .config/gh .git-credentials ;; esac
		} >"$at/seen"
		while IFS= read -r p; do set -- "$@" --ro-bind-try "$p" "$p"; done <"$at/seen"

		own() { # A folder of the session's own, with some of the person's to read in it: $1, the rest
			of=$1; shift
			mkdir -p "$at/home/$of"
			printf '%s\n' "--bind" "$at/home/$of" "$home/$of"
			for p; do [ ! -e "$home/$of/$p" ] || printf '%s\n' --ro-bind "$home/$of/$p" "$home/$of/$p"; done
		}
		login() { [ ! -f "$home/$1" ] || printf '%s\n' --bind "$home/$1" "$home/$1"; }
		{
			own .cache ms-playwright puppeteer
			for p in "$home"/.cache/playwright*; do [ ! -d "$p" ] || printf '%s\n' --ro-bind "$p" "$p"; done
			own .config/opencode
			case " $accounts " in *" agents "*)
				own .claude settings.json CLAUDE.md skills agents commands plugins hooks rules output-styles statusline.sh
				own .codex config.toml AGENTS.md skills prompts rules
				own .local/share/opencode
				own .gemini settings.json GEMINI.md
				for p in opencode.json opencode.jsonc AGENTS.md; do [ ! -e "$home/.config/opencode/$p" ] || printf '%s\n' --ro-bind "$home/.config/opencode/$p" "$home/.config/opencode/$p"; done
				for p in $LOGINS; do login "$p"; done ;;
			esac
		} >"$at/own"
		while IFS= read -r p; do set -- "$@" "$p"; done <"$at/own"

		# Caches: the shared one is read, what is new stays in the session.
		n=0
		for c in .npm .cache/pip .cache/uv .cache/go-build .cache/node-gyp .cache/pnpm .local/share/pnpm .bun/install/cache .cargo/registry .cargo/git go/pkg .gradle/caches .gradle/wrapper .m2/repository; do
			n=$((n + 1)); new=$at/cache/$n; mkdir -p "$new/new" "$new/work"
			if [ "$shared" = 1 ] && [ -d "$home/$c" ]; then set -- "$@" --overlay-src "$home/$c" --overlay "$new/new" "$new/work" "$home/$c"
			elif [ -d "$home/$c" ] || [ "$c" = .npm ]; then set -- "$@" --bind "$new/new" "$home/$c"; fi
		done

		# Keys that lie in the folders that are seen, and sockets anywhere: whoever listens there runs outside.
		{
			timeout 15 find "$home" -maxdepth 4 \( -name node_modules -o -name .git -o -path "$home/.*" -o -path "$folder" \) -prune -o -type f \
				\( -name .env -o -name '.env.*' -o -name '*.pem' -o -name '*.p12' -o -name 'id_rsa*' -o -name 'id_ed25519*' -o -name 'id_ecdsa*' -o -name .npmrc -o -name credentials.json -o -name service-account*.json \) \
				! -name '*.example' ! -name '*.sample' ! -name '*.template' ! -name '*.pub' -print 2>/dev/null | head -n 1000
			awk 'NR > 1 && $8 ~ /^\// {print $8}' /proc/net/unix | sort -u | while IFS= read -r p; do
				case $p in /run/* | /var/run/* | /tmp/* | /var/tmp/* | /dev/* | "$home"/.* | "$folder"/*) continue ;; esac
				[ ! -S "$p" ] || printf '%s\n' "$p"
			done
		} >"$at/masked"
		while IFS= read -r p; do set -- "$@" --ro-bind /dev/null "$p"; done <"$at/masked"

		up=$home/.local/share/pi/uploads/$id; mkdir -p "$up"
		set -- "$@" --bind "$up" "$up"
		while IFS= read -r p; do
			q=$(realpath -- "${p#?:}" 2>/dev/null) || continue
			[ "$q" != / ] || continue
			case $home/ in "$q"/*) continue ;; esac
			case $q/ in "$root"/*) continue ;; esac
			case $p in w:*) set -- "$@" --bind "$q" "$q" ;; r:*) set -- "$@" --ro-bind "$q" "$q" ;; esac
		done <"$at/grants"
		set -- "$@" --bind "$folder" "$folder"
		# The repository behind a worktree is out of the way of whoever deletes a home folder: there it is read only.
		if [ -n "$behind" ]; then
			r=/run/jaula/repo
			# These two are there since `git init`: without them, one that a session makes would count outside.
			mkdir -p "$at/run/repo" "$behind/hooks" "$behind/info"
			printf 'gitdir: %s/worktrees/%s\n' "$r" "${admin##*/}" >"$at/gitfile"
			set -- "$@" --bind "$behind" "$r"
			for p in $FIXED; do [ ! -e "$behind/$p" ] || set -- "$@" --ro-bind "$behind/$p" "$r/$p"; done
			set -- "$@" --bind "$admin" "$r/worktrees/${admin##*/}" --ro-bind "$at/gitfile" "$folder/.git"
		fi
		set -- "$@" --remount-ro "$home"
		set -- "$@" --unshare-user --disable-userns --unshare-pid --unshare-ipc --unshare-uts --chdir / --clearenv --setenv PATH /usr/bin:/bin
		# It outlives the connection that made it, and goes when only bwrap and the shell that watches are left. Whoever
		# is on their way in has the lock until they are counted.
		setsid bwrap --json-status-fd 3 "$@" -- /bin/sh -c 'echo up >/run/jaula/up; while sleep '"${JAULA_IDLE:-1800}"'; do
			exec 9</run/jaula/lock; flock -n 9 || continue
			set -- /proc/[0-9]*; [ $# -gt 2 ] || exit 0
			exec 9<&-; done' \
			3>"$at/status" </dev/null >"$at/log" 2>&1 9>&- &
		made=$!
		n=0
		while [ ! -s "$at/run/up" ] && kill -0 "$made" 2>/dev/null && [ $n -lt 300 ]; do sleep 0.02; n=$((n + 1)); done
		[ -s "$at/run/up" ]
	}
	caches=1
	make 1 || { caches=0; make 0; } || no bwrap "$(tr '\n' ' ' <"$at/log" | cut -c1-300)"
	pid=$(sed -n 's/.*"child-pid": *\([0-9]*\).*/\1/p' "$at/status" | head -n 1)
	start=$(began "$pid")
	[ -n "$start" ] || no bwrap "$(tr '\n' ' ' <"$at/log" | cut -c1-300)"
	printf '%s %s %s %s %s\n' "$pid" "$start" "$want" "$(logins)" "$inode" >"$at/cage"
fi
full=full; [ -n "$(ls -A -- "$folder" 2>/dev/null)" ] || full=empty
printf 'JAULA-IN %s %s\n' "$(stat -c %i -- "$folder")" "$full"

set -- /run/jaula/pi-env "$@"
if command -v python3 >/dev/null 2>&1; then set -- python3 -I -c "$guard" "$ports" "$@"; fi
for v in LANG LANGUAGE LC_ALL LC_CTYPE TZ http_proxy https_proxy no_proxy HTTP_PROXY HTTPS_PROXY NO_PROXY NODE_EXTRA_CA_CERTS SSL_CERT_FILE; do
	eval "[ -z \"\${$v+x}\" ] || set -- \"$v=\$$v\" \"\$@\""
done
shell=/bin/sh; [ ! -x /bin/bash ] || shell=/bin/bash
# A Chromium keeps its crash reports in the home folder otherwise, and ends when it can't.
set -- "HOME=$home" "PATH=$PATH" "USER=$(id -un)" "LOGNAME=$(id -un)" "SHELL=$shell" "TMPDIR=/tmp" "JAULA=1" "BREAKPAD_DUMP_LOCATION=/tmp" "$@"
exec nsenter -U --preserve-credentials -m -p -i -u -t "$pid" -- /bin/sh -c 'flock -u 9; exec 9>&-; cd "$1" 2>/dev/null || cd /; shift; exec setpriv --no-new-privs env -i "$@"' sh "$folder" "$@"
