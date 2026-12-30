// What an agent reads about its cage: once, what it is; and, beside a result, that the cage is what stopped it.

import type { CageNow } from "./contract.ts";

export const ASK = "ask_to_open";

/** The folder where a session goes on by itself, in its own. */
export const CLONE = "clon";
/**
 * Makes it, from a folder whose .git a cage only reads: the branch, every other and every commit, with all the files as they
 * are, also those that aren't committed. What it leaves behind isn't touched. `test/git.test.ts` runs it.
 */
export const CLONE_COMMAND = [
	"g=$(git rev-parse --path-format=absolute --git-common-dir) && t=$(git rev-parse --show-toplevel)",
	`git clone -q --mirror "$g" ${CLONE}/.git`,
	`echo "$(git symbolic-ref -q HEAD | sed 's/^/ref: /' | grep . || git rev-parse HEAD)" >${CLONE}/.git/HEAD`,
	`git -C ${CLONE} config core.bare false && git -C ${CLONE} config --unset remote.origin.mirror`,
	`git -C ${CLONE} config remote.origin.fetch '+refs/heads/*:refs/remotes/origin/*'`,
	`{ u=$(git remote get-url origin 2>/dev/null) && git -C ${CLONE} remote set-url origin "$u"; tar -C "$t" -c --exclude=./.git --exclude="./$(git rev-parse --show-prefix)${CLONE}" . | tar -x -C ${CLONE}; }`,
	`git -C ${CLONE} reset -q`,
].join(" && ");

/** The .git outside that the session's folder goes by, unless a person let it write there. */
function readOnlyRepo({ repo, grants }: CageNow): string | undefined {
	const open = grants.some(({ mode, what }) => mode === "write" && `${repo}/`.startsWith(`${what}/`));
	return repo === "" || open ? undefined : repo;
}
const waysOut = (repo: string, ask: string): string =>
	`You can edit the files here, but not commit: this folder's git is ${repo}, which others use too, and a cage only reads it. Two ways out: ${ask} to open ${repo} for writing, telling them that a mistake of yours could then damage that repository; or go on in a clone of your own, the folder \`${CLONE}\`, with your branch and your changes as they are now, by running this in your folder: \`${CLONE_COMMAND}\`.`;

/** Where a cage shows what a person has of their own; the rest of the home folder is seen, and can't be changed. */
export function textOf(now: CageNow, ask = `ask a person with \`${ASK}\``): string {
	const { folder, accounts, grants, closed, on } = now;
	const repo = readOnlyRepo(now);
	const files = grants.filter(({ mode }) => mode !== "port");
	const ports = grants.filter(({ mode }) => mode === "port").map(({ what }) => what);
	const lines = [
		`You work in a cage on ${on}: everything you run there is shut in, whatever the tool.`,
		`- You write in ${folder} and in /tmp, which is yours alone.`,
		"- The rest is read only (`Read-only file system`). Other sessions and most hidden folders of the home folder, keys among them, don't show at all (`No such file or directory`).",
		repo === undefined
			? "- Commits that you don't push are only in your folder, and go with it: push your branch often."
			: `- ${waysOut(repo, ask)}`,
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
	textOf(now, "stop and say in your answer that a person has")
		.split("\n")
		.slice(0, -1)
		.concat(
			`Don't look for a way around it. When the work needs something else, stop and say in your answer which file, folder or port and why: a person opens it in this session's Settings, under Machines, in “Jaula (${now.on})”.`,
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
	const ask = `Ask a person with \`${ASK}\``;
	if (STOPPED.test(text)) {
		const line = text.split("\n").find((each) => STOPPED.test(each)) ?? "";
		const repo = readOnlyRepo(now);
		if (repo !== undefined && line.includes(repo)) return waysOut(repo, `ask a person with \`${ASK}\``);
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
