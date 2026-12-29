// Notes where every session works, finds those that finished, and has their folders looked at, one at a time. It hears
// of a session made or archived from Pi's own list; what went by with Pi off is found at the first round.

import {
	ArchivedList,
	type Ctx,
	idOf,
	type PersonId,
	type PiRoamPrincipal,
	reportError,
	type SessionId,
	sessionOf,
	type ThingId,
	ThingsList,
	until,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { callerKey, type ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { type MachineKeep, reachMachine } from "@earendil-works/pi-roam/v1/server/environments";
import { AgentKind, SessionDefaultsKind, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import type { FolderRow, View } from "./contract.ts";
import { finishedOf, isOver, isQuiet, type Live, WAIT_MS } from "./finished.ts";
import type { Ask } from "./github.ts";
import { each, over, soon, within } from "./limits.ts";
import { type Look, look } from "./look.ts";
import { madeOf } from "./made.ts";
import { cleanupPlugin } from "./plugin.ts";
import { Rows } from "./rows.ts";
import type { Around } from "./rules.ts";
import { type Note, Store } from "./store.ts";

type Root = Ctx<PiRoamPrincipal>;
type Place = { readonly machine: string; readonly folder: string };

export const LiveSessions = cleanupPlugin.selection("live-sessions", {
	kinds: [SessionWorkspace],
	depth: "everything",
	sort: [{ by: "madeAt", dir: "desc" }],
});
export const AllDefaults = cleanupPlugin.selection("defaults", {
	kinds: [SessionDefaultsKind],
	depth: "everything",
	sort: [],
});

const PACE = {
	/** How often all is gone over. */
	roundMs: 5 * 60_000,
	/** What happens together is gone over together. */
	togetherMs: 2_000,
	/** How long what was seen of a folder holds. */
	againMs: 6 * 60 * 60_000,
	/** The same, when its machine or GitHub didn't answer. */
	retryMs: 60 * 60_000,
};

export type KeeperParts = {
	readonly runtime: () => Pick<ServerRuntime, "host">;
	readonly machines: () => MachineKeep;
	readonly ask: Ask;
	readonly now?: () => number;
	readonly pace?: Partial<typeof PACE>;
};

const EMPTY: View = { ready: false, rows: [], live: 0, looking: "", trouble: "" };
const UNANSWERED: ReadonlySet<string> = new Set(["machine", "slow", "cut", "github", "unseen"]);
const seenOf = ({ look: seen }: Note): Look | undefined => (seen === "" ? undefined : (JSON.parse(seen) as Look));
const keyOf = ({ machine, folder }: Place) => `${machine}\n${folder}`;

export class Keeper {
	readonly #parts: KeeperParts;
	readonly #pace: typeof PACE;
	readonly #sessions: Rows;
	readonly #defaults: Rows;
	/** Where each live session works, and when that was read; without one, it couldn't be. */
	readonly #works = new Map<SessionId, { readonly at: number; readonly places: readonly Place[] | null }>();
	#listeners: readonly (() => void)[] = [];
	#projectsKnown = false;
	/** When all was last read, and what there was then. */
	#read = { there: "", at: 0 };
	#machineNames = new Map<string, string>();
	readonly #pokes = { round: () => {}, looks: () => {} };
	#view: View = EMPTY;

	constructor(parts: KeeperParts) {
		this.#parts = parts;
		this.#pace = { ...PACE, ...parts.pace };
		this.#sessions = new Rows(LiveSessions.name, () => this.#pokes.round());
		this.#defaults = new Rows(AllDefaults.name, () => this.#pokes.round());
	}

	get view(): View {
		return this.#view;
	}

	/** Tells `listener` when the view changed; answers how to stop. */
	listen(listener: () => void): () => void {
		this.#listeners = [...this.#listeners, listener];
		return () => {
			this.#listeners = this.#listeners.filter((one) => one !== listener);
		};
	}

	#show(view: Partial<View>): void {
		this.#view = { ...this.#view, ...view };
		for (const listener of this.#listeners) listener();
	}

	async again(root: Root): Promise<void> {
		await (await root.get(Store, {})).again({}, root);
		this.#pokes.looks();
	}

	#now = (): number => this.#parts.now?.() ?? Date.now();

	async run(root: Root): Promise<void> {
		const scope: Parameters<Rows["run"]>[0] = (fn, context) =>
			this.#parts.runtime().host.root((own) => fn(own as Root), context);
		await Promise.all([
			this.#sessions.run(scope, root),
			this.#defaults.run(scope, root),
			this.#always("round", () => this.#round(root), root),
			// Beside it: a folder that takes minutes keeps no new session from being noted.
			this.#always("looks", () => this.#looks(root), root),
		]);
	}

	async #always(what: "round" | "looks", work: () => Promise<void>, root: Root): Promise<void> {
		while (!over(root)) {
			const poked = new Promise<void>((resolve) => {
				this.#pokes[what] = resolve;
			});
			try {
				await work();
			} catch (error) {
				if (over(root)) return;
				reportError("cleanup: the sessions' folders were not gone over", error, root);
				this.#show({ trouble: error instanceof Error ? error.message : String(error) });
			}
			await Promise.race([poked, soon(this.#pace.roundMs, root)]);
			await soon(this.#pace.togetherMs, root);
		}
	}

	#live(): ReadonlyMap<SessionId, Live> {
		return new Map(
			this.#sessions.rows.map(({ row, name, attention, touchedAt }) => [
				sessionOf(row as WorkspaceId),
				{ name, busy: attention === "working" || attention === "needs-you", touchedAt },
			]),
		);
	}

	async #round(root: Root): Promise<void> {
		// Not all known yet: one that isn't there may only not have been told.
		if (!this.#sessions.whole || !this.#defaults.whole) return;
		const there = [...this.#sessions.rows, ...this.#defaults.rows]
			.map(({ row, parent }) => `${row} ${parent}`)
			.join();
		const now = this.#now();
		// Who works or stops is heard of all the time, and moves nothing: all is read when one comes or goes, and at its time.
		if (there !== this.#read.there || now - this.#read.at >= this.#pace.roundMs) {
			await this.#noteLive(root);
			await this.#noteProjects(root);
			await this.#noteArchived(root);
			this.#read = { there, at: now };
		}
		await this.#publish(root);
		this.#pokes.looks();
	}

	async #looks(root: Root): Promise<void> {
		const store = await root.get(Store, {});
		while (this.#view.ready && !over(root)) {
			const { notes } = await store.all({}, root);
			const now = this.#now();
			const live = this.#live();
			const due = notes.find((note) => this.#isDue(note, live.get(note.session), now));
			if (due === undefined) return;
			this.#show({ looking: due.folder });
			const seen = await this.#lookAt(due, root).finally(() => this.#show({ looking: "" }));
			const { session, machine, folder, archivedAt } = due;
			// Restored, or archived, meanwhile: what was seen is of before, and isn't kept.
			await store.looked(
				{ session, machine, folder, archivedAt, at: this.#now(), look: JSON.stringify(seen) },
				root,
			);
			await this.#publish(root);
		}
	}

	/** Whether it is `note`'s turn to be looked at. */
	#isDue(note: Note, live: Live | undefined, now: number): boolean {
		if (live === undefined) {
			const finished = finishedOf(note, undefined, undefined);
			if (finished === undefined || !isOver(finished, now)) return false;
		} else if (note.made === "other" || !isQuiet(live, now)) return false;
		if (note.lookedAt === 0) return true;
		const keys = seenOf(note)?.reasons.map(({ key }) => key) ?? [];
		const { roundMs, retryMs, againMs } = this.#pace;
		// Of Pi itself, and known a moment later: a session being made, most often.
		const wait = keys.includes("placesUnknown")
			? roundMs
			: keys.some((key) => UNANSWERED.has(key))
				? retryMs
				: againMs;
		return now - note.lookedAt > wait;
	}

	/** Where every live session works, those read a round ago read again. */
	async #noteLive(root: Root): Promise<void> {
		const store = await root.get(Store, {});
		const live = this.#live();
		const before = this.#now() - this.#pace.roundMs;
		const { notes } = await store.all({}, root);
		const away = new Set(notes.flatMap((note) => (note.archivedAt > 0 || note.deleted ? [note.session] : [])));
		await each(
			live,
			async ([session, { name }]) => {
				const known = this.#works.get(session);
				// Whole again at once: one back from the archive must not wait for its round.
				if (known?.places != null && known.at > before && !away.has(session)) return;
				const at = this.#now();
				let places: readonly Place[] | null = null;
				try {
					places = await within("where a session works", workplacesOf(session, root));
				} catch (error) {
					if (over(root)) return;
					// Being made, or archived right now: until it is read, no folder is said to be free of it.
					reportError("cleanup: where a session works can't be read yet", error, root);
				}
				this.#works.set(session, { at, places });
				await store.note(
					{
						...{ session, name, at },
						places: (places ?? []).map((place) => ({ session, ...place, made: madeOf(place.folder, session) })),
					},
					root,
				);
			},
			8,
		);
	}

	async #noteProjects(root: Root): Promise<void> {
		const folders: string[] = [];
		let known = true;
		await each(
			this.#defaults.rows,
			async ({ row, parent }) => {
				try {
					const place = { workspace: parent, thing: row as never };
					const held = withTicks(await root.get(SessionDefaultsKind.contract, place), "read");
					if (held === undefined) throw new Error("not let in");
					const { location } = await within(
						"a place's defaults",
						until(held.defaults, () => true, root),
					);
					if (location?.kind === "folder") folders.push(location.location.folder);
				} catch (error) {
					if (over(root)) return;
					known = false;
					reportError("cleanup: a project's folder can't be read yet", error, root);
				}
			},
			8,
		);
		this.#projectsKnown = known;
		if (folders.length > 0) await (await root.get(Store, {})).projects({ folders: [...new Set(folders)] }, root);
	}

	/** Those noted that aren't live any more: when each was archived, by Pi's own archive. */
	async #noteArchived(root: Root): Promise<void> {
		const store = await root.get(Store, {});
		const things = await root.get(Things, {});
		const live = this.#live();
		const { notes } = await store.all({}, root);
		const away = [
			...new Set(notes.flatMap(({ session, deleted }) => (live.has(session) || deleted ? [] : [session as string]))),
		] as SessionId[];
		if (away.length === 0) return;
		const lines = await things.archivedOf({ workspaces: away }, root);
		const said = new Map(lines.map(({ workspace, archived }) => [workspace as string, archived]));
		const noted = new Map(notes.map(({ session, archivedAt }) => [session, archivedAt]));
		const fresh = away.filter((session) => said.get(session) !== false);
		const times = await this.#archivedAt(new Set(fresh.filter((session) => said.has(session))), root);
		for (const session of fresh) {
			const before = noted.get(session) ?? 0;
			// Pi's archive doesn't say it to its owner: since it was first seen there, which is never too early.
			const at = times.get(session) ?? (before > 0 ? before : this.#now());
			const deleted = !said.has(session);
			if (at !== before || deleted) await store.archived({ session, at, deleted }, root);
		}
	}

	async #archivedAt(wanted: ReadonlySet<SessionId>, root: Root): Promise<ReadonlyMap<SessionId, number>> {
		const found = new Map<SessionId, number>();
		if (wanted.size === 0) return found;
		const things = await root.get(Things, {});
		const [workspace, owner] = await Promise.all([things.pi({}, root), things.owner({}, root)]);
		const read = async (own: Root) => {
			const { list, more } = await own.get(ArchivedList, { workspace, screen: cleanupPlugin.id("archive") });
			const watch = await list.watch(own);
			watch.start(async () => {});
			try {
				for (;;) {
					const { rows, moreAfter } = watch.value;
					for (const { workspace: at, archivedAt } of rows)
						if (wanted.has(sessionOf(at))) found.set(sessionOf(at), archivedAt);
					if (!moreAfter || found.size === wanted.size) return;
					await more(own);
					await until(list, (now) => now.rows.length > rows.length || !now.moreAfter, own);
				}
			} finally {
				await watch.stop();
			}
		};
		const principal = { kind: "person", person: owner as PersonId, name: "" } as const;
		await within(
			"Pi's archive",
			this.#parts.runtime().host.root((own) => read(own as Root), root, { principal }) as Promise<void>,
			30_000,
		).catch((error: unknown) => {
			if (!over(root)) reportError("cleanup: since when sessions are archived can't be read", error, root);
		});
		return found;
	}

	async #lookAt({ session, machine, folder }: Note, root: Root): Promise<Look> {
		const { projects, notes } = await (await root.get(Store, {})).all({}, root);
		const others: { name: string; folder: string }[] = [];
		let known = true;
		for (const [other, { name }] of this.#live()) {
			if (other === session) continue;
			const places = this.#works.get(other)?.places;
			if (places == null) known = false;
			for (const place of places ?? []) others.push({ name, folder: place.folder });
		}
		const around: Omit<Around, "home" | "scratchRoot"> = {
			projects: this.#projectsKnown ? projects : null,
			others: known ? others : null,
		};
		const things = await root.get(Things, {});
		const reach = async () => {
			const pi = await things.pi({}, root);
			return within(
				"the machine",
				reachMachine(things, this.#parts.machines(), pi, machine as ThingId, root),
				30_000,
			);
		};
		const seen = await look({ folder, session, around }, reach, this.#parts.ask, root);
		const deleted = notes.some((note) => note.session === session && note.deleted);
		// Nobody can archive or restore it: what to do with those is for a person to say.
		return deleted ? { ...seen, reasons: [{ key: "deleted", names: [] }, ...seen.reasons] } : seen;
	}

	async #nameOf(machine: string, root: Root): Promise<string> {
		const things = await root.get(Things, {});
		const workspace = await things.pi({}, root);
		const caller = callerKey({ kind: "server" } as never);
		const answer = await things.answerOf({ workspace, thing: machine as ThingId, callerKey: caller }, root);
		return answer?.name ?? "";
	}

	async #publish(root: Root): Promise<void> {
		const { notes } = await (await root.get(Store, {})).all({}, root);
		const live = this.#live();
		const now = this.#now();
		const names = new Map<string, string>();
		for (const machine of new Set(notes.map((note) => note.machine)))
			names.set(machine, await this.#nameOf(machine, root).catch(() => this.#machineNames.get(machine) ?? ""));
		this.#machineNames = names;
		const rows = notes.flatMap((note): FolderRow[] => {
			const seen = seenOf(note);
			const finished = finishedOf(note, live.get(note.session), seen);
			if (finished === undefined || seen?.gone) return [];
			const reasons = seen?.reasons ?? [];
			const state = !isOver(finished, now)
				? "wait"
				: seen === undefined
					? "soon"
					: reasons.length > 0
						? "keep"
						: "go";
			return [
				{
					...{ session: note.session, name: note.name, folder: note.folder, state, ...finished },
					machine: names.get(note.machine) ?? "",
					due: finished.since + WAIT_MS,
					pulls: (seen?.pulls ?? []).map(({ url }) => url),
					reasons: state === "keep" ? reasons.map(({ key, names }) => ({ key, names: [...names] })) : [],
					sizeKb: seen?.sizeKb ?? -1,
					lookedAt: note.lookedAt,
				},
			];
		});
		rows.sort((a, b) => b.sizeKb - a.sizeKb || b.since - a.since);
		this.#show({ ready: true, rows, live: live.size, trouble: "" });
	}
}

/** Where a session's agents work now: its main conversation, and the subagents given a place of their own. */
async function workplacesOf(session: SessionId, root: Root): Promise<readonly Place[]> {
	const { list } = await root.get(ThingsList, { workspace: session, kind: AgentKind.name, from: "here" });
	const { rows } = await until(list, (all) => all.rows.length > 0, root);
	const agent = await root.get(AgentKind.contract, { workspace: session, thing: idOf(AgentKind, rows[0]!)! });
	const location = await until(agent.location, () => true, root);
	const settings = await until(agent.settings, () => true, root);
	const all = [location, ...settings.rows.map((setting) => setting.location)].flatMap((at) =>
		at == null ? [] : [at],
	);
	return [...new Map(all.map(({ machine, folder }) => [keyOf({ machine, folder }), { machine, folder }])).values()];
}
