// A worktree for each session opened with a repo, on a real server with real git: github.com is a folder of the test's
// own (`git-world.ts`), and every machine this device.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context, type SessionId, uuidv7, withTicks } from "@earendil-works/pi-roam/v1";
import { AgentConversation, ROOT_MAIN, SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import { Worktrees } from "../contract.server.ts";
import { type BalancerKind, BalancerKindV7, type MyTree } from "../contract.ts";
import { BalancerStore } from "../store.ts";
import { treeTeller } from "../tree-prompt.ts";
import { branchOf } from "../trees.ts";
import { gitWorld } from "./git-world.ts";
import {
	allow,
	asAgents,
	asker,
	asOwner,
	asServer,
	close,
	eventually,
	finish,
	folder,
	machine,
	opened,
	restart,
	start,
	t,
	tell,
	through,
} from "./world.ts";

// Read as the plugin is loaded: it looks again as often as a test can wait, and holds a request that long.
process.env.RAM4_BALANCER_LOOK_MS = "150";
process.env.RAM4_BALANCER_HOLD_MS = "1500";

let world: ReturnType<typeof gitWorld>;
const { PATH } = process.env;

beforeEach(async () => {
	await start();
	world = gitWorld(join(folder, "git"));
	Object.assign(process.env, world.env);
	world.repo("acme/tienda", { "README.md": "one\n" });
	await allow(await machine("taller"));
	await finish();
});
afterEach(async () => {
	process.env.PATH = PATH;
	for (const name of Object.keys(world?.env ?? {})) delete process.env[name];
	await close();
});

const treeOf = (session: SessionId, left = false) => asAgents(session, (use, ctx) => use.myWorktree({ left }, ctx));
const settled = async (session: SessionId): Promise<MyTree> => {
	let tree: MyTree | null = null;
	await eventually("its worktree is over", async () => {
		tree = await treeOf(session);
		return tree !== null && tree.state !== "making";
	});
	return tree!;
};
const book = <T>(fn: (book: NonNullable<Awaited<ReturnType<typeof theBook>>>) => Promise<T>) =>
	theBook().then((held) => fn(held!));
const theBook = async () => (await t.host.registry(Worktrees, context)).value;
const listed = () => asServer((root) => book((held) => held.list(root)));
/** What the model was told in `section`, the newest last. */
const toldIn = (session: SessionId, section: string) =>
	asServer(async (ctx) => {
		const read = withTicks(await ctx.get(AgentConversation, { session, conversation: ROOT_MAIN }), "read")!;
		const { items } = await read.entries({ limit: 100, order: "ascending" }, ctx);
		return (items as { model?: { role: string; sections?: Record<string, string | null> }[] }[]).flatMap(
			({ model }) =>
				(model ?? []).flatMap(({ role, sections }) => {
					const text = role === "system" ? sections?.[section] : undefined;
					return text == null ? [] : [text];
				}),
		);
	});
const heard = (session: SessionId) =>
	asServer(async (ctx) => {
		const { answers } = await (await ctx.get(SessionControl, { session })).answer({ entries: 50 }, ctx);
		return answers.filter(({ author }) => author != null && "name" in author && author.name === "Balancer").length;
	});
/** Git that does what the shell's `when` says for the arguments it names, and then what it always does. */
const stubGit = (when: string) => {
	const bin = join(folder, "bin");
	mkdirSync(bin);
	const text = `#!/bin/sh\ncase "$*" in ${when} esac\nPATH="${PATH}" exec git "$@"\n`;
	writeFileSync(join(bin, "git"), text, { mode: 0o755 });
	process.env.PATH = `${bin}:${PATH}`;
};
/** Git that waits before a fetch until what this answers is called. */
const slowGit = () => {
	stubGit(`*" fetch "*) while [ ! -e "${folder}/go" ]; do sleep 0.05; done ;;`);
	return () => writeFileSync(join(folder, "go"), "");
};

describe("a session opened with a repo", () => {
	it("starts in a worktree of its own, on its own branch, and its agents are told before they begin", async () => {
		const { session, folder: at } = await opened({
			name: "Arreglar el #12: Carrito vacío",
			repo: "Acme/Tienda",
			issue: 12,
		});
		assert.equal(at, `${folder}/scratch/${session}`);
		await tell(session);
		const tree = await settled(session);
		assert.equal(tree.state, "ready", tree.why);
		assert.equal(tree.branch, "agent/issue-12-arreglar-el-carrito-vacio");
		assert.equal(world.git(at!, "branch", "--show-current"), tree.branch);
		assert.equal(readFileSync(join(at!, "README.md"), "utf8"), "one\n");
		assert.equal(tree.clone, `${folder}/ram4.balancer/repos/acme/tienda.git`);
		await eventually("its agents were told", async () => (await toldIn(session, "worktree")).length > 0);
		const said = await toldIn(session, "worktree");
		assert.equal(said.length, 1);
		assert.ok(said[0]!.includes(at!) && said[0]!.includes(tree.branch) && said[0]!.includes("acme/tienda"));
		assert.equal(await heard(session), 0);
		// The one more of the issue gets another branch of the same clone.
		const other = await opened({ name: "Arreglar el #12: Carrito vacío", repo: "acme/tienda", issue: 12 });
		const second = await settled(other.session);
		assert.equal(second.branch, `${tree.branch}-2`);
		assert.equal(second.instead, tree.branch);
		assert.equal(second.clone, tree.clone);
	});

	it("is at the commit a verifier is to look at, on no branch", async () => {
		const old = world.git(world.bare("acme/tienda"), "rev-parse", "main");
		world.commit("acme/tienda", { "README.md": "two\n" });
		const { session, folder: at } = await opened({ role: "verifier", repo: "acme/tienda", commit: old, issue: 12 });
		const tree = await settled(session);
		assert.deepEqual([tree.state, tree.commit, tree.branch], ["ready", old, ""]);
		assert.equal(world.git(at!, "branch", "--show-current"), "");
	});

	it("opens in its empty folder all the same when there can be none, and is told why", async () => {
		const { session, folder: at } = await opened({ repo: "acme/nada" });
		await tell(session);
		const tree = await settled(session);
		assert.equal(tree.state, "none");
		assert.deepEqual(readdirSync(at!), []);
		await eventually("its agents were told", async () => (await toldIn(session, "worktree")).length > 0);
		assert.match((await toldIn(session, "worktree"))[0]!, /No worktree of acme\/nada .* may not read acme\/nada/);
		const strange = await opened({ repo: "../tienda" });
		assert.match((await settled(strange.session)).why, /no repository of GitHub/);
		assert.ok(!existsSync(join(folder, "ram4.balancer/tienda.git")));
	});

	it("doesn't wait for a long clone: it is told it is coming, and hears when it is there", async () => {
		const go = slowGit();
		const { session, folder: at } = await opened({ repo: "acme/tienda" });
		assert.deepEqual(readdirSync(at!), []);
		await tell(session);
		await eventually("it was told", async () => (await toldIn(session, "worktree")).length > 0);
		assert.match((await toldIn(session, "worktree"))[0]!, /still being made/);
		assert.equal(await heard(session), 0);
		go();
		assert.equal((await settled(session)).state, "ready");
		await eventually("it heard", async () => (await heard(session)) === 1);
		assert.ok(existsSync(join(at!, "README.md")));
		assert.match((await toldIn(session, "worktree")).at(-1)!, /is a git worktree/);
	});

	it("gets it after its machine cut it off in the middle", async () => {
		// The first fetch kills the script that runs it, as a machine that goes away does.
		stubGit(
			`*" fetch "*) [ -e "${folder}/cut" ] || { touch "${folder}/cut"; kill -9 $(ps -o ppid= -p $PPID) $PPID; exit 1; } ;;`,
		);
		const { session, folder: at } = await opened({ repo: "acme/tienda" });
		const tree = await settled(session);
		assert.equal(tree.state, "ready", tree.why);
		assert.ok(existsSync(join(folder, "cut")) && existsSync(join(at!, "README.md")));
	});

	it("gets it after the server stopped in the middle", async () => {
		const go = slowGit();
		const { session, folder: at } = await opened({ repo: "acme/tienda" });
		await new Promise((resolve) => setTimeout(resolve, 500));
		await restart();
		go();
		assert.equal((await settled(session)).state, "ready");
		assert.ok(existsSync(join(at!, "README.md")));
	});

	it("has none where it is off, not wanted, in a folder asked for, or without a repo", async () => {
		const none = async (asked: Parameters<typeof opened>[0]) => {
			const { session, folder: at } = await opened(asked);
			assert.equal(await treeOf(session), null);
			return at!;
		};
		assert.deepEqual(readdirSync(await none({ repo: "acme/tienda", worktree: false })), []);
		assert.deepEqual(readdirSync(await none({})), []);
		assert.equal(await none({ repo: "acme/tienda", folder }), folder);
		await asOwner((edit, ctx) => edit.setWorktrees({ on: false }, ctx));
		assert.deepEqual(readdirSync(await none({ repo: "acme/tienda" })), []);
		await restart();
		assert.deepEqual(readdirSync(await none({ repo: "acme/tienda" })), []);
		await asOwner((edit, ctx) => edit.setWorktrees({ on: true }, ctx));
		assert.equal((await settled((await opened({ repo: "acme/tienda" })).session)).state, "ready");
		assert.equal((await listed()).length, 1);
	});

	it("gets one on this device itself, as Pi connects to it", async () => {
		const device = (await asAgents(asker, (use, ctx) => use.machines({}, ctx))).machines.find(
			({ name }) => name === "This device",
		)!;
		await allow(device.machine, { priority: "high", minRamGb: 0, minDiskGb: 0, brake: false });
		const { session, folder: at, machine: on } = await opened({ repo: "acme/tienda", issue: 5 });
		assert.equal(on, "This device");
		const tree = await settled(session);
		assert.equal(tree.state, "ready", tree.why);
		assert.ok(tree.clone.startsWith(`${t.home}/`) && existsSync(join(at!, "README.md")));
	});

	it("gets one too when who asks holds the version before", async () => {
		through(BalancerKindV7 as unknown as typeof BalancerKind);
		const { session } = await opened({ repo: "acme/tienda" });
		await eventually("it is ready", async () =>
			(await listed()).some((row) => row.session === session && row.state === "ready"),
		);
	});
});

it("notes each for who cleans up, through a restart and after its session is deleted", async () => {
	const { session, folder: at } = await opened({ name: "Uno", repo: "acme/tienda", issue: 3 });
	await settled(session);
	const commit = world.git(world.bare("acme/tienda"), "rev-parse", "main");
	await asServer((root) => book((held) => held.pull(session, "Acme/Tienda", 9, root)));
	await asServer((root) => book((held) => held.pull(session, "acme/otra", 10, root)));
	await restart();
	await asServer(async (ctx) => (await ctx.get(BalancerStore, {})).forget({ session }, ctx));
	const [row, ...others] = await listed();
	const { machine: on, at: since, ...rest } = row!;
	assert.ok(on !== "" && since > 0 && others.length === 0);
	assert.deepEqual(rest, {
		...{ session, folder: at, folderBy: "pi", state: "ready", repo: "acme/tienda", main: "main", pr: 9 },
		...{ clone: `${folder}/ram4.balancer/repos/acme/tienda.git`, branch: "agent/issue-3-uno", commit },
	});
	await asServer((root) => book((held) => held.forget(session, root)));
	assert.deepEqual(await listed(), []);
	assert.ok(existsSync(join(at!, "README.md")), "nothing is deleted");
});

it("names a branch by the issue and a few words of the session's name", () => {
	const session = uuidv7() as SessionId;
	const end = session.slice(-6);
	assert.equal(
		branchOf({ issue: 170 }, "#170 Balancer: worktree propio (Ñandú)", session),
		"agent/issue-170-balancer-worktree-propio-nandu",
	);
	assert.equal(branchOf({ issue: 7 }, "Issue 7", session), "agent/issue-7");
	assert.equal(branchOf({}, "Mirar los logs", session), `agent/mirar-los-logs-${end}`);
	assert.equal(branchOf({}, "日本", session), `agent/${end}`);
	assert.ok(branchOf({}, "palabra ".repeat(30), session).length < 60);
	assert.equal(branchOf({ role: "verifier", issue: 7 }, "x", session), "");
	assert.equal(branchOf({ pr: 7 }, "x", session), "");
});

it("asks no more once it is over, and once for a session with none", async () => {
	let asked = 0;
	const teller = treeTeller(100);
	const ask = async () => {
		asked++;
		return null;
	};
	const stopped = () => {};
	assert.equal(await teller({ ask, stopped }), undefined);
	await teller({ ask, stopped });
	assert.equal(asked, 1);
	// Left waiting by a request that was stopped, the next one waits again.
	const other = treeTeller(10_000);
	const making = async () => ({ state: "making" }) as MyTree;
	await assert.rejects(
		other({
			ask: making,
			stopped: () => {
				throw new Error("stopped");
			},
		}),
		/stopped/,
	);
});
