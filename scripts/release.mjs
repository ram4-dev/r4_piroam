// The repository's releases: one version for all the plugins, made of theirs. A release is a tag on a commit of `main`
// and the `stable` branch moved to it, which a Pi installed from `@stable` follows.
//
//   node scripts/release.mjs                          what would come out now; changes nothing
//   node scripts/release.mjs --publish [--confirm vX.Y.Z]   what the Release workflow runs
//
// Which version comes next is the largest step any plugin took since the last one: a plugin's own version, in its
// plugin.json, is the only thing a person writes. It only goes forward: Pi Roam can't open with an older version what a
// newer one stored, so a bad release is mended by the next.
import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";

const CHANNEL = "stable";
const FIRST = "v0.0.1";
const SETTLED = "v1.0.0";
const VERSION = /^v?(\d+)\.(\d+)\.(\d+)$/;
/** What of a plugin's folder changes nothing for who uses it. */
const QUIET = /^(test|docs)\/|^(README|CHANGELOG)\.md$|^package-lock\.json$|^tsconfig\.json$|^biome\.json$/;
const LEVELS = ["major", "minor", "patch"];

const args = process.argv.slice(2);
const confirmed = args.includes("--confirm") ? (args[args.indexOf("--confirm") + 1] ?? "") : undefined;

const git = (...rest) =>
	execFileSync("git", rest, { encoding: "utf8", maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "pipe"] }).trim();
/** A file as it is at `ref`; `undefined`: it isn't there. */
const fileAt = (ref, path) => {
	try {
		return git("show", `${ref}:${path}`);
	} catch {
		return undefined;
	}
};
const say = (text) => {
	console.log(text);
	if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n\n`);
};
const warn = (text) => console.log(process.env.GITHUB_ACTIONS ? `::warning title=Release::${text}` : `Aviso: ${text}`);
/** For the workflow's next step. */
const answer = (version) => {
	if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `version=${version}\n`);
};
const fail = (text) => {
	say(text);
	if (process.env.GITHUB_ACTIONS) console.log(`::error title=Release::${text.split("\n")[0]}`);
	process.exit(1);
};

const numbers = (version) => {
	const found = VERSION.exec(version);
	if (found === null) fail(`${version}: no es una versión x.y.z.`);
	return found.slice(1).map(Number);
};
/** The step from one version to a later one; `undefined`: the same; `"back"`: an older one. */
const stepOf = (from, to) => {
	const [old, now] = [numbers(from), numbers(to)];
	const at = now.findIndex((part, index) => part !== old[index]);
	if (at === -1) return undefined;
	// A plugin's 1.0.0 says it is settled, not that it breaks something.
	return now[at] < old[at] ? "back" : at === 0 && old[0] === 0 ? "minor" : LEVELS[at];
};
const after = (version, level) => {
	const [major, minor, patch] = numbers(version);
	// Until 1.0.0 what breaks something takes the middle number, as in every 0.x.
	if (level === "major" && major > 0) return `v${major + 1}.0.0`;
	return level !== "patch" ? `v${major}.${minor + 1}.0` : `v${major}.${minor}.${patch + 1}`;
};

/** Every plugin at `ref`, by folder: its version and the name its README gives it. */
const pluginsAt = (ref) =>
	new Map(
		git("ls-tree", "-r", "--name-only", ref, "--", "plugins")
			.split("\n")
			.filter((path) => /^plugins\/[^/]+\/plugin\.json$/.test(path))
			.map((path) => {
				const folder = path.slice(0, -"/plugin.json".length);
				const { version, title, name } = JSON.parse(fileAt(ref, path));
				const heading = /^# (.+)$/m.exec(fileAt(ref, `${folder}/README.md`) ?? "")?.[1];
				return [folder, { version, title: heading ?? title ?? name }];
			}),
	);
/** What a CHANGELOG says of the versions after `since`, as one; `undefined`: it has nothing of `version`. */
const entriesSince = (changelog, version, since) => {
	const entries = changelog
		.split(/^(?=## )/m)
		.map((part) => ({ of: /^## \[([^\]]+)\]/.exec(part)?.[1], text: part.replace(/^.*\n?/, "").trim() }))
		.filter(({ of }) => of !== undefined);
	if (!entries.some(({ of }) => of === version)) return undefined;
	const end = entries.findIndex(({ of }) => of === since);
	const chosen = end === -1 ? entries.filter(({ of }) => of === version) : entries.slice(0, end);
	return chosen
		.map(({ text }) => text.replace(/^#+ (.+)$/gm, "**$1**"))
		.reduce((all, text) => `${all}${text.startsWith("- ") ? "\n" : "\n\n"}${text}`);
};

git("fetch", "--quiet", "--tags", "origin", "+refs/heads/main:refs/remotes/origin/main");
const last = git("tag", "--list", "--sort=-v:refname", "v*")
	.split("\n")
	.find((name) => VERSION.test(name));
const now = pluginsAt("HEAD");
const before = last === undefined ? new Map() : pluginsAt(last);

const missing = [];
const changes = [];
for (const [folder, { version, title }] of now) {
	const old = before.get(folder);
	const step = old === undefined ? "minor" : stepOf(old.version, version);
	if (step === "back")
		missing.push(`${title} baja de ${old.version} a ${version}: una versión publicada no vuelve atrás.`);
	else if (step !== undefined) {
		const entries = entriesSince(fileAt("HEAD", `${folder}/CHANGELOG.md`) ?? "", version, old?.version);
		// The first release tells what there is, not how each plugin came to be.
		if (entries === undefined && last !== undefined)
			missing.push(`Falta \`## [${version}]\` en ${folder}/CHANGELOG.md.`);
		changes.push({ folder, title, step, isNew: old === undefined, from: old?.version, to: version, entries });
	}
}
const gone = [...before].filter(([folder]) => !now.has(folder)).map(([, { title }]) => title);
if (missing.length > 0) fail(`No se puede publicar.\n\n${missing.map((each) => `- ${each}`).join("\n")}`);

if (last !== undefined) {
	const files = git("diff", "--name-only", "--no-renames", last, "HEAD", "--", "plugins").split("\n").filter(Boolean);
	for (const [folder, { version, title }] of now) {
		if (changes.some((each) => each.folder === folder)) continue;
		if (files.some((path) => path.startsWith(`${folder}/`) && !QUIET.test(path.slice(folder.length + 1))))
			warn(`${title} cambió desde ${last} y sigue en ${version}. Si se nota al usarlo, le falta subir la versión.`);
	}
}

const level = gone.length > 0 ? "major" : LEVELS.find((each) => changes.some(({ step }) => step === each));
if (level === undefined) {
	answer(last);
	say(`Nada para publicar: ningún plugin cambió de versión desde ${last}.`);
	process.exit(0);
}
// Nobody but the owner can say that it is settled: 1.0.0 comes out when it is asked for.
const settles = confirmed === SETTLED && last?.startsWith("v0.");
const next = last === undefined ? FIRST : settles ? SETTLED : after(last, level);

const { repository } = JSON.parse(fileAt("HEAD", "package.json") ?? "{}");
const page = `https://github.com/${String(repository).replace(/^github:/, "")}`;
const needs = (ref) => JSON.parse(fileAt(ref, "package.json") ?? "{}").peerDependencies?.["@earendil-works/pi-roam"];
const newPlugins = changes.filter(({ isNew }) => isNew);
const updated = changes.filter(({ isNew }) => !isNew);
const list = (title, lines) => (lines.length === 0 ? [] : [`## ${title}\n\n${lines.join("\n")}`]);
const notes = [
	...(last !== undefined && needs(last) !== needs("HEAD")
		? [`**Pide Pi Roam ${needs("HEAD")}.** Antes, ${needs(last)}.`]
		: []),
	...list(
		"Ya no están",
		gone.map((title) => `- ${title}`),
	),
	...(last === undefined
		? list(
				"Plugins",
				newPlugins.map(({ title, to }) => `- ${title} ${to}`),
			)
		: list(
				"Nuevos",
				newPlugins.map(({ title, to, folder }) => `- [${title}](${page}/blob/${next}/${folder}/README.md) ${to}`),
			)),
	...updated.map(({ title, from, to, entries }) => `## ${title} ${from} → ${to}\n\n${entries}`),
	...(last === undefined ? [] : [`[Todos los cambios](${page}/compare/${last}...${next})`]),
].join("\n\n");

if (confirmed && confirmed !== next) fail(`Confirmaste ${confirmed}, pero la que sigue es ${next}.\n\n${notes}`);
if (!args.includes("--publish")) {
	answer(next);
	say(
		`Saldría **${next}**${level === "major" ? ", con un cambio incompatible: hay que confirmarla" : ""}.\n\n${notes}`,
	);
	process.exit(0);
}
if (level === "major" && last !== undefined && confirmed !== next)
	fail(
		`${next} trae un cambio incompatible y espera confirmación: \`gh workflow run release.yml -f confirm=${next}\`\n\n${notes}`,
	);

try {
	git("merge-base", "--is-ancestor", "HEAD", "refs/remotes/origin/main");
} catch {
	fail("Solo se publica lo que ya está en `main`.");
}
git("tag", "-a", "--cleanup=verbatim", next, "-m", `${next}\n\n${notes}\n`);
try {
	// Both or none. Without force: if somebody moved `stable` off `main`, nothing is published over it.
	git("push", "--atomic", "origin", `refs/tags/${next}`, `HEAD:refs/heads/${CHANNEL}`);
} catch (error) {
	git("tag", "-d", next);
	fail(`No se publicó ${next}: ni el tag ni \`${CHANNEL}\` se movieron.\n\n${error.stderr ?? error}`);
}
answer(next);
say(`Publicada **${next}**.\n\n${notes}`);
