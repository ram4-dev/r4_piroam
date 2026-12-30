// The way into a cage: `enter.sh` run on the machine through a terminal of its own connection, which is what Pi lets
// server code open on any machine, with pi-env's bytes over it. The script makes the cage when it isn't up.

import type { Context } from "@earendil-works/pi-roam/v1";
import type { Transport, TransportEvents } from "@earendil-works/pi-roam/v1/server";
import type { MachineHost } from "@earendil-works/pi-roam/v1/server/environments";
import { ENTER, GUARD } from "./cage/scripts.ts";
import type { Accounts, Grant, Trouble } from "./contract.ts";

const PATIENCE_MS = 90_000;
/** Raw from the first byte; what the script says goes the same way, before pi-env's. */
const RAW = 'stty raw -echo 2>/dev/null; exec /bin/sh -c "$@" 2>/dev/null';
const IN = /JAULA-IN (\d+) (empty|full)/;
const SHUT = /JAULA-SHUT (\S+) (none|ports)/;
const EMPTIED = /JAULA-EMPTIED ([\d-]+) (\d+) ([^\r\n]+)/;
const SAID = /JAULA-NO (\S+) ([^\r\n]*)\r?\n/;

/** A repository found without its branches or commits, and the copy of it that waits: its name, and from when it is. */
export type Emptied = { readonly copy: string; readonly at: number; readonly repo: string };
export function emptiedIn(said: string): Emptied | undefined {
	const [, copy, at, repo] = EMPTIED.exec(said) ?? [];
	return copy === undefined ? undefined : { copy, at: Number(at) * 1_000, repo: repo!.trim() };
}

export class NoCage extends Error {
	readonly trouble: Trouble;
	constructor(why: string, detail: string) {
		super(wordsOf(why, detail));
		this.trouble = { why, detail };
	}
}

/** What an agent reads; the page says it in the reader's language (`messages.ts`). */
export function wordsOf(why: string, detail: string): string {
	const said: Record<string, string> = {
		system: `cages need Linux, and this machine runs ${detail}`,
		program: `the machine lacks ${detail}`,
		bwrap: `bubblewrap can't make a cage here: ${detail}`,
		folder: `the session's folder isn't there: ${detail}`,
		wide: `the session's folder holds the whole home folder: ${detail}. Move the session to a folder of its own`,
		terminals: "the machine's connection has no pi-env to go through",
		gone: `the repository isn't there any more: ${detail}`,
		git: `git can't read the repository: ${detail}`,
		disk: `there is no room left on the machine's disk, for ${detail}`,
		offline: `the machine doesn't answer: ${detail}`,
	};
	return `The session's cage couldn't be made, so nothing runs: ${said[why] ?? `${why} ${detail}`}. A person can let the session out in its Settings.`;
}

/** What a cage is asked to be. */
export type Plan = {
	readonly session: string;
	readonly folder: string;
	readonly accounts: Accounts;
	readonly grants: readonly Pick<Grant, "what" | "mode">[];
	readonly round: number;
};

/** Names what a cage is: with another name it is made anew. Neither the plugin's version nor the accounts are in it, so
 * neither an update nor a switch ends what runs. */
export function nameOf({ folder, grants, round }: Plan): string {
	const open = grants.map(({ mode, what }) => `${mode}:${what}`);
	const text = JSON.stringify([folder, round, [...new Set(open)].sort()]);
	let [a, b] = [0x811c9dc5, 0x01000193];
	for (const char of new TextEncoder().encode(text)) {
		a = Math.imul(a ^ char, 0x01000193) >>> 0;
		b = Math.imul(b + char, 0x85ebca6b) >>> 0;
	}
	return a.toString(16).padStart(8, "0") + b.toString(16).padStart(8, "0");
}

/** How it is inside: the folder's own number, what is in it, and the ports that were closed (`null`: they couldn't be). */
export type Inside = {
	readonly inode: string;
	readonly how: string;
	readonly shut: readonly number[] | null;
	readonly emptied?: Emptied | undefined;
};

const LETTER = { read: "r", write: "w", port: "p" } as const;

export function argsOf(plan: Plan): string[] {
	const accounts = [plan.accounts.github ? "github" : "", plan.accounts.agents ? "agents" : ""].join(" ");
	const grants = plan.grants.map(({ mode, what }) => `${LETTER[mode]}:${what}`);
	return ["run", plan.session, plan.folder, nameOf(plan), accounts, ...grants, "--", GUARD];
}

/** Opens a pi-env inside the cage of `plan`; rejects with `NoCage` when it can't be made. */
export async function enter(
	host: MachineHost,
	plan: Plan,
	token: string,
	events: TransportEvents,
	inside: (now: Inside) => void,
): Promise<Transport> {
	const { terminals } = host;
	if (terminals === undefined) throw new NoCage("terminals", "");
	return new Promise<Transport>((resolve, reject) => {
		let said = Buffer.alloc(0);
		/** pi-env's bytes from its first line on, until whoever takes them is there; then `undefined`. */
		let held: Uint8Array[] | undefined;
		let [through, ended] = [false, false];
		const timer = setTimeout(() => {
			fail(new NoCage("offline", "it took too long"));
			void opened.then((terminal) => terminal.close()).catch(() => undefined);
		}, PATIENCE_MS);
		const fail = (error: Error) => {
			clearTimeout(timer);
			ended = true;
			reject(error);
		};
		const hear = (bytes: Uint8Array) => {
			if (ended) return;
			if (through) return held === undefined ? events.data(bytes) : void held.push(bytes);
			said = Buffer.concat([said, bytes]);
			const no = SAID.exec(said.toString("utf8"));
			if (no !== null) return fail(new NoCage(no[1]!, no[2]!.trim()));
			const from = said.indexOf(`PI-ENV ${token}\n`);
			if (from < 0) return;
			clearTimeout(timer);
			through = true;
			const before = said.toString("utf8", 0, from);
			const [, inode = "", how = ""] = IN.exec(before) ?? [];
			const [, ports = "", what] = SHUT.exec(before) ?? [];
			inside({
				emptied: emptiedIn(before),
				inode,
				how,
				shut:
					what === "ports"
						? ports
								.split(",")
								.filter((each) => each !== "-")
								.map(Number)
						: null,
			});
			held = [said.subarray(from)];
			void opened.then((terminal) => {
				resolve({ write: (data) => terminal.write(data), close: () => terminal.close() });
				setImmediate(() => {
					const first = held ?? [];
					held = undefined;
					for (const each of first) events.data(each);
				});
			});
		};
		const opened = terminals.open({
			cwd: "/",
			cols: 80,
			rows: 24,
			argv: ["/bin/sh", "-c", RAW, "jaula", ENTER, "jaula", ...argsOf(plan), "serve", "--token", token],
			onData: hear,
		});
		opened.then(
			({ exited }) => {
				const over = (why: string) => {
					if (through) events.end(why);
					// `cut`: it was made, and ended before anybody was in, as one that is made anew does.
					else if (!ended) {
						const text = said.toString("utf8");
						fail(new NoCage(IN.test(text) ? "cut" : "bwrap", text.trim().slice(-300) || why));
					}
				};
				exited.then(
					(code) => over(`the way into the cage ended (${code})`),
					() => over("the machine's connection was lost"),
				);
			},
			(error) => fail(new NoCage("offline", error instanceof Error ? error.message : String(error))),
		);
	});
}

/** Runs one of the script's short acts on the machine; answers what it printed. */
export async function act(host: MachineHost, args: readonly string[], context: Context): Promise<string> {
	let said = "";
	const ran = await host.env.exec(
		["/bin/sh", "-c", ENTER, "jaula", ...args],
		{
			timeout: 60,
			onOutput: (text) => {
				said += text;
			},
		},
		context,
	);
	if (!ran.ok) throw new NoCage("offline", ran.error.message);
	const no = SAID.exec(`${said}\n`);
	if (no !== null) throw new NoCage(no[1]!, no[2]!.trim());
	return said;
}
