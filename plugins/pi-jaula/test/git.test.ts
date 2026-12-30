// The git of its own that a worktree gets (`own_git` in `enter.sh`): in a cage, cut at every step, with no room left, and
// in every kind of repository. The person's repository is looked at byte by byte: nothing is ever written in it.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
	chmodSync,
	cpSync,
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	realpathSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { after, before, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { Connection, piEnvDaemons, RemoteExecutionEnv } from "@earendil-works/pi-roam/v1/server";
import { keptTerminals, type MachineHost } from "@earendil-works/pi-roam/v1/server/environments";
import { ENTER } from "../cage/scripts.ts";
import { act, enter, type Plan } from "../door.ts";
import { furnish, HOME, madeUp, pause, SCRATCH, SKIP } from "./world.ts";

const options = { skip: SKIP };
let base: Connection;
let host: MachineHost;
const open: Connection[] = [];
const plans = new Set<string>();
before(() => {
	process.env.HOME = HOME;
	mkdirSync(HOME, { recursive: true });
	furnish();
	writeFileSync(
		join(HOME, ".gitconfig"),
		`${readFileSync(join(HOME, ".gitconfig"), "utf8")}[protocol "file"]\n\tallow = always\n`,
	);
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
		transport: (token, events) => enter(host, plan, token, events, () => undefined),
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
/** A repository with one commit pushed and one that isn't, some branches, packed, and a worktree of it. */
function made(name: string, ...init: string[]) {
	const [origin, repo, at] = [join(HOME, `${name}.git`), join(HOME, name), join(SCRATCH, `s-${name}`)];
	git(HOME, "init", "-q", "--bare", ...init, origin);
	git(HOME, "init", "-q", ...init, repo);
	commit(repo, "base");
	for (const branch of ["vieja", "otra"]) git(repo, "branch", branch);
	git(repo, "remote", "add", "origin", origin);
	git(repo, "push", "-q", "origin", "main");
	git(repo, "fetch", "-q");
	git(repo, "pack-refs", "--all");
	commit(repo, "sin-subir");
	git(repo, "worktree", "add", "-q", "-b", `rama-${name}`, at);
	return { origin, repo, at };
}
/** Work of every kind that isn't pushed: a commit, two stashes, what is staged, changed and new. */
function messUp(at: string) {
	commit(at, "suyo");
	for (const each of ["uno", "dos"]) {
		writeFileSync(join(at, "suyo"), each);
		git(at, "stash", "push", "-q", "-m", `guardado ${each}`);
	}
	writeFileSync(join(at, "preparado"), "preparado\n");
	git(at, "add", "preparado");
	writeFileSync(join(at, "base"), "cambiado\n");
	writeFileSync(join(at, "nuevo"), "nuevo\n");
}
/** All that somebody would miss in the folder `at`, as git tells it there. */
const workIn = (at: string): Record<string, string> => ({
	branch: git(at, "rev-parse", "--abbrev-ref", "HEAD"),
	log: git(at, "log", "--format=%H %s"),
	status: git(at, "status", "--porcelain"),
	staged: git(at, "ls-files", "--stage"),
	changes: git(at, "diff", "HEAD"),
	stashes: git(at, "stash", "list", "--format=%H %gs"),
	refs: git(at, "for-each-ref"),
});
const bytesOf = (repo: string): Record<string, string> => {
	const at = madeUp(repo);
	return Object.fromEntries(
		readdirSync(at, { recursive: true, withFileTypes: true }).map((entry) => {
			const path = join(entry.parentPath, entry.name);
			return [path, entry.isFile() ? readFileSync(path, "base64") : ""];
		}),
	);
};

it(
	"does in a cage all that is done with git every day, and the repository behind stays byte by byte",
	options,
	async () => {
		const { origin, repo, at } = made("diario");
		const other = join(SCRATCH, "ajena");
		git(repo, "worktree", "add", "-q", "-b", "ajena", other);
		const was = bytesOf(join(repo, ".git"));
		const cage = cageOf(at, [{ what: origin, mode: "write" }]);
		for (const command of [
			"git status --short",
			"echo b > b; git add b; git commit -qm b; git commit -q --amend -m b2",
			"git switch -q -c x origin/main; git switch -q rama-diario",
			"echo z >> b; git stash -q; git stash pop -q; git checkout -q b",
			"git fetch -q --prune; git rebase -q origin/main; git pull -q --no-rebase origin main",
			"git push -q -u origin rama-diario; git tag v1; git branch -D -q otra; git branch -m vieja nueva",
			"git config core.hooksPath .husky/_; git config --unset core.hooksPath",
			"git pack-refs --all; git gc -q; git fsck --strict --no-dangling",
			"git worktree add -q -b w2 ./w2; git worktree remove w2",
		])
			assert.equal(await cage(`set -e; ${command.replaceAll("; ", "\n")}`), "", command);
		assert.equal(git(origin, "log", "--format=%s", "rama-diario").split("\n")[0], "b2");
		for (const target of [`${repo}/.git/config`, `${repo}/.git/hooks/x`, `${repo}/.git/objects/x`])
			assert.match(await cage(`echo x > ${target}`), /Read-only/);
		await cage(`rm -rf "$HOME"; find ${repo} -delete`);
		assert.deepEqual(bytesOf(join(repo, ".git")), was);
		assert.equal(existsSync(join(at, "b")), false);
		// Whatever the person does there meanwhile replaces files, and opens nothing.
		git(repo, "config", "z.z", "1");
		git(repo, "branch", "nueva-de-la-persona");
		assert.match(
			await cage(`echo x >> ${repo}/.git/config; echo x > ${repo}/.git/HEAD`),
			/Read-only[\s\S]*Read-only/,
		);
	},
);

it(
	"reads a repository that doesn't show, without its worktree's branch, and one that names a stranger's gets nothing",
	options,
	async () => {
		const { repo } = made("oculta");
		const hidden = join(HOME, ".local/share/pi/ram4.balancer/repos/tienda.git");
		mkdirSync(dirname(hidden), { recursive: true });
		git(HOME, "clone", "-q", "--bare", repo, hidden);
		const at = join(SCRATCH, "s-verifier");
		git(hidden, "worktree", "add", "-q", "--detach", at, "main");
		const was = bytesOf(hidden);
		const cage = cageOf(at);
		assert.equal(
			await cage(
				"git status -sb; git log --format=%s; git switch -q -c n; git commit -q --allow-empty -m n; git fsck",
			),
			"## HEAD (no branch)\nsin-subir\nbase",
		);
		assert.match(
			await cage(`echo x > ${hidden}/objects/x; ls ${dirname(hidden)}/tienda.git`),
			/Read-only[\s\S]*objects$/,
		);
		assert.deepEqual(bytesOf(hidden), was);
		const sly = join(SCRATCH, "s-ajeno");
		mkdirSync(join(repo, ".git/worktrees/x"), { recursive: true });
		writeFileSync(join(repo, ".git/worktrees/x/commondir"), "../..\n");
		writeFileSync(join(repo, ".git/worktrees/x/gitdir"), "/otra/.git\n");
		mkdirSync(sly);
		const file = `gitdir: ${repo}/.git/worktrees/x\n`;
		writeFileSync(join(sly, ".git"), file);
		await cageOf(sly)("true");
		assert.equal(readFileSync(join(sly, ".git"), "utf8"), file);
	},
);

// --- Without a cage: the function alone, as the script has it.

const OWN = `set -u; umask 077
no() { printf 'JAULA-NO %s %s\\n' "$1" "$2"; exit 3; }
home=$(realpath -- "$HOME")
${ENTER.slice(ENTER.indexOf("# Sets `behind`"), ENTER.indexOf('if [ "$what" = shut ]'))}
own_git "$1"`;
const tools = () => join(dirname(madeUp(HOME)), "tools");
const PROGRAMS = [
	"git",
	"cp",
	"mv",
	"mkdir",
	"awk",
	"rm",
	"cat",
	"tac",
	"sync",
	"cksum",
	"ls",
	"realpath",
	"sed",
	"grep",
];
/** Its programs, that count and do what `how` says at the `nth`: `cut` ends everything there, as a machine that goes off. */
function toolsOf(): string {
	mkdirSync(tools(), { recursive: true });
	for (const name of PROGRAMS) {
		const real = execFileSync("sh", ["-c", `command -v ${name}`], { encoding: "utf8" }).trim();
		writeFileSync(
			join(tools(), name),
			`#!/bin/bash
[ "${name}:\${OLD_MV:-}" != mv:1 ] || case " $* " in *" --exchange "*) exit 1 ;; esac
n=$(wc -c <"$COUNT"); printf x >>"$COUNT"
if [ "$n" = "$NTH" ]; then
	case $HOW in
		before) kill -9 0 ;;
		full) echo "${name}: write error: No space left on device" >&2; exit 28 ;;
	esac
fi
${real} "$@"; code=$?
[ "$n:$HOW" != "$NTH:after" ] || kill -9 0
exit $code
`,
		);
		chmodSync(join(tools(), name), 0o755);
	}
	return tools();
}
function own(at: string, how = "", nth = -1, oldMv = false) {
	const count = join(dirname(madeUp(HOME)), "count");
	writeFileSync(count, "");
	const ran = spawnSync("setsid", ["--wait", "/bin/sh", "-c", OWN, "jaula", madeUp(at)], {
		encoding: "utf8",
		timeout: 30_000,
		env: {
			...{ HOME, COUNT: count, HOW: how, NTH: String(nth), OLD_MV: oldMv ? "1" : "", LC_ALL: "C" },
			PATH: how === "" && !oldMv ? process.env.PATH : `${toolsOf()}:${process.env.PATH}`,
		},
	});
	return { said: ran.stdout, steps: readFileSync(count, "utf8").length };
}

for (const oldMv of [false, true])
	it(
		`cut at any step${oldMv ? ", where mv can't exchange" : ""}, nothing is lost: it goes on the next time`,
		{ ...options, timeout: 600_000 },
		() => {
			const name = oldMv ? "corte-viejo" : "corte";
			const { repo, at } = made(name);
			messUp(at);
			const [was, bytes] = [workIn(at), bytesOf(join(repo, ".git"))];
			const saved = join(dirname(madeUp(HOME)), `${name}-antes`);
			cpSync(at, saved, { recursive: true });
			const again = () => {
				rmSync(madeUp(at), { recursive: true });
				cpSync(saved, at, { recursive: true, preserveTimestamps: true });
			};
			const { steps } = own(at, "none", -1, oldMv);
			assert.deepEqual(workIn(at), was);
			assert.ok(steps > 40, String(steps));
			let halfway = 0;
			// With the old mv only the end differs.
			for (let nth = oldMv ? steps - 12 : 0; nth < steps; nth++)
				for (const how of ["before", "after", "full"]) {
					again();
					const where = `${how} ${nth}`;
					const { said } = own(at, how, nth, oldMv);
					// As it is left, without anybody's help. Only an old mv has a moment without a .git, which the next time mends.
					if (existsSync(join(at, ".git"))) assert.deepEqual(workIn(at), was, where);
					else {
						assert.ok(oldMv && how !== "full" && existsSync(join(at, ".git.jaula/HEAD")), where);
						halfway++;
					}
					if (how === "full" && said !== "") assert.match(said, /^JAULA-NO (disk|git) /, where);
					assert.equal(own(at).said, "", where);
					assert.ok(existsSync(join(at, ".git/objects/info/alternates")), where);
					assert.equal(existsSync(join(at, ".git.jaula")), false, where);
					assert.deepEqual(workIn(at), was, where);
				}
			assert.equal(halfway > 0, oldMv);
			assert.deepEqual(bytesOf(join(repo, ".git")), bytes);
		},
	);

it("keeps its work whatever the person deletes in the repository behind, also with git gc --prune=now", options, () => {
	const { repo, at } = made("poda");
	messUp(at);
	const work = () => {
		const { refs: _, ...rest } = workIn(at);
		return rest;
	};
	const was = work();
	own(at);
	git(repo, "reset", "-q", "--hard", "origin/main");
	rmSync(madeUp(join(repo, ".git/worktrees")), { recursive: true });
	git(repo, "branch", "-q", "-D", "rama-poda");
	git(repo, "stash", "clear");
	git(repo, "reflog", "expire", "--expire=now", "--all");
	git(repo, "gc", "-q", "--prune=now");
	assert.deepEqual(work(), was);
	git(at, "stash", "pop", "-q", "stash@{1}");
	git(at, "fsck", "--strict");
	git(at, "fetch", "-q");
	git(at, "gc", "-q");
});

it("does it in every kind of repository, and in the middle of a merge or a rebase", options, () => {
	const check = (at: string, then: () => void = () => {}) => {
		const was = workIn(at);
		assert.equal(own(at).said, "", at);
		assert.deepEqual(workIn(at), was, at);
		assert.ok(existsSync(join(at, ".git/objects/info/alternates")), at);
		assert.equal(git(at, "fsck", "--strict", "--no-dangling"), "", at);
		commit(at, "despues");
		then();
	};
	for (const [name, ...init] of [
		["tablas", "--ref-format=reftable"],
		["sha", "--object-format=sha256"],
	] as const) {
		const { at } = made(name, ...init);
		messUp(at);
		check(at);
	}
	const { origin, repo } = made("tipos");
	commit(repo, "otro-mas");
	git(repo, "push", "-q", "origin", "main");
	for (const [name, ...how] of [
		["corto", "--depth=1"],
		["parcial", "--filter=blob:none"],
		["prestado", "--shared"],
	] as const) {
		git(origin, "config", "uploadpack.allowFilter", "true");
		git(HOME, "clone", "-q", ...how, name === "prestado" ? origin : `file://${origin}`, join(HOME, name));
		const at = join(SCRATCH, `s-${name}`);
		git(join(HOME, name), "worktree", "add", "-q", "-b", name, at);
		check(at, () => git(at, "push", "-q", "origin", name));
	}
	const clash = (name: string, how: "merge" | "rebase") => {
		const { at } = made(name);
		commit(at, "choque");
		git(at, "switch", "-q", "-c", "aparte", "HEAD~1");
		writeFileSync(join(at, "choque"), "distinto\n");
		git(at, "add", "choque");
		git(at, "commit", "-qm", "distinto");
		assert.throws(() => git(at, how, `rama-${name}`));
		const was = workIn(at);
		assert.equal(own(at).said, "");
		assert.deepEqual(workIn(at), was);
		writeFileSync(join(at, "choque"), "resuelto\n");
		git(at, "add", "choque");
		git(at, "-c", "core.editor=true", how, "--continue");
		assert.equal(git(at, "status", "--porcelain"), "");
		assert.equal(git(at, "rev-parse", "--abbrev-ref", "HEAD"), "aparte\n");
	};
	clash("a-medias", "merge");
	clash("a-medias-dos", "rebase");
	// With no commit yet, and one whose hooks and ignored files are the repository's.
	const empty = join(HOME, "vacio");
	git(HOME, "init", "-q", empty);
	writeFileSync(join(empty, ".git/info/exclude"), "ignorado\n");
	const at = join(SCRATCH, "s-vacio");
	git(empty, "worktree", "add", "-q", "--orphan", "-b", "nada", at);
	writeFileSync(join(at, "ignorado"), "x");
	assert.equal(own(at).said, "");
	assert.equal(git(at, "status", "--porcelain"), "");
	commit(at, "primero");
	assert.ok(realpathSync(at).startsWith(realpathSync(HOME)));
});
