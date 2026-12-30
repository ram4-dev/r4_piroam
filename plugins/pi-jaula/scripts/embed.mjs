// Writes cage/scripts.ts: the three scripts as text, since a plugin is built from its modules alone.
//   node scripts/embed.mjs [--check]
import { readFileSync, writeFileSync } from "node:fs";

const at = (name) => new URL(`../cage/${name}`, import.meta.url);
const text = (name) => {
	const lines = readFileSync(at(name), "utf8").split("\n");
	return `[\n${lines.map((line) => `\t${JSON.stringify(line)},\n`).join("")}].join("\\n")`;
};
const made = `// Made by scripts/embed.mjs from enter.sh, clone.sh and guard.py: change those.
export const ENTER = ${text("enter.sh")};
export const CLONE = ${text("clone.sh")};
export const GUARD = ${text("guard.py")};
`;
if (!process.argv.includes("--check")) writeFileSync(at("scripts.ts"), made);
else if (readFileSync(at("scripts.ts"), "utf8") !== made) {
	console.error("cage/scripts.ts is old: run `node scripts/embed.mjs`");
	process.exit(1);
}
