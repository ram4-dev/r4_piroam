// A server in a process of its own, to be killed: always one this file opened, by the process id it kept.

import { type ChildProcess, spawn } from "node:child_process";
import { mkdir, mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const FLAGS = ["--disable-warning=ExperimentalWarning", "--import", "@earendil-works/pi-roam/v1/testing/register"];
/** One start: longer than any on a busy machine; past it the child is ended and the experiment fails. */
const LIMIT_MS = 900_000;

const TEMPORARY = tmpdir();
/** A folder for one experiment, everything below it, also what the SDK leaves in the temporary folder; `done` removes it. */
export async function ownFolder(name: string) {
	const folder = await realpath(await mkdtemp(join(TEMPORARY, `factory-${name}-`)));
	await mkdir(join(folder, "data"), { mode: 0o700 });
	await mkdir(join(folder, "tmp"));
	process.env.TMPDIR = join(folder, "tmp");
	const done = async () => {
		process.env.TMPDIR = TEMPORARY;
		await rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
	};
	return { folder, done };
}

/**
 * Runs `hijo.ts <args>` until it ends, or until it says `KILL <ms>`: then it gets SIGKILL that many ms later. Answers
 * the lines it said and when it was killed (0: it ended by itself, and well).
 */
export function child(folder: string, ...args: string[]): Promise<{ killedAt: number; said: string[] }> {
	return new Promise((resolve, reject) => {
		const process_: ChildProcess = spawn(
			process.execPath,
			[...FLAGS, fileURLToPath(new URL("./hijo.ts", import.meta.url)), folder, ...args],
			{ env: { ...process.env, TMPDIR: join(folder, "tmp") }, stdio: ["ignore", "pipe", "pipe"] },
		);
		const said: string[] = [];
		let out = "";
		let line = "";
		let killedAt = 0;
		const kill = () => {
			killedAt = Date.now();
			process_.kill("SIGKILL");
		};
		const limit = setTimeout(kill, LIMIT_MS);
		let late = true;
		process_.stdout!.on("data", (chunk) => {
			line += chunk;
			for (let end = line.indexOf("\n"); end >= 0; end = line.indexOf("\n")) {
				const one = line.slice(0, end);
				line = line.slice(end + 1);
				said.push(one);
				const wait = /^KILL (\d+)$/.exec(one)?.[1];
				if (wait === undefined) continue;
				late = false;
				if (wait === "0") kill();
				else setTimeout(kill, Number(wait));
			}
		});
		process_.stderr!.on("data", (chunk) => {
			out += chunk;
		});
		process_.on("error", reject).on("close", (code, signal) => {
			clearTimeout(limit);
			const asked = signal === "SIGKILL" && !late;
			if (asked || code === 0) resolve({ killedAt, said });
			else reject(new Error(`hijo ${args.join(" ")}: ${code ?? signal}\n${said.join("\n")}\n${out.slice(-4_000)}`));
		});
	});
}
