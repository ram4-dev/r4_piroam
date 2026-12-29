import type { Ask } from "../github.ts";

type Pull = { head: string; commits: string[]; merged_at?: string; closed_at?: string };
/** A GitHub with one repo, `acme/app`: the commits on each of its branches, and its pull requests. */
export const fakeGithub =
	({ on = {}, pulls = [] }: { on?: Record<string, string[]>; pulls?: Pull[] }): Ask =>
	async (path) => {
		const { pathname, searchParams } = new URL(path, "https://api.example/");
		const rest = decodeURIComponent(pathname).replace(/^\/repos\/acme\/app\/?/, "");
		if (rest.startsWith("/")) return undefined;
		if (rest === "") return { default_branch: "main" };
		const row = (pull: Pull, n: number) => ({
			html_url: `https://github.com/acme/app/pull/${n + 1}`,
			state: pull.closed_at === undefined ? "open" : "closed",
			merged_at: pull.merged_at ?? null,
			closed_at: pull.closed_at ?? null,
		});
		const rows = (which: (pull: Pull) => boolean) => pulls.flatMap((pull, n) => (which(pull) ? [row(pull, n)] : []));
		if (rest === "pulls") return rows(({ head }) => `acme:${head}` === searchParams.get("head"));
		const compared = /^compare\/(.+)\.\.\.([0-9a-f]+)$/.exec(rest);
		if (compared !== null) {
			const branch = on[compared[1]!];
			return branch === undefined ? undefined : { ahead_by: branch.includes(compared[2]!) ? 0 : 1 };
		}
		const commit = /^commits\/([0-9a-f]+)\/pulls$/.exec(rest)?.[1];
		if (commit !== undefined) return rows(({ commits }) => commits.includes(commit));
		throw new Error(`not made up: ${path}`);
	};
