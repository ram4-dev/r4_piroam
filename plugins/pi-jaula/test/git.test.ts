// Git in a cage: whole in a clone of the session's own, also one that borrows its objects; and in a worktree, whose .git
// is others', only to read, with the two ways out that its agent is told of. What is the person's is compared byte by byte.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
	chmodSync,
	lstatSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	rmSync,
	statSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { after, before, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { Connection, piEnvDaemons, RemoteExecutionEnv } from "@earendil-works/pi-roam/v1/server";
import { keptTerminals, type MachineHost } from "@earendil-works/pi-roam/v1/server/environments";
import { act, enter, type Inside, type Plan, reposIn } from "../door.ts";
import { CLONE_COMMAND, whyOf } from "../notice.ts";
import { furnish, HOME, madeUp, pause, read, SCRATCH, SKIP } from "./world.ts";

const options = { skip: SKIP };
let base: Connection;
let host: MachineHost;
const open: Connection[] = [];
const seen: Inside[] = [];
const plans = new Set<string>();
before(() => {
	process.env.HOME = HOME;
	mkdirSync(HOME, { recursive: true });
	furnish();
	writeFileSync(join(HOME, ".gitconfig"), `${read(join(HOME, ".gitconfig"))}[protocol "file"]\n\tallow = always\n`);
	base = new Connection({ command: [piEnvDaemons().local!] });
	const env = new RemoteExecutionEnv({ connection: base, id: "base", cwd: "/" });
	host = { env, terminals: keptTerminals(base), home: HOME } as never;
});
after(async () => {
	for (const connection of open) await Promise.race([connection.close(), pause(3_000)]);
	if (SKIP === false) for (const id of plans) await act(host, ["end", id, "forget"], context);
	await Promise.race([base?.close(), pause(3_000)]);
	spawnSync("chmod", ["-R", "u+rwX", madeUp(HOME)]);
	rmSync(dirname(madeUp(HOME)), { recursive: true, force: true });
});

/** What `command` says in a cage whose folder is `at`. */
function cageOf(at: string, grants: Plan["grants"] = []) {
	const session = at.split("/").at(-1)!;
	plans.add(session);
	const plan: Plan = { session, folder: at, accounts: { github: true, agents: true }, grants, round: 0 };
	const connection = new Connection({
		transport: (token, events) => enter(host, plan, token, events, (at) => void seen.push(at)),
	});
	open.push(connection);
	const env = new RemoteExecutionEnv({ connection, id: "cage", cwd: at });
	return async (command: string): Promise<string> => {
		let out = "";
		const onOutput = (text: string) => {
			out += text;
		};
		const ran = await env.exec(command, { timeout: 60, onOutput }, context);
		if (!ran.ok) throw new Error(ran.error.message);
		return `${out.trim()}${ran.value.exitCode === 0 ? "" : ` [${ran.value.exitCode}]`}`;
	};
}

const git = (at: string, ...args: string[]): string =>
	execFileSync("git", ["-C", madeUp(at), ...args], {
		...{ encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
		// To look at a worktree changes nothing in the repository behind.
		env: { ...process.env, GIT_OPTIONAL_LOCKS: "0" },
	}) as string;
const commit = (at: string, name: string) => {
	writeFileSync(join(madeUp(at), name), `${name}\n`);
	git(at, "add", name);
	git(at, "commit", "-qm", name);
};
/** A repository with one commit pushed and one that isn't, and some branches, packed. */
function made(name: string, ...init: string[]) {
	const [origin, repo] = [join(HOME, `${name}.git`), join(HOME, name)];
	git(HOME, "init", "-q", "--bare", ...init, origin);
	git(HOME, "init", "-q", ...init, repo);
	commit(repo, "base");
	commit(repo, "borrado");
	for (const branch of ["vieja", "otra"]) git(repo, "branch", branch);
	git(repo, "remote", "add", "origin", origin);
	git(repo, "push", "-q", "origin", "main");
	git(repo, "fetch", "-q");
	git(repo, "pack-refs", "--all");
	commit(repo, "sin-subir");
	return { origin, repo };
}
/** Every byte below `at`, and when each file was written. */
const bytesOf = (at: string): Record<string, string> =>
	Object.fromEntries(
		readdirSync(madeUp(at), { recursive: true, withFileTypes: true }).map((entry) => {
			const path = join(entry.parentPath, entry.name);
			return [path, entry.isFile() ? `${statSync(path).mtimeMs} ${readFileSync(path, "base64")}` : ""];
		}),
	);
const EVERY_DAY = [
	"git status --short",
	"echo b > b; git add b; git commit -qm b; git commit -q --amend -m b2",
	"git switch -q -c x origin/main; git switch -q -",
	"echo z >> b; git stash -q; git stash pop -q; git checkout -q b",
	"git fetch -q --prune; git rebase -q origin/main; git pull -q --no-rebase origin main",
	"git push -q -u origin HEAD; git tag v1; git branch -q vieja-dos; git branch -m vieja-dos nueva; git branch -D -q nueva",
	"git config core.hooksPath .husky/_; git config --unset core.hooksPath",
	"git pack-refs --all; git gc -q; git fsck --strict --no-dangling",
	"git worktree add -q -b w2 ./w2; git worktree remove w2",
];
const everyDay = async (cage: (command: string) => Promise<string>) => {
	for (const command of EVERY_DAY) assert.equal(await cage(`set -e; ${command.replaceAll("; ", "\n")}`), "", command);
};

it(
	"does all that is done with git every day in a clone of its own, whole or that borrows the objects of one that is hidden",
	options,
	async () => {
		const { origin, repo } = made("diario");
		const hidden = join(HOME, ".local/share/pi/ram4.balancer/repos/tienda.git");
		mkdirSync(dirname(hidden), { recursive: true });
		git(HOME, "clone", "-q", "--bare", repo, hidden);
		const was = [bytesOf(repo), bytesOf(hidden)];
		for (const [name, ...how] of [
			["entero", repo],
			["prestado", "--shared", hidden],
		] as const) {
			const at = join(SCRATCH, name);
			git(HOME, "clone", "-q", ...how, at);
			git(at, "remote", "set-url", "origin", origin);
			git(at, "switch", "-q", "-c", `rama-${name}`);
			const [before, inside] = [bytesOf(at), cageOf(at, [{ what: origin, mode: "write" }])];
			await inside("true");
			assert.deepEqual(bytesOf(at), before, "the cage writes in no .git, nor in this one");
			assert.equal(seen.at(-1)?.repo, "");
			await everyDay(inside);
			assert.equal(git(origin, "log", "--format=%s", "-1", `rama-${name}`), "b2\n");
			// The place it pushes to was opened to it: without that.
			await cageOf(at)(`rm -rf "$HOME"; find ${repo} ${hidden} -delete; echo x > ${hidden}/HEAD`);
		}
		assert.deepEqual([bytesOf(repo), bytesOf(hidden)], was);
	},
);

/** Who may do what with each file and folder of `at`, but its git and the clone in it. */
const modesOf = (at: string): Record<string, string> =>
	Object.fromEntries(
		readdirSync(madeUp(at), { recursive: true, encoding: "utf8" })
			.filter((name) => !/^(\.git|clon)(\/|$)/.test(name))
			.map((name) => [name, (lstatSync(join(at, name)).mode & 0o7777).toString(8)]),
	);
/** A worktree with work of every kind that isn't committed. */
function treeOf(repo: string, at: string, ...how: string[]) {
	git(repo, "worktree", "add", "-q", ...how, at);
	commit(at, "suyo");
	writeFileSync(join(at, "preparado"), "preparado\n");
	git(at, "add", "preparado");
	writeFileSync(join(at, "base"), "cambiado\n");
	rmSync(join(at, "borrado"));
	writeFileSync(join(at, "nue vo"), "nuevo\n");
	symlinkSync("base", join(at, "enlace"));
	for (const [name, mode] of [
		["base", 0o664],
		["nue vo", 0o640],
		["preparado", 0o775],
	] as const)
		chmodSync(join(at, name), mode);
}
const now = (at: string, repo: string) =>
	({ on: "taller", folder: at, repo, grants: [], closed: [], closes: true }) as never;

it("in a worktree edits and doesn't commit, is told why, and either of its two ways out does", options, async () => {
	const { origin, repo } = made("arbol");
	const at = join(SCRATCH, "s-arbol");
	treeOf(repo, at, "-b", "rama");
	const was = bytesOf(repo);
	const status = git(at, "status", "--porcelain");
	const cage = cageOf(at);
	assert.equal(await cage("git status --porcelain"), status.trim());
	assert.equal(seen.at(-1)?.repo, join(repo, ".git"));
	assert.equal(
		await cage("echo mas >> base; cat base; git log --format=%s -1; git diff --stat | wc -l"),
		"cambiado\nmas\nsuyo\n4",
	);
	const said = await cage("git commit -qam x");
	const why = whyOf(said, now(at, join(repo, ".git"))) ?? "";
	assert.ok(why.includes(`to open ${join(repo, ".git")} for writing`) && why.includes(CLONE_COMMAND), said);
	// By itself: a clone with everything as it is, and the folder as it was.
	const files = bytesOf(at);
	assert.match(await cage(CLONE_COMMAND), /^Made: [^\n]*$/);
	const clone = join(at, "clon");
	assert.equal(git(clone, "status", "--porcelain"), git(at, "status", "--porcelain").replace("?? clon/\n", ""));
	assert.deepEqual(modesOf(clone), modesOf(at));
	assert.equal(git(clone, "log", "--format=%s", "rama"), git(at, "log", "--format=%s", "rama"));
	assert.equal(git(clone, "remote", "get-url", "origin").trim(), origin);
	assert.deepEqual(
		Object.fromEntries(Object.entries(bytesOf(at)).filter(([path]) => !`${path}/`.startsWith(`${clone}/`))),
		files,
	);
	assert.equal(
		await cage(
			"cd clon && git add -A && git commit -qm todo && git status --short && git fsck --strict --no-dangling && git log --format=%s -1",
		),
		"todo",
	);
	assert.deepEqual(bytesOf(repo), was);
	// With a person's leave: that repository and no more.
	const open = cageOf(at, [{ what: join(repo, ".git"), mode: "write" }]);
	assert.equal(
		await open(
			"rm -rf clon; git add -A && git commit -qm con-permiso && git log --format=%s -1 && git status --short",
		),
		"con-permiso",
	);
	assert.match(await open(`echo x > ${repo}/base`), /Read-only/);
	assert.equal(git(repo, "log", "--format=%s", "-1", "rama"), "con-permiso\n");
	assert.equal(read(join(repo, "base")), "base\n");
});

it("goes on in a clone from every kind of worktree, and from a folder inside of a repository", options, async () => {
	const { repo } = made("tipos");
	const { repo: tables } = made("tablas", "--ref-format=reftable");
	const { repo: long } = made("sha", "--object-format=sha256");
	git(HOME, "clone", "-q", "--depth=1", `file://${repo}`, join(HOME, "corto"));
	const hidden = join(HOME, ".local/share/pi/ram4.balancer/repos/tipos.git");
	mkdirSync(dirname(hidden), { recursive: true });
	git(HOME, "clone", "-q", "--bare", repo, hidden);
	for (const [name, from, ...how] of [
		["t-tablas", tables, "-b", "rama"],
		["t-sha", long, "-b", "rama"],
		["t-corto", join(HOME, "corto"), "-b", "rama"],
		["t-suelto", repo, "--detach"],
		["t-oculto", hidden, "-b", "rama"],
	] as const) {
		const at = join(SCRATCH, name);
		treeOf(from, at, ...how);
		const was = bytesOf(from);
		const cage = cageOf(at);
		assert.match(await cage(CLONE_COMMAND), /^Made: [^\n]*$/, name);
		assert.equal(
			await cage(
				"cd clon && git add -A && git commit -qm todo && git status --short && git fsck --strict --no-dangling; git show --stat --format= HEAD | tail -1",
			),
			"5 files changed, 4 insertions(+), 2 deletions(-)",
			name,
		);
		assert.equal(git(join(at, "clon"), "log", "--format=%s", "-2"), "todo\nsuyo\n", name);
		assert.equal(git(join(at, "clon"), "branch", "--show-current"), how[0] === "-b" ? "rama\n" : "", name);
		assert.deepEqual(bytesOf(from), was, name);
	}
	// A folder of a repository: its .git is outside too.
	mkdirSync(join(repo, "parte"));
	commit(repo, "parte/x");
	const was = bytesOf(join(repo, ".git"));
	const part = cageOf(join(repo, "parte"));
	assert.equal(
		await part(
			`echo y >> x; ${CLONE_COMMAND} >/dev/null && cd clon && git commit -qam y && git show --stat --format= HEAD | head -1`,
		),
		"parte/x | 1 +",
	);
	assert.equal(seen.at(-1)?.repo, join(repo, ".git"));
	assert.deepEqual(bytesOf(join(repo, ".git")), was);
});

it(
	"brings to the clone what is easy to lose: stashes, settings, submodules, a sparse checkout, a partial clone, a merge",
	options,
	async () => {
		const same = async (at: string, commands: string[]) => {
			const cage = cageOf(at);
			const seen = await cage(commands.join("; "));
			assert.match(await cage(CLONE_COMMAND), /^Made: [^\n]*$/, at);
			assert.equal(await cage(`cd clon; ${commands.join("; ")}`), seen, at);
			return cage;
		};
		const listed = [
			"git status --porcelain | grep -v clon/",
			"git log --format=%s",
			"git stash list",
			"git ls-files -v",
		];
		const { repo } = made("ajustes");
		// Its own settings, a hook, what it ignores by itself, and two stashes.
		git(repo, "config", "user.email", "otra@cuenta.invalid");
		writeFileSync(join(repo, ".git/info/exclude"), "secreto\n");
		writeFileSync(
			join(repo, ".git/hooks/pre-commit"),
			"#!/bin/sh\n! git diff --cached --name-only | grep prohibido\n",
			{ mode: 0o755 },
		);
		const at = join(SCRATCH, "s-ajustes");
		git(repo, "worktree", "add", "-q", "-b", "ajustes", at);
		for (const each of ["uno", "dos"]) {
			writeFileSync(join(at, "base"), `${each}\n`);
			git(at, "stash", "push", "-q", "-m", each);
		}
		writeFileSync(join(at, "secreto"), "x");
		const was = bytesOf(repo);
		const cage = await same(at, [...listed, "git config user.email", "git stash show -p stash@{1}"]);
		assert.equal(
			await cage(
				"cd clon; git stash apply -q stash@{1}; cat base; git add -A; git commit -qm x; git show --format=%ae --name-only",
			),
			"uno\notra@cuenta.invalid\n\nbase",
		);
		assert.match(await cage("cd clon; echo x > prohibido; git add prohibido; git commit -qm x"), /prohibido \[1\]$/);
		assert.match(await cage(CLONE_COMMAND), /already[\s\S]*\[1\]$/);
		assert.deepEqual(bytesOf(repo), was);

		// A sparse checkout: adding everything deletes nothing that isn't here.
		const wide = made("ancho").repo;
		mkdirSync(join(wide, "lejos"));
		mkdirSync(join(wide, "cerca"));
		commit(wide, "lejos/x");
		commit(wide, "cerca/y");
		const sparse = join(SCRATCH, "s-ancho");
		git(wide, "worktree", "add", "-q", "-b", "ralo", sparse);
		git(sparse, "sparse-checkout", "set", "cerca");
		const narrow = await same(sparse, [...listed, "ls", "git sparse-checkout list"]);
		assert.equal(
			await narrow("cd clon; echo z > cerca/z; git add -A; git commit -qm z; git show --name-status --format="),
			"A\tcerca/z",
		);
		assert.equal(
			await narrow("cd clon; git sparse-checkout disable; cat lejos/x; git status --porcelain"),
			"lejos/x",
		);

		// A clone without its files' contents asks its origin for them, as before.
		const { origin, repo: whole } = made("medio");
		git(whole, "push", "-q", "origin", "main");
		git(origin, "config", "uploadpack.allowFilter", "true");
		const partial = join(HOME, "parcial");
		git(HOME, "clone", "-q", "--filter=blob:none", `file://${origin}`, partial);
		const tree = join(SCRATCH, "s-parcial");
		git(partial, "worktree", "add", "-q", "-b", "parcial", tree);
		const lazy = await same(tree, listed);
		assert.equal(await lazy("cd clon; git log -p --format=%s | grep -c '^+'; git fsck --no-dangling"), "6");

		// Submodules, one inside of the other, with a commit of their own and changes that aren't committed.
		const [outer, inner, deep] = ["contiene", "modulo", "hondo"].map((name) => made(name).repo) as [
			string,
			string,
			string,
		];
		git(inner, "submodule", "-q", "add", `file://${deep}`, "dentro");
		git(inner, "commit", "-qm", "dentro");
		git(outer, "submodule", "-q", "add", `file://${inner}`, "sub");
		git(outer, "commit", "-qm", "sub");
		const holds = join(SCRATCH, "s-contiene");
		git(outer, "worktree", "add", "-q", "-b", "con-sub", holds);
		git(holds, "submodule", "-q", "update", "--init", "--recursive");
		commit(join(holds, "sub"), "propio");
		writeFileSync(join(holds, "sub/dentro/base"), "sucio\n");
		const inSubs = "for s in sub sub/dentro; do git -C $s status --porcelain; git -C $s log --format=%s; done";
		const full = await same(holds, [...listed, inSubs, "git submodule status --recursive"]);
		const theirs = bytesOf(outer);
		assert.equal(
			await full(
				"cd clon/sub/dentro && git commit -qam d && cd .. && git add -A && git commit -qm s && cd .. && git add -A && git commit -qm c && git status --short && git submodule status --recursive | grep -c '^ '",
			),
			"2",
		);
		assert.deepEqual(bytesOf(outer), theirs);

		// A merge halfway goes on there.
		const { repo: clash } = made("choque");
		const half = join(SCRATCH, "s-choque");
		git(clash, "worktree", "add", "-q", "-b", "una", half);
		commit(half, "mismo");
		git(half, "switch", "-q", "-c", "dos", "HEAD~1");
		writeFileSync(join(half, "mismo"), "distinto\n");
		git(half, "add", "mismo");
		git(half, "commit", "-qm", "distinto");
		assert.throws(() => git(half, "merge", "una"));
		const merging = await same(half, listed);
		assert.equal(
			await merging(
				"cd clon; echo resuelto > mismo; git add mismo; git -c core.editor=true merge --continue >/dev/null; git log --format=%s -1; git status --porcelain",
			),
			"Merge branch 'una' into dos",
		);
	},
);

it("refuses to make a clone that wouldn't be the same, and leaves nothing of it", options, async () => {
	const { repo } = made("negado");
	const at = join(SCRATCH, "s-negado");
	git(repo, "worktree", "add", "-q", "-b", "negado", at);
	git(repo, "config", "include.path", "../ajustes");
	const cage = cageOf(at);
	assert.match(await cage(CLONE_COMMAND), /^No clone was made[^\n]*include\.path[\s\S]*\[1\]$/);
	git(repo, "config", "--unset", "include.path");
	// One that fails halfway.
	writeFileSync(join(at, "cerrado"), "x", { mode: 0o000 });
	assert.match(await cage(CLONE_COMMAND), /No clone was made[\s\S]*\[1\]$/);
	assert.deepEqual(readdirSync(at).sort(), [".git", "base", "borrado", "cerrado", "sin-subir"]);
	rmSync(join(at, "cerrado"));
	assert.match(await cage(CLONE_COMMAND), /^Made/);
});

it("leaves nothing of a clone that wasn't made, whatever cut it, nor touches what isn't its own", options, async () => {
	const { repo } = made("restos");
	const at = join(SCRATCH, "s-restos");
	git(repo, "worktree", "add", "-q", "-b", "restos", at);
	const cage = cageOf(at);
	// As the module caches of Go are: closed to writing, also to its owner.
	mkdirSync(join(at, "cache/mod"), { recursive: true });
	writeFileSync(join(at, "cache/mod/x"), "x");
	for (const name of ["cache/mod", "cache"]) chmodSync(join(at, name), 0o555);
	const had = readdirSync(at).sort();
	const left = () => readdirSync(at).sort();
	const no = async (command: string, why: RegExp) => {
		const said = await cage(command);
		assert.match(said, why);
		assert.match(said, /No clone was made/);
		assert.deepEqual(left(), had, said);
	};
	/** The clone with a program that does something else first. */
	const withFake = (name: string, does: string) =>
		`mkdir -p /tmp/f; printf '%s\\n' '#!/bin/sh' '${does}' 'exec /usr/bin/${name} "$@"' >/tmp/f/${name}; chmod +x /tmp/f/${name}; PATH=/tmp/f:$PATH ${CLONE_COMMAND}; code=$?; rm -r /tmp/f; (exit $code)`;
	// It fails halfway; somebody is at work in the repository; it is told to end.
	writeFileSync(join(at, "cerrado"), "x", { mode: 0o000 });
	had.push("cerrado");
	had.sort();
	await no(CLONE_COMMAND, /cerrado[\s\S]*step before/);
	rmSync(join(at, "cerrado"));
	had.splice(had.indexOf("cerrado"), 1);
	await no(withFake("git", '[ "$3" != for-each-ref ] || date +%N'), /didn't come out the same/);
	await no(withFake("tar", '[ "$1" != -C ] || [ "$3" != -xpf ] || kill -TERM $PPID'), /it was cut/);
	// Ended at once it can clean nothing: the next one does, and no half of it is ever called `clon`.
	await cage(withFake("tar", '[ "$3" != -xpf ] || { /usr/bin/tar "$@"; kill -KILL $PPID; exit; }'));
	assert.deepEqual(left(), [...had, "clon.nuevo"].sort());
	assert.match(await cage(CLONE_COMMAND), /^Made/);
	assert.deepEqual(left(), [...had, "clon"].sort());
	assert.deepEqual(modesOf(join(at, "clon")), modesOf(at));
	spawnSync("chmod", ["-R", "u+rwX", join(at, "clon")]);
	rmSync(join(at, "clon"), { recursive: true });
	// A folder of that name that somebody else made stays.
	mkdirSync(join(at, "clon.nuevo"));
	writeFileSync(join(at, "clon.nuevo/mio"), "mio");
	had.push("clon.nuevo");
	had.sort();
	await no(CLONE_COMMAND, /didn't make/);
	assert.equal(read(join(at, "clon.nuevo/mio")), "mio");
});

it("says the true reason for a no, and takes a whole path with spaces", options, async () => {
	const { repo } = made("motivos");
	const at = join(SCRATCH, "s-motivos");
	git(repo, "worktree", "add", "-q", "-b", "motivos", at);
	const cage = cageOf(at);
	const own = join(HOME, "proyecto", "mis ajustes");
	writeFileSync(own, "[user]\n\temail = incluida@cuenta.invalid\n");
	git(repo, "config", "include.path", own);
	assert.match(await cage(CLONE_COMMAND), /^Made/);
	assert.equal(await cage("git -C clon config user.email; rm -rf clon"), "incluida@cuenta.invalid");
	git(repo, "config", "include.path", "mis ajustes/x y");
	assert.match(await cage(CLONE_COMMAND), /by a path that isn't whole/);
	git(repo, "config", "--unset", "include.path");
	// A repository put inside, with no line in .gitmodules.
	git(at, "init", "-q", "metido");
	commit(join(at, "metido"), "x");
	git(at, "add", "metido");
	assert.match(await cage(CLONE_COMMAND), /without its line in \.gitmodules/);
	assert.equal(
		readdirSync(at).some((name) => name.startsWith("clon")),
		false,
	);
});

it("goes on whole under another name, submodules too, and another clone beside it is another", options, async () => {
	const [outer, inner] = [made("mudanza").repo, made("mudanza-sub").repo];
	git(outer, "submodule", "-q", "add", `file://${inner}`, "sub");
	git(outer, "commit", "-qm", "sub");
	const at = join(SCRATCH, "s-mudanza");
	git(outer, "worktree", "add", "-q", "-b", "mudanza", at);
	git(at, "submodule", "-q", "update", "--init");
	const cage = cageOf(at);
	assert.match(await cage(CLONE_COMMAND), /^Made/);
	assert.equal(
		await cage(
			"mv clon viejo; cd viejo; git status --short; git -C sub status --short; git submodule status | cut -c1",
		),
		"",
	);
	assert.match(await cage(CLONE_COMMAND), /^Made/);
	assert.equal(
		await cage(
			"cd viejo/sub && echo 1 > uno && git add uno && git commit -qm uno && cd .. && git commit -qam uno && git status --short; git -C ../clon/sub log --format=%s -1; git -C sub rev-parse --absolute-git-dir",
		),
		`sin-subir\n${at}/viejo/.git/modules/sub`,
	);
});

it("tells whose folders go by a .git outside, and shows no hidden one that a clone names", options, async () => {
	const { repo } = made("cuenta");
	const folders = ["c-normal", "c-arbol", "c-vacia", "c-ajena"].map((name) => join(SCRATCH, name));
	const [own, tree, empty, sly] = folders as [string, string, string, string];
	git(HOME, "clone", "-q", repo, own);
	git(repo, "worktree", "add", "-q", tree);
	for (const each of [empty, sly]) mkdirSync(each);
	const said = await act(host, ["look", "all", ...folders, "/no/esta"], context);
	assert.deepEqual(reposIn(said), [join(repo, ".git")]);
	// What a session writes in its own .git shows it nothing: a person does, to read, and then git goes on.
	const hidden = join(HOME, ".oculto");
	git(HOME, "clone", "-q", "--bare", repo, hidden);
	writeFileSync(join(empty, "nada"), "");
	git(HOME, "clone", "-q", "--shared", hidden, sly);
	assert.match(await cageOf(sly)(`ls ${hidden}; git log --format=%s -1`), /No such file[\s\S]*\[128\]/);
	const opened = cageOf(sly, [{ what: hidden, mode: "read" }]);
	assert.equal(await opened("git log --format=%s -1; git commit -q --allow-empty -m x"), "sin-subir");
	assert.match(await opened(`echo x > ${hidden}/HEAD`), /Read-only/);
});
