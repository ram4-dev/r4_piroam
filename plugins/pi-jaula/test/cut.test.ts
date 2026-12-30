// How a worktree gets its git, without a cage: cut at every step, with no room left, and in every kind of repository.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { after, before, it } from "node:test";
import { bytesOf, commit, git, made, messUp, own, settle, workIn } from "./repos.ts";
import { HOME, madeUp, SCRATCH, SKIP } from "./world.ts";

const options = { skip: SKIP };
before(settle);
after(() => {
	spawnSync("chmod", ["-R", "u+rwX", madeUp(HOME)]);
	rmSync(dirname(madeUp(HOME)), { recursive: true, force: true });
});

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

it("takes what somebody commits there while it is made", options, () => {
	const { at } = made("mientras");
	messUp(at);
	const saved = join(dirname(madeUp(HOME)), "mientras-antes");
	cpSync(at, saved, { recursive: true });
	const { steps } = own(at, "none");
	for (let nth = 3; nth < steps - 12; nth += 5) {
		rmSync(madeUp(at), { recursive: true });
		cpSync(saved, at, { recursive: true, preserveTimestamps: true });
		const before = git(at, "log", "--format=%s").split("\n").length;
		assert.equal(own(at, "meanwhile", nth).said, "", String(nth));
		assert.ok(existsSync(join(at, ".git/objects/info/alternates")), String(nth));
		assert.equal(git(at, "log", "--format=%s").split("\n").length, before + 1, String(nth));
		assert.equal(git(at, "log", "-1", "--format=%s"), "afuera\n");
		assert.equal(git(at, "status", "--porcelain"), " M base\n?? nuevo\n");
	}
});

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
});
