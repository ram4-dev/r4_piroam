// Git in a cage: whole in a clone of the session's own, also one that borrows its objects; and in a worktree, whose .git
// is others', only to read, with the two ways out that its agent is told of. What is the person's is compared byte by byte.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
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
		"cambiado\nmas\nsuyo\n3",
	);
	const said = await cage("git commit -qam x");
	const why = whyOf(said, now(at, join(repo, ".git"))) ?? "";
	assert.ok(why.includes(`to open ${join(repo, ".git")} for writing`) && why.includes(CLONE_COMMAND), said);
	// By itself: a clone with everything as it is, and the folder as it was.
	const files = bytesOf(at);
	assert.equal(await cage(CLONE_COMMAND), "");
	const clone = join(at, "clon");
	// What was staged is there, and is to be staged again.
	assert.equal(git(clone, "status", "--porcelain"), ' M base\n D borrado\n?? enlace\n?? "nue vo"\n?? preparado\n');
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
		assert.equal(await cage(CLONE_COMMAND), "", name);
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
			`echo y >> x; ${CLONE_COMMAND} && cd clon && git commit -qam y && git show --stat --format= HEAD | head -1`,
		),
		"parte/x | 1 +",
	);
	assert.equal(seen.at(-1)?.repo, join(repo, ".git"));
	assert.deepEqual(bytesOf(join(repo, ".git")), was);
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
