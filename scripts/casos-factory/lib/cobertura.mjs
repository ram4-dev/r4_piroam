// Which branches of the plugins' code the cases run, by V8's own count: no copy of the code is made to count in.

import { readFileSync } from "node:fs";
import { Session } from "node:inspector/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

/** What the issue asks to cover; of the others only a part is a rule (README.md says which). */
const FILES = {
	"plugins/pi-balancer": ["choose", "limits", "governed", "dispatch", "file", "taken", "queue", "store", "placer"],
	"plugins/pi-verdicts": ["verdict", "publish"],
};

/** Runs `work`, which must be what first imports the plugins, and tells what of them never ran. */
export async function covered(root, work) {
	const session = new Session();
	session.connect();
	await session.post("Profiler.enable");
	await session.post("Profiler.startPreciseCoverage", { callCount: true, detailed: true });
	await work();
	const { result } = await session.post("Profiler.takePreciseCoverage");
	session.disconnect();
	const told = [];
	for (const [folder, names] of Object.entries(FILES))
		for (const name of names) {
			const file = `${folder}/${name}.ts`;
			const script = result.find(({ url }) => url === pathToFileURL(join(root, file)).href);
			told.push(report(file, readFileSync(join(root, file), "utf8"), script.functions));
		}
	return told.join("\n");
}

function report(file, text, functions) {
	const ranges = functions.flatMap((each) => each.ranges);
	const size = ({ startOffset, endOffset }) => endOffset - startOffset;
	// The innermost range tells: laid from the widest to the narrowest.
	const runs = new Array(text.length).fill(1);
	for (const range of ranges.sort((a, b) => size(b) - size(a)))
		runs.fill(range.count, range.startOffset, range.endOffset);
	const missed = [];
	for (let at = 0; at < text.length; at++) {
		if (runs[at] > 0) continue;
		const from = at;
		while (at < text.length && runs[at] === 0) at++;
		const piece = text.slice(from, at);
		if (/[^\s{}();,]/.test(piece)) missed.push([from + piece.search(/\S/), piece.trim().replaceAll(/\s+/g, " ")]);
	}
	const branches = ranges.filter((range) => size(range) > 0);
	const hit = branches.filter(({ count }) => count > 0).length;
	const line = (offset) => text.slice(0, offset).split("\n").length;
	return [
		`${file}: ${hit} de ${branches.length} tramos`,
		...missed.map(([at, piece]) => `  ${line(at)}: ${piece.length > 110 ? `${piece.slice(0, 110)}…` : piece}`),
	].join("\n");
}
