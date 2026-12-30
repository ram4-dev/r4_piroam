// The git of its own that a worktree gets, in a cage. The repository behind is looked at byte by byte: nothing is ever
// written in it.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { after, before, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { Connection, piEnvDaemons, RemoteExecutionEnv } from "@earendil-works/pi-roam/v1/server";
import { keptTerminals, type MachineHost } from "@earendil-works/pi-roam/v1/server/environments";
import { act, enter, type Plan } from "../door.ts";
import { bytesOf, git, made, settle } from "./repos.ts";
import { HOME, madeUp, pause, SCRATCH, SKIP } from "./world.ts";

const options = { skip: SKIP };
let base: Connection;
let host: MachineHost;
const open: Connection[] = [];
const plans = new Set<string>();
before(() => {
	settle();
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
