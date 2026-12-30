// What an agent reads about its cage: once, what it is; and, beside a result, that the cage is what stopped it.

import type { CageNow } from "./contract.ts";

export const ASK = "ask_to_open";

/** Where a cage shows what a person has of their own; the rest of the home folder is seen, and can't be changed. */
export function textOf({ folder, accounts, grants, closed, on }: CageNow): string {
	const files = grants.filter(({ mode }) => mode !== "port");
	const ports = grants.filter(({ mode }) => mode === "port").map(({ what }) => what);
	const lines = [
		`You work in a cage on ${on}: everything you run there is shut in, whatever the tool.`,
		`- You write in ${folder} and in /tmp, which is yours alone. If that folder is a git worktree, commit, fetch and push work: its repository shows at /run/jaula/repo, whose settings can't be changed.`,
		"- The rest is read only (`Read-only file system`). Keys, other sessions and most hidden folders of the home folder don't show at all (`No such file or directory`).",
		`- Accounts you may use: ${[accounts.github ? "GitHub (gh, git over https)" : "", accounts.agents ? "the coding CLIs signed in there" : ""].filter(Boolean).join(", ") || "none"}.`,
		"- sudo, Docker, systemd, ssh keys and other programs' sockets are out of reach on purpose. You have no other machine.",
	];
	if (closed.length > 0)
		lines.push(
			`- Services that ran on the machine before are closed, by port, on every host (\`Permission denied\`): ${closed.slice(0, 40).join(", ")}.`,
		);
	if (files.length > 0)
		lines.push(`- A person opened: ${files.map(({ mode, what }) => `${what} (${mode})`).join(", ")}.`);
	if (ports.length > 0) lines.push(`- Open ports: ${ports.join(", ")}.`);
	lines.push(
		`Don't look for a way around it. When the work needs something else, ask with \`${ASK}\` for that file, folder or port alone, and say why; only a person can open it.`,
	);
	return lines.join("\n");
}

/** The same for Claude Code, Codex and the like, which don't get Pi's own prompt nor its tools. */
export const textForCli = (now: CageNow): string =>
	textOf(now)
		.split("\n")
		.slice(0, -1)
		.concat(
			"Don't look for a way around it. When the work needs something else, stop and say in your answer which file, folder or port and why: a person opens it in this session's Settings, under Cage (Jaula).",
		)
		.join("\n");

const STOPPED = /Read-only file system|EROFS|read-only file system/;
const PORT = /(?:connect|ECONNREFUSED|EACCES|Permission denied)[^\n]*?(?:127\.0\.0\.1|localhost|::1)[^\n]*?(\d{2,5})/i;
const PATH = /(?:'|"|`|\s|:)((?:\/[^\s'"`:,;)]+)+)/g;

type Result = { readonly output: readonly { readonly type: string; readonly text?: string }[] };

/** `result` with a line about the cage, when it is what stopped the call; `undefined`: nothing to add. */
export function noticeFor<R extends object>(result: R, now: CageNow): R | undefined {
	const { output } = result as unknown as Partial<Result>;
	if (!Array.isArray(output)) return undefined;
	const text = output.flatMap((part) => (part.type === "text" ? [part.text ?? ""] : [])).join("\n");
	const why = whyOf(text, now);
	if (why === undefined || text.includes("[cage]")) return undefined;
	const line = `[cage] ${why}`;
	// A script reads the value, not the text.
	const { structuredOutput: value } = result as { structuredOutput?: unknown };
	const told =
		typeof value === "object" && value !== null && typeof (value as { output?: unknown }).output === "string"
			? { structuredOutput: { ...value, output: `${(value as { output: string }).output}\n${line}` } }
			: {};
	return { ...result, ...told, output: [...output, { type: "text", text: line }] };
}

export function whyOf(text: string, now: CageNow): string | undefined {
	if (/could not lock config file \/run\/jaula\/repo|\/run\/jaula\/repo\/config/.test(text))
		return "The settings of this worktree's repository are others' too, and can't be changed from this session's cage. After `git push -u`, the push itself is done: only the upstream wasn't noted, so name the remote and the branch (`git push origin <branch>`).";
	const ask = `Ask a person with \`${ASK}\``;
	if (STOPPED.test(text)) {
		const line = text.split("\n").find((each) => STOPPED.test(each)) ?? "";
		const [path] = [...` ${line}`.matchAll(PATH)]
			.map(([, found]) => found!)
			.filter((each) => !each.startsWith("/tmp"));
		return `This session's cage doesn't let it write ${path === undefined ? "there" : `in ${path}`}: it writes in ${now.folder} and /tmp. ${ask} if the work needs it.`;
	}
	const port = PORT.exec(text)?.[1];
	if (port !== undefined && now.closed.includes(Number(port)))
		return `Port ${port} belongs to a program of the machine outside this session's cage, so it is closed. ${ask} (mode \`port\`) if the work needs it.`;
	const home = /^(\/(?:home|Users)\/[^/]+)\//.exec(now.folder)?.[1];
	if (home !== undefined && /No such file or directory|ENOENT|not_found/.test(text)) {
		const line = text
			.split("\n")
			.find((each) => /No such file|ENOENT|not_found/.test(each) && each.includes(`${home}/.`));
		const [path] = line === undefined ? [] : [...` ${line}`.matchAll(PATH)].map(([, found]) => found!);
		if (path?.startsWith(`${home}/.`) && !path.startsWith(now.folder))
			return `${path} may be there: this session's cage hides keys and most hidden folders. ${ask} (mode \`read\`) if the work needs it.`;
	}
	return undefined;
}
