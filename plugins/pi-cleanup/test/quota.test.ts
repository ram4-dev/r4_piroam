// How much is asked of GitHub in a day by a Pi with 300 sessions, by the very functions that decide what is asked and that
// ask it, over a made-up GitHub and a clock of the test's own.
import assert from "node:assert/strict";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { WAIT_MS } from "../finished.ts";
import { type Ask, Hub, Later, PER_HOUR } from "../github.ts";
import { askCommits, askPulls, type Facts, NO_COMMITS, NO_PULLS } from "../look.ts";
import { type Again, dueOf, indexOf, type Known, rowOf } from "../row.ts";
import { type Read, SOURCES } from "../sources.ts";
import type { Note } from "../store.ts";
import { type FakeRepo, fakeOf } from "./fake-github.ts";

const HOUR = 60 * 60_000;
const START = 1_800_000_000_000;
const sha = (n: number) => n.toString(16).padStart(40, "0");
const ROOT = "/home/ana/.local/share/pi/scratch";

/**
 * 300 sessions over six repos whose main one goes on every hour: 200 not archived and left alone, of which 120 with
 * their pull request open, 40 with none and 40 with it merged; and 100 archived, with it merged.
 */
export function madeUp() {
	const repos = new Map<string, Required<FakeRepo>>(
		Array.from({ length: 6 }, (_none, n) => [`acme/r${n}`, { on: { main: [sha(1_000_000 * (n + 1))] }, pulls: [] }]),
	);
	const sessions = Array.from({ length: 300 }, (_none, n) => {
		const repo = `acme/r${n % 6}`;
		const { on, pulls } = repos.get(repo)!;
		const kind = n < 120 ? "open" : n < 160 ? "none" : n < 200 ? "merged" : "archived";
		const [branch, tip] = [`b${n}`, sha(n + 1)];
		const at = new Date(START - 3 * WAIT_MS).toISOString();
		if (kind === "open" || kind === "none") on[branch] = [tip];
		if (kind === "open") pulls.push({ head: branch, commits: [tip], updated: n });
		if (kind === "merged" || kind === "archived")
			pulls.push({ head: branch, commits: [tip], updated: n, closed_at: at, merged_at: at });
		const tips = [
			{ sha: on.main![0]!, branch: "main" },
			{ sha: tip, branch },
		];
		return { id: `s${n}`, kind, repo, tips };
	});
	/** Main goes on, in every repo. */
	const goOn = (hour: number) => {
		for (const [n, { on }] of [...repos.values()].entries()) on.main!.unshift(sha(1_000_000 * (n + 1) + hour));
	};
	return { sessions, goOn, ask: fakeOf((name) => repos.get(name)) };
}

it("asks well under its top for 300 sessions, and says of each what it should", async (t) => {
	const { sessions, goOn, ask } = madeUp();
	let now = START;
	const perHour: number[] = [];
	const counted: Ask = (path) => {
		perHour[perHour.length - 1]!++;
		return ask(path);
	};
	const hub = new Hub(counted, () => now);
	const notes = sessions.map(({ id, kind, repo, tips }): Note => {
		const folder = `${ROOT}/${id}`;
		const facts: Facts = {
			shape: 1,
			...{
				folder,
				home: "/home/ana",
				scratchRoot: ROOT,
				gone: false,
				real: folder,
				links: [],
				found: [],
				sizeKb: 1,
			},
			...{ repos: [{ branch: "", tips, far: [], remotes: [repo] }], pulls: NO_PULLS, commits: NO_COMMITS },
		};
		return {
			...{ session: id as never, machine: "m", folder, name: id, since: 1, made: "scratch", sign: "", wantedAt: 0 },
			...{ archivedAt: kind === "archived" ? START - 2 * WAIT_MS : 0, deleted: false },
			...{ lookedAt: START, facts: JSON.stringify(facts) },
		};
	});
	const live = new Map(
		sessions.flatMap(({ id, kind }) =>
			kind === "archived"
				? []
				: [[id, { name: id, busy: false, open: false, touchedAt: START - 2 * WAIT_MS }] as const],
		),
	);
	const works = new Map([...live.keys()].map((id) => [id, [{ folder: `${ROOT}/${id}` }]]));
	const known = (): Known => ({
		...{ now, since: 1, live, works, projects: [], stirs: new Map() },
		machines: new Map([["m", { at: 0, checked: now }]]),
		read: Object.fromEntries(SOURCES.map((source) => [source, now])) as Read,
	});
	const again = (): Again => ({
		...{
			againMs: 6 * HOUR,
			askMs: HOUR,
			idleMs: 6 * HOUR,
			retryMs: HOUR,
			askedAt: 0,
			freeAt: hub.freeAt,
			restUntil: new Map(),
		},
	});
	for (let hour = 0; hour < 24; hour++) {
		perHour.push(0);
		if (hour > 0) goOn(hour);
		// As the keeper does, ten minutes at a time.
		for (let part = 0; part < 6; part++) {
			const all = known();
			const index = indexOf(all);
			for (let n = 0; n < notes.length; n++)
				for (;;) {
					const note = notes[n]!;
					const due = dueOf(note, all, again(), index);
					if (due === undefined) break;
					const facts = JSON.parse(note.facts) as Facts;
					if (due === "look") {
						// Its machine says the same.
						notes[n] = { ...note, lookedAt: now };
						continue;
					}
					try {
						const from = hub.from(now - HOUR);
						const said =
							due === "pulls"
								? { pulls: await askPulls(facts, from, now, context) }
								: { commits: await askCommits(facts, from, now, context) };
						notes[n] = { ...note, facts: JSON.stringify({ ...facts, ...said }) };
					} catch (error) {
						assert.ok(error instanceof Later, String(error));
						break;
					}
				}
			now += 10 * 60_000;
		}
		const all = known();
		const index = indexOf(all);
		const states = notes.map((note) => rowOf(note, all, "", index)?.state ?? "out");
		for (const [n, { kind }] of sessions.entries())
			assert.equal(states[n], kind === "open" || kind === "none" ? "out" : "go", `${kind} at ${hour}`);
	}
	t.diagnostic(`asked by the hour: ${perHour.join(" ")}`);
	assert.ok(perHour[0]! < PER_HOUR / 2, perHour.join(" "));
	assert.ok(Math.max(...perHour.slice(1)) <= 60, perHour.join(" "));
});
