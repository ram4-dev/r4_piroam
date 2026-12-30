// What keeps a folder. Each rule says so by itself, and all are asked: a folder could go only when none has anything to
// say. What couldn't be looked at keeps it too.

import { madeOf } from "./made.ts";
import { baseOf, isFull, isIn } from "./paths.ts";
import type { Told } from "./script.ts";

export const REASONS = [
	// Which folder it is.
	"noPath",
	"root",
	"home",
	"project",
	"otherSession",
	"notMade",
	"moved",
	"placesUnknown",
	// What its session is.
	"deleted",
	// Whether its machine and GitHub answered.
	"machine",
	"system",
	"failed",
	"slow",
	"cut",
	"unlooked",
	"github",
	"ghMissing",
	"ghAccount",
	"ghRepo",
	// What is in it.
	"mounted",
	"programs",
	"unseen",
	"unreadable",
	"filters",
	"changes",
	"hidden",
	"ignored",
	"rebase",
	"modules",
	"stash",
	"strange",
	"hooks",
	"lfs",
	"commits",
	"many",
	"noRemote",
	"other",
	"worktrees",
	"loose",
] as const;
export type ReasonKey = (typeof REASONS)[number];
/** `names`: what it is about (files, branches, sessions), or why in words. */
export type Reason = { readonly key: ReasonKey; readonly names: readonly string[] };

/** Ignored by git, and made again by a command. A short list on purpose: anything else ignored may be the only copy. */
export const REMADE: ReadonlySet<string> = new Set([
	...["node_modules", ".next", ".turbo", ".vite", ".parcel-cache"],
	...["__pycache__", ".pytest_cache", ".mypy_cache", ".ruff_cache"],
]);

export type Around = {
	/** Its machine's home; `undefined`: not known yet. */
	readonly home?: string | undefined;
	readonly scratchRoot?: string | undefined;
	/** The folders of projects, and the clones others start from; `null`: one couldn't be read. */
	readonly projects: readonly string[] | null;
	/** Where every other session that isn't archived works, its subagents too; `null`: one couldn't be read. */
	readonly others: readonly { readonly name: string; readonly folder: string }[] | null;
};

const say = (key: ReasonKey, names: readonly string[] = []): Reason => ({
	key,
	names: [...new Set(names)].slice(0, 6),
});

/** What keeps `folder` of `session` by where it is, before anything on its machine is looked into. */
export function byPath(folder: string, session: string, { home, scratchRoot, projects, others }: Around): Reason[] {
	if (!isFull(folder)) return [say("noPath")];
	const found: Reason[] = [];
	if (folder === "/") found.push(say("root"));
	if (home !== undefined && isIn(home, folder)) found.push(say("home"));
	const held = (projects ?? []).filter((project) => isIn(project, folder));
	if (held.length > 0) found.push(say("project", held));
	const there = (others ?? []).filter((other) => isIn(other.folder, folder));
	if (there.length > 0)
		found.push(
			say(
				"otherSession",
				there.map(({ name }) => name),
			),
		);
	if (projects === null || others === null) found.push(say("placesUnknown"));
	if (madeOf(folder, session, scratchRoot) === "other") found.push(say("notMade"));
	return found;
}

/**
 * The same with every link followed, as its machine told when it was looked at. A folder it wasn't asked about came
 * after, and is real as it is: Pi has a machine say the real path of every one it is given.
 */
export function byRealPath(
	folder: string,
	session: string,
	{ real, links }: { readonly real: string | null; readonly links: readonly (readonly [string, string])[] },
	{ home, projects, others }: Around,
): Reason[] {
	if (real === null || real === "") return [say("moved")];
	const found: Reason[] = [];
	if (real !== folder || baseOf(real) !== session) found.push(say("moved", [real]));
	const known = new Map(links);
	const follow = (path: string) => known.get(path) ?? path;
	const linked = home === undefined ? "" : follow(home);
	if (linked === "") found.push(say("placesUnknown"));
	// One that isn't there any more is in no way inside this one; the home always is somewhere.
	return [
		...found,
		...byPath(real, session, {
			...(linked === "" ? {} : { home: linked }),
			projects: (projects ?? []).map(follow).filter((path) => path !== ""),
			others: (others ?? []).flatMap(({ name, folder: at }) =>
				follow(at) === "" ? [] : [{ name, folder: follow(at) }],
			),
		}),
	];
}
/** The folders whose real path the machine is asked for. */
export const placesOf = ({ home, projects, others }: Around): string[] => [
	home ?? "/",
	...(projects ?? []),
	...(others ?? []).map(({ folder }) => folder),
];

/** What keeps it by what is in it. */
export function byContent(folder: string, told: Told): Reason[] {
	const { inside, programs, unseen, mounted, failed, repos, loose } = told;
	if (!inside) return [say("unlooked")];
	const found: Reason[] = [];
	const add = (key: ReasonKey, names: readonly string[], when = names.length > 0) => {
		if (when) found.push(say(key, names));
	};
	const short = (path: string) => (path === folder ? baseOf(path) : path.slice(folder.length + 1));
	const inRepos = (of: (repo: (typeof repos)[number]) => readonly string[]) =>
		repos.flatMap((repo) => of(repo).map((path) => (repo.at === folder ? path : `${short(repo.at)}/${path}`)));
	const those = (which: (repo: (typeof repos)[number]) => boolean) => repos.filter(which).map(({ at }) => short(at));
	add("unlooked", failed);
	add("mounted", [], mounted);
	add("programs", programs);
	add("unseen", unseen);
	add(
		"unreadable",
		those(({ kind }) => kind === "unreadable"),
	);
	add(
		"filters",
		those(({ filters }) => filters.length > 0),
	);
	add(
		"changes",
		inRepos(({ changed }) => changed),
	);
	add(
		"hidden",
		those(({ hidden }) => hidden),
	);
	// Only a folder is made again: a file of that name, or a link, isn't what the command makes.
	add(
		"ignored",
		inRepos(({ ignored }) =>
			ignored.filter((path) => !(path.endsWith("/") && REMADE.has(baseOf(path.slice(0, -1))))),
		),
	);
	add(
		"rebase",
		those(({ rebase }) => rebase),
	);
	add(
		"modules",
		those(({ modules }) => modules),
	);
	add(
		"stash",
		those(({ stash }) => stash),
	);
	add(
		"strange",
		repos.flatMap(({ at, strange }) =>
			strange
				// A ref is told by git, and its file is there too: once is enough.
				.filter((what) => !strange.some((ref) => ref.startsWith("refs/") && what.endsWith(`/.git/${ref}`)))
				.map((what) => {
					if (what.startsWith(`${folder}/`)) return what.slice(folder.length + 1);
					return what.startsWith("/") ? `${short(at)}: ${baseOf(what)}` : what;
				}),
		),
	);
	add(
		"hooks",
		those(({ hooks }) => hooks),
	);
	add(
		"lfs",
		those(({ lfs }) => lfs),
	);
	add(
		"other",
		those(({ other }) => other),
	);
	add(
		"many",
		those(({ many }) => many),
	);
	add(
		"worktrees",
		repos.flatMap(({ outside }) => outside),
	);
	add("loose", loose.map(short));
	return found;
}
