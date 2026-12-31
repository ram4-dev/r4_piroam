// A worktree for each session opened with a repo, on a real server with real git: github.com is a folder of the test's
// own (`git-world.ts`), and every machine this device.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	renameSync,
	statSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import { BACKGROUND_CONTEXT as context, type SessionId, uuidv7, withTicks } from "@earendil-works/pi-roam/v1";
import { AgentConversation, ROOT_MAIN, SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import { Worktrees } from "../contract.server.ts";
import { type BalancerKind, BalancerKindV7, type MyTree } from "../contract.ts";
import { OWN } from "../own-script.ts";
import { BalancerStore } from "../store.ts";
import { treeTeller, treeText } from "../tree-prompt.ts";
import { ADD } from "../tree-scripts.ts";
import { branchOf, mayTry } from "../trees.ts";
import { gitWorld } from "./git-world.ts";
import { shared } from "./machines/contract.ts";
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
	says,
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
		assert.equal(second.wantsBranch, tree.branch);
		assert.equal(second.clone, tree.clone);
	});

	it("gets a branch that is neither on GitHub nor another session's, on any machine, nor two at once", async () => {
		await allow(await machine("galpon"));
		world.git(world.bare("acme/tienda"), "branch", "agent/issue-7-uno", "main");
		const asked = { name: "Uno", repo: "acme/tienda", issue: 7 };
		const made = await Promise.all(["taller", "galpon", "taller"].map((on) => opened({ ...asked, machine: on })));
		const trees = await Promise.all(made.map(({ session }) => settled(session)));
		assert.deepEqual(
			trees.map(({ branch }) => branch).sort(),
			[2, 3, 4].map((n) => `agent/issue-7-uno-${n}`),
		);
		for (const [at, { folder: where }] of made.entries()) {
			world.git(where!, "push", "-q", "-u", "origin", "HEAD");
			assert.equal(world.git(where!, "branch", "--show-current"), trees[at]!.branch);
		}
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
		assert.match((await toldIn(session, "worktree"))[0]!, /No copy of acme\/nada .* may not read acme\/nada/);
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
		assert.match((await toldIn(session, "worktree")).at(-1)!, /is a git clone/);
	});

	/** Another disk than the tests', where there is one. */
	const far = ["/dev/shm", "/tmp"].find((at) => existsSync(at) && statSync(at).dev !== statSync(tmpdir()).dev);
	it("gets it too with the clones on another disk than the sessions", { skip: far === undefined }, async () => {
		const clones = await mkdtemp(join(far!, "clones-"));
		try {
			symlinkSync(clones, join(folder, "ram4.balancer"));
			const { session, folder: at } = await opened({ repo: "acme/tienda" });
			const tree = await settled(session);
			assert.equal(tree.state, "ready", tree.why);
			assert.ok(existsSync(join(at!, "README.md")) && existsSync(join(clones, "repos/acme/tienda.git")));
		} finally {
			await rm(clones, { recursive: true, force: true });
		}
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

	/** The first copy is put in its folder, waits for `go`, and the script is killed before it answers. */
	const cutAfterMove = () => {
		stubGit("");
		writeFileSync(
			join(folder, "bin/mv"),
			`#!/bin/sh\nPATH="${PATH}" mv "$@" || exit 1\nif mkdir "${folder}/moved" 2>/dev/null; then while [ ! -e "${folder}/go" ]; do sleep 0.05; done; kill -9 $PPID; fi\n`,
			{ mode: 0o755 },
		);
		return {
			moved: () => eventually("it is in place", async () => existsSync(join(folder, "moved"))),
			go: () => writeFileSync(join(folder, "go"), ""),
		};
	};
	const lastTold = async (session: SessionId) => {
		await eventually("its agents were told", async () => (await toldIn(session, "worktree")).length > 0);
		return (await toldIn(session, "worktree")).at(-1)!;
	};

	it("tells a verifier the commit it is at, though the pull request went on before a cut was mended", async () => {
		const pull = (text: string) => {
			const commit = world.commit("acme/tienda", { "README.md": text }, "theirs");
			world.git(world.bare("acme/tienda"), "update-ref", "refs/pull/7/head", commit);
			return commit;
		};
		const { moved, go } = cutAfterMove();
		const first = pull("p1\n");
		const { session, folder: at } = await opened({ role: "verifier", repo: "acme/tienda", pr: 7 });
		await moved();
		const next = pull("p2\n");
		go();
		const tree = await settled(session);
		assert.equal(world.git(at!, "rev-parse", "HEAD"), first);
		assert.deepEqual([tree.state, tree.commit], ["ready", first]);
		assert.equal((await listed())[0]!.commit, first);
		await tell(session);
		const said = await lastTold(session);
		assert.ok(said.includes(`at the commit ${first}`), said);
		assert.ok(said.includes(`request 7 was ${next} when it was looked up. It is NOT at that one`), said);
	});

	it("doesn't say of a folder it can't see that it is empty, and finds what a cut try left there", async () => {
		const { moved, go } = cutAfterMove();
		const far = await machine("lejos");
		await allow(far, { priority: "high" });
		const { session, folder: at } = await opened({ name: "Uno", repo: "acme/tienda", issue: 3 });
		await moved();
		says(far, {}, "fails");
		go();
		const tree = await settled(session);
		assert.equal(tree.state, "unknown");
		const [row] = await listed();
		assert.deepEqual([row!.state, row!.clone, row!.branch, row!.commit], ["unknown", null, null, null]);
		await tell(session);
		const said = await lastTold(session);
		assert.match(said, /It is not known whether there is a copy/);
		says(far, {}, "works");
		await eventually("it was seen", async () => (await listed())[0]!.state === "ready");
		const [found] = await listed();
		assert.deepEqual(
			[found!.commit, found!.branch, found!.folder],
			[world.git(at!, "rev-parse", "HEAD"), "agent/issue-3-uno", at],
		);
	});

	it("finds the worktree of a try whose answer was lost when no other can be made", async () => {
		const { moved, go } = cutAfterMove();
		const { session, folder: at } = await opened({ role: "verifier", repo: "acme/tienda" });
		await moved();
		// GitHub has it no more: the next try is refused.
		renameSync(world.bare("acme/tienda"), `${world.bare("acme/tienda")}-gone`);
		go();
		const tree = await settled(session);
		assert.deepEqual([tree.state, tree.commit], ["ready", world.git(at!, "rev-parse", "HEAD")]);
		assert.equal(tree.how, "found");
	});

	const pulls = (...texts: string[]) =>
		texts.map((text) => {
			const commit = world.commit("acme/tienda", { "README.md": text }, "theirs");
			world.git(world.bare("acme/tienda"), "update-ref", "refs/pull/7/head", commit);
			return commit;
		});

	it("tells a verifier given a commit and a pull request which is the newest of it", async () => {
		const [old, newest] = pulls("p1\n", "p2\n");
		const { session } = await opened({ role: "verifier", repo: "acme/tienda", pr: 7, commit: old! });
		assert.equal((await settled(session)).commit, old);
		await tell(session);
		const said = await lastTold(session);
		assert.ok(said.includes(`look at the commit ${old}. It is at that one.`), said);
		assert.ok(said.includes(`The newest commit of the pull request 7 was ${newest} when it was looked up.`), said);
	});

	it("mends the clone with what its sessions read at each opening, also after GitHub went away in the middle", async () => {
		const [pull] = pulls("p1\n");
		const looks = await opened({ role: "verifier", repo: "acme/tienda", pr: 7 });
		const works = await opened({ repo: "acme/tienda", issue: 3 });
		await settled(looks.session);
		const { clone } = await settled(works.session);
		pulls("p2\n");
		await rm(clone, { recursive: true });
		const reads = async () => {
			try {
				for (const { folder: at } of [looks, works]) world.git(at!, "fsck");
				return world.git(looks.folder!, "log", "--format=%H", "-1") === pull;
			} catch {
				return false;
			}
		};
		// It gives the main branch, and no commit by its number.
		stubGit(
			`*"fetch -q origin ${pull}"*) touch "${folder}/asked"; echo "fatal: unable to access: Could not resolve host" >&2; exit 128 ;;`,
		);
		assert.equal((await settled((await opened({ repo: "acme/tienda" })).session)).state, "ready");
		await eventually("it was asked for", async () => existsSync(join(folder, "asked")));
		assert.equal(await reads(), false);
		process.env.PATH = PATH;
		assert.equal((await settled((await opened({ repo: "acme/tienda" })).session)).state, "ready");
		await eventually("it is mended", reads);
	});

	it("says what it is when the clone can't be mended: the session that opened has its copy", async () => {
		const first = await opened({ repo: "acme/tienda" });
		await settled(first.session);
		const seen: string[] = [];
		const log = mock.method(console, "error", (...said: unknown[]) => void seen.push(said.map(String).join(" ")));
		try {
			shared.balancerTestMachines!.cut = "One brought may tell of another";
			const { session, folder: at } = await opened({ repo: "acme/tienda" });
			assert.equal((await settled(session)).state, "ready");
			await eventually("it is noted", async () => seen.some((line) => line.includes("connection lost")));
			assert.deepEqual(
				seen
					.filter((line) => line.includes("connection lost"))
					.map((line) => line.split("\n")[0]!.replace(/^\S+ /, "")),
				[
					"balancer: what older sessions read was not brought to their clone; the next opening tries again: Error: connection lost",
				],
			);
			world.git(at!, "fsck");
		} finally {
			log.mock.restore();
		}
	});

	it("opens however many sessions of the repository are noted, and mends only for those that are there", async () => {
		const [pull] = pulls("p1\n");
		const looks = await opened({ role: "verifier", repo: "acme/tienda", pr: 7 });
		const { clone, commit } = await settled(looks.session);
		// More than a command takes: 3 MB.
		await asServer(async (ctx) => {
			const store = await ctx.get(BalancerStore, {});
			const { machine: on } = (await store.tree({ session: looks.session }, ctx))!;
			for (let at = 0; at < 600; at++) {
				const session = uuidv7() as SessionId;
				const row = { session, machine: on, folder: `/gone/${"x".repeat(5_000)}${at}`, repo: "acme/tienda" };
				await store.addTree({ row: { ...row, branch: "", commit, pr: 0 } }, ctx);
				await store.endTree({ session, state: "ready", why: "", commit }, ctx);
			}
		});
		await rm(clone, { recursive: true });
		const tree = await settled((await opened({ repo: "acme/tienda" })).session);
		assert.equal(tree.state, "ready", tree.why);
		await eventually("it is mended", async () => {
			try {
				return world.git(looks.folder!, "log", "--format=%H", "-1") === pull;
			} catch {
				return false;
			}
		});
	});

	it("tells only what is there when it sees later a folder its agents worked in", async () => {
		const { moved, go } = cutAfterMove();
		const far = await machine("lejos");
		await allow(far, { priority: "high" });
		const { session, folder: at } = await opened({ name: "Uno", repo: "acme/tienda", issue: 3 });
		await moved();
		says(far, {}, "fails");
		go();
		assert.equal((await settled(session)).state, "unknown");
		world.git(at!, "commit", "-q", "--allow-empty", "-m", "mine");
		world.git(at!, "checkout", "-q", "--detach");
		says(far, {}, "works");
		await eventually("it was seen", async () => (await listed())[0]!.state === "ready");
		const mine = world.git(at!, "rev-parse", "HEAD");
		assert.deepEqual([(await listed())[0]!.commit, (await listed())[0]!.branch], [mine, null]);
		await tell(session);
		const said = await lastTold(session);
		assert.ok(said.includes(`It was on no branch, at the commit ${mine}, when it was looked at.`), said);
		assert.doesNotMatch(said.split(" Work there;")[0]!, /from|made|asked|main|newest/);
	});

	it("never changes the branch of a folder its agents work in, however late a try goes on", async () => {
		// The first try stops as it is to make its branch, its link cut, and goes on after another made the worktree.
		stubGit(
			`*"update-ref refs/heads"*) if mkdir "${folder}/once" 2>/dev/null; then while [ ! -e "${folder}/go" ]; do sleep 0.05; done; PATH="${PATH}" git "$@"; r=$?; touch "${folder}/gone"; exit $r; fi ;;`,
		);
		const far = await machine("lejos");
		await allow(far, { priority: "high" });
		const { session, folder: at } = await opened({ name: "Uno", repo: "acme/tienda", issue: 6 });
		await eventually("it is stopped", async () => existsSync(join(folder, "once")));
		// The rest of what Pi does when that link is cut: another try, beside the one that goes on there.
		const clones = `${folder}/ram4.balancer/repos`;
		const start = world.git(world.bare("acme/tienda"), "rev-parse", "main");
		const making = `${folder}/scratch/.ram4.balancer/${session}.2`;
		execFileSync("sh", ["-c", ADD, "sh", clones, "acme/tienda", at!, making, start, "agent/issue-6-uno", OWN], {
			env: process.env,
		});
		world.git(at!, "switch", "-q", "-c", "mine");
		world.git(at!, "commit", "-q", "--allow-empty", "-m", "mine");
		writeFileSync(join(folder, "go"), "");
		const tree = await settled(session);
		assert.equal(world.git(at!, "branch", "--show-current"), "mine");
		assert.deepEqual([tree.state, tree.branch, tree.how], ["ready", "mine", "found"]);
		assert.equal(world.git(at!, "status", "--porcelain"), "");
	});

	it("says there is something else in the folder where there is", async () => {
		const go = slowGit();
		const { session, folder: at } = await opened({ repo: "acme/tienda" });
		writeFileSync(join(at!, "notes.txt"), "mine\n");
		go();
		const tree = await settled(session);
		assert.equal(tree.state, "other");
		assert.equal((await listed())[0]!.state, "other");
		assert.doesNotMatch(treeText(tree), /empty/);
		assert.deepEqual(readdirSync(at!), ["notes.txt"]);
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

it("tries again only once what a cut try runs there can't be alive, also after Pi began anew", () => {
	// `pi-env` kills it 30 seconds after it last heard of Pi, a machine of Radius after 60.
	const [now, longAgo] = [10_000_000, 0];
	assert.equal(mayTry(now - 60_000, longAgo, now), false);
	assert.equal(mayTry(now - 119_000, longAgo, now), false);
	assert.equal(mayTry(now - 120_000, longAgo, now), true);
	assert.equal(mayTry(longAgo, now - 60_000, now), false);
	assert.equal(mayTry(longAgo, now - 120_000, now), true);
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
