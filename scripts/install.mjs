// Installs the whole repository, as it is committed, on an empty Pi, with every plugin on: one that doesn't build stops
// the page of all the others, and `pi-roam plugin check` only reads them.
//
//   node scripts/install.mjs <the pi-roam command>
import { execFileSync } from "node:child_process";
import { globSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const pi = resolve(process.argv[2] ?? "pi-roam");
const at = mkdtempSync(join(tmpdir(), "install-"));
const [repo, data] = [join(at, "repo"), join(at, "pi")];
const run = (...args) =>
	execFileSync(pi, [...args, "--dir", data], { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });

try {
	// A copy: what a Pi gets, without the `node_modules` one works with.
	execFileSync("git", ["clone", "--quiet", fileURLToPath(new URL("..", import.meta.url)), repo]);
	run("start", "--port", process.env.PORT ?? "4790");
	const names = globSync(join(repo, "plugins/*/plugin.json")).map(
		(file) => JSON.parse(readFileSync(file, "utf8")).name,
	);
	run("plugin", "install", repo, "--yes");
	run("plugin", "on", ...names);
	const { plugins } = JSON.parse(run("plugin", "list", "--json"));
	const states = names.map((name) => [name, plugins.find((each) => each.name === name)?.state ?? "missing"]);
	const down = states.filter(([, state]) => state !== "loaded");
	for (const [name, state] of down) console.error(`${name}: ${JSON.stringify(state)}`);
	if (down.length > 0) process.exitCode = 1;
	else console.log(`Los ${names.length} plugins se instalan y quedan andando.`);
} catch (error) {
	// What the command said of it: which plugin, and where.
	console.error(error.stdout || error.message);
	process.exitCode = 1;
} finally {
	try {
		run("stop");
	} catch {}
	rmSync(at, { recursive: true, force: true });
}
