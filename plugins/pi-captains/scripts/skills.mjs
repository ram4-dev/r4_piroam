// The collies' skills (`skills/*.md`), adapted by hand from rstack's. `npm run skills` writes `skills/texts.ts` from
// them. `npm run skills -- --check` says which of rstack's changed since they were adapted (`skills/origin.json`), and
// ends with 1 if any did. `-- --seen` notes that they were looked at, as they are in rstack now.
import { readFileSync, writeFileSync } from "node:fs";

const here = (path) => new URL(`../skills/${path}`, import.meta.url);
const origin = JSON.parse(readFileSync(here("origin.json"), "utf8"));
const names = Object.keys(origin.skills);

async function github(path) {
	const { GITHUB_TOKEN: token } = process.env;
	const answer = await fetch(`https://api.github.com/repos/${origin.repo}/${path}`, {
		headers: token ? { authorization: `Bearer ${token}` } : {},
		signal: AbortSignal.timeout(30_000),
	});
	if (!answer.ok) throw new Error(`GitHub answered ${answer.status} for ${path}`);
	return answer.json();
}

async function now() {
	const { sha } = await github("commits/main");
	const { tree } = await github(`git/trees/${sha}?recursive=1`);
	return { sha, blobs: new Map(tree.map((each) => [each.path, each.sha])) };
}

if (process.argv.includes("--check")) {
	// In a workflow, a warning on the page of its run.
	const warn = (text) => console.log(`${process.env.GITHUB_ACTIONS ? "::warning title=Collies skills::" : ""}${text}`);
	try {
		const { sha, blobs } = await now();
		const changed = names.flatMap((name) =>
			Object.entries(origin.skills[name])
				.filter(([path, blob]) => blobs.get(path) !== blob)
				.map(([path]) => `${name}: ${path} ${blobs.has(path) ? "changed" : "is gone"} in ${origin.repo}`),
		);
		for (const each of changed) warn(each);
		if (changed.length > 0) {
			warn(`See https://github.com/${origin.repo}/compare/${origin.commit}...${sha}`);
			process.exitCode = 1;
		} else console.log(`The skills are up to date with ${origin.repo} at ${sha}`);
	} catch (error) {
		warn(`rstack could not be read: ${error.message}`);
		process.exitCode = 2;
	}
} else if (process.argv.includes("--seen")) {
	const { sha, blobs } = await now();
	origin.commit = sha;
	for (const files of Object.values(origin.skills))
		for (const path of Object.keys(files)) {
			if (!blobs.has(path))
				throw new Error(`${path} is gone from ${origin.repo}: change skills/origin.json by hand`);
			files[path] = blobs.get(path);
		}
	writeFileSync(here("origin.json"), `${JSON.stringify(origin, null, "\t")}\n`);
	console.log(`Noted ${origin.repo} at ${sha}`);
} else {
	const texts = names.map((name) => {
		const [, head, text] = /^---\n([\s\S]*?)\n---\n+([\s\S]*)$/.exec(readFileSync(here(`${name}.md`), "utf8"));
		const description = JSON.parse(/^description: (.*)$/m.exec(head)[1]);
		return `\t${JSON.stringify(name)}: ${JSON.stringify({ description, text: text.trim() })},\n`;
	});
	writeFileSync(
		here("texts.ts"),
		`// Written by scripts/skills.mjs from the .md files here.\nexport const TEXTS = {\n${texts.join("")}};\n`,
	);
	console.log(`${names.length} skills`);
}
