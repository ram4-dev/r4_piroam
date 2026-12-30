// This plugin takes nothing away, and moves nothing. This fails as soon as its code gains a way to: the machine's script
// may use only the commands listed here, git only by those that read, and the rest of the code reaches no file.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, readdirSync, readFileSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { lookAt, readLook } from "../script.ts";
import { box, git, ID, put, repo, run } from "./repos.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const FILES = readdirSync(ROOT).filter((name) => /\.tsx?$/.test(name));
const code = (name: string) => readFileSync(`${ROOT}${name}`, "utf8");

/** What takes away, moves, writes or empties, in a shell, in git, in Node, in Pi's hosts and in Pi's stores. */
const FORBIDDEN = [
	/\b(rm|rmdir|unlink|shred|mv|truncate|dd|rsync|trash|tee|touch|mkdir|chmod|chown|ln|cp|install)\s+(-|["'$/~{.])/,
	/\bfind\b[^\n]*\s-(delete|ok|okdir|fprint0?|fls)\b/,
	/\bworktree["',\s]+(remove|prune|move|add|repair)\b/,
	/\bgit\b[^\n]*\s(clean|reset|checkout|switch|restore|gc|prune|push|fetch|pull|commit|add|merge|update-ref|reflog|config|init|clone)\b/,
	/\bstash["',\s]+(drop|clear|pop|apply|push|save)\b/,
	/\bbranch["',\s]+-/,
	/\b(rm|rmdir|unlink|rename|writeFile|appendFile|truncate|copyFile|cp|mkdir|symlink|chmod)(Sync)?\s*\(/,
	/node:fs/,
	/\benv\s*\.\s*(?!exec\b|XDG_CONFIG_HOME|PATH\b)\w+/,
	/\.(delete|remove|removeThing|removeWorkspace|archiveWorkspace|cleanup|clear)\s*\(/,
	/\b(DELETE|PATCH|PUT|POST)\b/,
];
const found = (text: string) => FORBIDDEN.filter((each) => each.test(text)).map(String);

it("has no way to take anything away", () => {
	assert.ok(FILES.includes("script.ts") && FILES.includes("look.ts") && FILES.includes("keeper.ts"));
	for (const name of FILES) assert.deepEqual(found(code(name)), [], name);
});

it("would see one that came", () => {
	for (const line of [
		'rm -rf "$ROOT"',
		"rmdir $x",
		'find "$ROOT" -type f -delete',
		'git -C "$at" worktree remove "$at"',
		'exec(["git", "worktree", "remove", folder])',
		"git branch -D x",
		"git clean -fdx",
		"await rm(folder, { recursive: true })",
		"await host.env.remove(folder)",
		'import { rm } from "node:fs/promises"',
		"tx.delete(notes, key)",
		"mv $a $b",
	])
		assert.notDeepEqual(found(line), [], line);
});

/** All the machine's script may call: none of them, as it calls them, changes a file. */
const READS = [
	"awk",
	"cat",
	"cut",
	"du",
	"env",
	"find",
	"grep",
	"id",
	"ls",
	"mount",
	"ps",
	"renice",
	"sed",
	"sh",
	"sleep",
	"sort",
	"tr",
	"uname",
];
const VERBS = [
	"config",
	"for-each-ref",
	"ls-files",
	"merge-base",
	"remote",
	"rev-list",
	"rev-parse",
	"status",
	"symbolic-ref",
	"worktree",
];

it("runs on the machine only commands that read", async () => {
	const b = await box();
	try {
		const [at, bin] = [join(b.at, ID), join(b.at, "bin")];
		repo(join(at, "app"));
		git(join(at, "app"), "worktree", "add", "-q", join(at, "linked"), "-b", "x");
		put(join(at, "loose"));
		mkdirSync(bin);
		const where = (name: string) => execFileSync("sh", ["-c", `command -v ${name}`], { encoding: "utf8" }).trim();
		for (const name of READS) symlinkSync(where(name), join(bin, name));
		// The one that could do more says what it is asked for.
		put(join(bin, "git"), `#!${where("sh")}\necho "$@" >> '${b.at}/asked'\nexec ${where("git")} "$@"\n`);
		chmodSync(join(bin, "git"), 0o755);
		const { stdout, stderr } = run(at, { sh: [where("dash")], only: bin });
		assert.doesNotMatch(stderr, /not found/);
		const told = readLook(stdout, at);
		assert.ok(typeof told !== "string");
		assert.deepEqual([told.repos.map(({ kind }) => kind).sort(), told.failed], [["clone", "inner"], []]);
		const asked = readFileSync(join(b.at, "asked"), "utf8").trim().split("\n");
		const verbs = asked.map((line) => line.replace(/^(--no-pager |-c \S+ |-C \S+ )*/, "").split(" ")[0]!);
		assert.deepEqual([...new Set(verbs)].sort(), VERBS);
		for (const line of asked)
			assert.doesNotMatch(
				line,
				/worktree (?!list)|remote (?!-v)|symbolic-ref (?!-q)|config (?!--name-only --get-regexp)/,
			);
	} finally {
		await b.close();
	}
});

it("writes nowhere but where it is lost", () => {
	const [, , look, , , , , repos] = lookAt("/x", "y", [], 1);
	const plain = `${look}${repos}`.replace(/^\s*#.*$/gm, "").replace(/'[^']*'/g, "''");
	for (const [, to] of plain.matchAll(/>>?\s*([^\s;)|]+)/g)) assert.match(to!, /^(\/dev\/null|&1)$/);
});

it("asks a machine for that script alone, and GitHub only to read", () => {
	const count = (what: RegExp) => FILES.flatMap((name) => [...code(name).matchAll(what)].map(() => name));
	assert.deepEqual(count(/\benv\s*\.\s*exec\(/g), ["look.ts"]);
	assert.match(code("look.ts"), /ask\(host, lookAt\(/);
	assert.deepEqual(count(/child_process/g), ["github.ts"]);
	assert.deepEqual(count(/\b(execFile|spawn|fork|execSync)\(/g), ["github.ts"]);
	assert.match(code("github.ts"), /"api", "--hostname", "github\.com", "--method", "GET"/);
});
