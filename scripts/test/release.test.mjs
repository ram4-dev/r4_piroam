// The release script over repositories of its own: a remote, and a clone that stands for `main`.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("../release.mjs", import.meta.url));

function repo(t) {
	const dir = mkdtempSync(join(tmpdir(), "release-"));
	t.after(() => rmSync(dir, { recursive: true, force: true }));
	const [remote, work] = [join(dir, "remote.git"), join(dir, "work")];
	const env = {
		...{ PATH: process.env.PATH, HOME: dir, GIT_CONFIG_NOSYSTEM: "1" },
		...{ GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" },
	};
	const run = (cwd, ...args) => execFileSync("git", args, { cwd, env, encoding: "utf8", stdio: "pipe" }).trim();
	const git = (...args) => run(work, ...args);
	const put = (path, text) => {
		mkdirSync(dirname(join(work, path)), { recursive: true });
		writeFileSync(join(work, path), text);
	};
	const logs = new Map();
	run(dir, "init", "-q", "--bare", "-b", "main", remote);
	run(dir, "clone", "-q", remote, work);
	git("switch", "-q", "-C", "main");
	put("package.json", '{"repository":"github:acme/plugins","peerDependencies":{"@earendil-works/pi-roam":"^1.10.0"}}');
	const push = (message) => {
		git("add", "-A");
		git("commit", "-qm", message);
		git("push", "-q", "origin", "HEAD:main");
	};
	return {
		...{ git, put, push },
		/** A version of a plugin as a PR leaves it; `says`: its entry, `null` none. */
		plugin(name, version, says = `Cambio ${version}.`) {
			const folder = `plugins/${name}`;
			if (says !== null) logs.set(name, `## [${version}]\n\n- ${says}\n\n${logs.get(name) ?? ""}`);
			put(`${folder}/plugin.json`, JSON.stringify({ name: `acme.${name}`, version, title: name }));
			put(`${folder}/README.md`, `# Plugin ${name}\n`);
			put(`${folder}/CHANGELOG.md`, `# Cambios\n\n${logs.get(name) ?? ""}`);
			push(`${name} ${version}`);
		},
		release(...args) {
			const output = join(dir, "output");
			writeFileSync(output, "");
			const { status, stdout, stderr } = spawnSync("node", [SCRIPT, ...args], {
				...{ cwd: work, encoding: "utf8", env: { ...env, GITHUB_OUTPUT: output } },
			});
			assert.equal(stderr, "");
			return { status, stdout, output: readFileSync(output, "utf8") };
		},
		/** What others see: the tags, and whether the channel is at `main`. */
		published: () => ({
			tags: run(remote, "tag", "--sort=v:refname").split("\n").filter(Boolean),
			stable: run(remote, "branch", "--list", "stable") !== "" && run(remote, "rev-parse", "stable"),
		}),
		remote: (...args) => run(remote, ...args),
	};
}
/** One with v0.0.1 out: `a` at 0.1.0 and `b` at 0.4.2. */
function released(t) {
	const r = repo(t);
	r.plugin("a", "0.1.0");
	r.plugin("b", "0.4.2");
	assert.equal(r.release("--publish").status, 0);
	return r;
}

test("the first release is v0.0.1, and tells what there is", (t) => {
	const r = repo(t);
	r.plugin("a", "0.1.0", null);
	const shown = r.release();
	assert.match(shown.stdout, /Saldría \*\*v0\.0\.1\*\*[\s\S]*- Plugin a 0\.1\.0/);
	assert.deepEqual(r.published(), { tags: [], stable: false }, "only shown: nothing is out");
	assert.equal(r.release("--publish").output, "version=v0.0.1\n");
	assert.deepEqual(r.published(), { tags: ["v0.0.1"], stable: r.git("rev-parse", "HEAD") });
});

test("the largest step of any plugin is the release's, with all their entries since the last one", (t) => {
	const r = released(t);
	r.plugin("a", "0.1.1", "Uno.");
	assert.match(r.release().stdout, /Saldría \*\*v0\.0\.2\*\*/);
	r.plugin("a", "0.1.2", "Dos.");
	r.plugin("b", "0.5.0", "Tres.");
	const { stdout } = r.release("--publish");
	assert.match(stdout, /Publicada \*\*v0\.1\.0\*\*/);
	assert.match(
		stdout,
		/## Plugin a 0\.1\.0 → 0\.1\.2\n\n- Dos\.\n- Uno\.\n\n## Plugin b 0\.4\.2 → 0\.5\.0\n\n- Tres\.\n/,
	);
	assert.doesNotMatch(stdout, /Cambio 0/, "what was out already isn't told again");
	assert.match(r.remote("tag", "-l", "--format=%(contents:body)", "v0.1.0"), /^## Plugin a/, "the tag has the notes");
	assert.equal(r.published().stable, r.git("rev-parse", "HEAD"));
});

test("a new plugin is a minor; one that asks for a newer Pi Roam says so", (t) => {
	const r = released(t);
	r.put(
		"package.json",
		'{"repository":"github:acme/plugins","peerDependencies":{"@earendil-works/pi-roam":"^1.12.0"}}',
	);
	r.plugin("c", "0.1.0");
	const { stdout } = r.release();
	assert.match(stdout, /v0\.1\.0/);
	assert.match(stdout, /Pide Pi Roam \^1\.12\.0/);
	assert.match(
		stdout,
		/\[Plugin c\]\(https:\/\/github\.com\/acme\/plugins\/blob\/v0\.1\.0\/plugins\/c\/README\.md\) 0\.1\.0/,
	);
});

test("nothing is out while no plugin has a new version, and one changed without it is told of", (t) => {
	const r = released(t);
	r.put("plugins/a/test/a.test.ts", "1");
	r.push("tests");
	const quiet = r.release("--publish");
	assert.match(quiet.stdout, /Nada para publicar/);
	assert.equal(quiet.output, "version=v0.0.1\n");
	assert.doesNotMatch(quiet.stdout, /Aviso/);
	r.put("plugins/a/web.ts", "1");
	r.push("code");
	assert.match(r.release().stdout, /Aviso: Plugin a cambió desde v0\.0\.1 y sigue en 0\.1\.0/);
	assert.deepEqual(r.published().tags, ["v0.0.1"]);
});

test("what breaks something waits to be confirmed, by its own number", (t) => {
	const r = released(t);
	r.plugin("a", "1.0.0");
	assert.match(r.release("--publish").stdout, /Publicada \*\*v0\.1\.0\*\*/, "a plugin's 1.0.0 breaks nothing");
	r.git("rm", "-rq", "plugins/b");
	r.push("no b");
	const refused = r.release("--publish");
	assert.equal(refused.status, 1);
	assert.match(refused.stdout, /v0\.2\.0 trae un cambio incompatible[\s\S]*Ya no están\n\n- Plugin b/);
	assert.equal(r.release("--publish", "--confirm", "v3.0.0").status, 1);
	assert.deepEqual(r.published().tags, ["v0.0.1", "v0.1.0"]);
	assert.equal(r.release("--publish", "--confirm", "v0.2.0").status, 0);
	assert.deepEqual(r.published().tags, ["v0.0.1", "v0.1.0", "v0.2.0"]);
});

test("v1.0.0 comes out only when it is asked for; from there on, what breaks something is a major", (t) => {
	const r = released(t);
	r.plugin("a", "0.1.1");
	assert.equal(r.release("--publish", "--confirm", "v1.0.0").status, 0);
	r.plugin("a", "1.0.0");
	r.plugin("a", "2.0.0");
	assert.match(r.release().stdout, /Saldría \*\*v1\.1\.0\*\*/, "from 0.1.1 it is no more than settled");
	r.release("--publish");
	r.plugin("a", "3.0.0");
	assert.match(r.release().stdout, /Saldría \*\*v2\.0\.0\*\*, con un cambio incompatible/);
});

test("a version without its entry, or older than the one out, is refused", (t) => {
	const r = released(t);
	r.plugin("a", "0.2.0", null);
	const missing = r.release();
	assert.equal(missing.status, 1);
	assert.match(missing.stdout, /Falta `## \[0\.2\.0\]` en plugins\/a\/CHANGELOG\.md/);
	r.plugin("a", "0.0.9");
	assert.match(r.release().stdout, /baja de 0\.1\.0 a 0\.0\.9/);
});

test("nothing is half out: not what isn't in main, nor over a channel somebody moved", (t) => {
	const r = released(t);
	r.plugin("a", "0.1.1");
	r.git("commit", "-q", "--allow-empty", "-m", "mine alone");
	assert.match(r.release("--publish").stdout, /Solo se publica lo que ya está en `main`/);
	r.git("push", "-q", "origin", "HEAD:stable");
	r.git("reset", "-q", "--hard", "origin/main");
	const refused = r.release("--publish");
	assert.equal(refused.status, 1);
	assert.match(refused.stdout, /No se publicó v0\.0\.2/);
	assert.deepEqual(r.published().tags, ["v0.0.1"]);
	assert.equal(r.git("tag"), "v0.0.1", "nor is its tag left behind here");
});
