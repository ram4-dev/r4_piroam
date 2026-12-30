import { type Ask, type Dated, Hub } from "../github.ts";

type Pull = { head: string; commits: string[]; merged_at?: string; closed_at?: string; updated?: number };
export type FakeRepo = { on?: Record<string, string[]>; pulls?: Pull[] };
/**
 * A GitHub of these repos: the commits on each of their branches, the newest first, and their pull requests. It answers as
 * the real one does, by pages, and only what this plugin asks.
 */
export const fakeOf =
	(repos: (name: string) => FakeRepo | undefined): Ask =>
	async (path) => {
		const { pathname, searchParams } = new URL(path, "https://api.example/");
		const [, name = "", rest = ""] = /^\/repos\/([^/]+\/[^/]+)\/?(.*)$/.exec(decodeURIComponent(pathname)) ?? [];
		const repo = repos(name);
		if (repo === undefined) return undefined;
		const { on = {}, pulls = [] } = repo;
		const paged = <T>(rows: T[]): T[] => {
			const size = Number(searchParams.get("per_page") ?? 30);
			const from = (Number(searchParams.get("page") ?? 1) - 1) * size;
			return rows.slice(from, from + size);
		};
		const owner = name.split("/")[0];
		const all = pulls.map((pull, n) => ({
			html_url: `https://github.com/${name}/pull/${n + 1}`,
			state: pull.closed_at === undefined ? "open" : "closed",
			merged_at: pull.merged_at ?? null,
			closed_at: pull.closed_at ?? null,
			head: { label: `${owner}:${pull.head}`, sha: pull.commits[0] ?? "" },
			updated: pull.updated ?? 0,
			commits: pull.commits,
		}));
		if (rest === "") return { default_branch: "main" };
		if (rest === "branches")
			return paged(Object.entries(on).map(([name, shas]) => ({ name, commit: { sha: shas[0] ?? "" } })));
		if (rest === "pulls") {
			const [state, head] = [searchParams.get("state"), searchParams.get("head")];
			return paged(
				all
					.filter(
						(pull) => (state === "all" || pull.state === state) && (head === null || pull.head.label === head),
					)
					.sort((a, b) => b.updated - a.updated),
			);
		}
		const compared = /^compare\/(.+)\.\.\.([0-9a-f]+)$/.exec(rest);
		if (compared !== null) {
			const [, base = "", sha = ""] = compared;
			const known = (one: string) =>
				Object.values(on).some((shas) => shas.includes(one)) || pulls.some(({ commits }) => commits.includes(one));
			if (!known(sha) || !known(base)) return undefined;
			const line = [...Object.values(on), ...pulls.map(({ commits }) => commits)].find((shas) =>
				shas.includes(base),
			)!;
			return { ahead_by: line.slice(line.indexOf(base)).includes(sha) ? 0 : 1 };
		}
		const commit = /^commits\/([0-9a-f]+)\/pulls$/.exec(rest)?.[1];
		if (commit !== undefined) return all.filter(({ commits }) => commits.includes(commit));
		throw new Error(`not made up: ${path}`);
	};
/** One with a single repo, `acme/app`. */
export const fakeGithub = (repo: FakeRepo): Ask => fakeOf((name) => (name === "acme/app" ? repo : undefined));
/** What asks it for one folder, with nothing asked before nor any top. */
export const asking = (ask: Ask): Dated => new Hub(ask, () => 1_000, Number.POSITIVE_INFINITY).from(0);
