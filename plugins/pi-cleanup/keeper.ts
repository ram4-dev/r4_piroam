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
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { callerKey, type ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { type MachineHost, type MachineKeep, reachMachine } from "@earendil-works/pi-roam/v1/server/environments";
import { AgentKind, SessionDefaultsKind, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import type { View } from "./contract.ts";
import type { Live } from "./finished.ts";
import { type Follow, type Place, Places } from "./follow.ts";
import type { Ask } from "./github.ts";
import { over, soon, within } from "./limits.ts";
import { askOf, type Facts, look } from "./look.ts";
import { madeOf } from "./made.ts";
import { cleanupPlugin } from "./plugin.ts";
import { dueOf, holding, type Known, othersOf, rowOf } from "./row.ts";
import { Rows } from "./rows.ts";
import { type Note, Store } from "./store.ts";

type Root = Ctx<PiRoamPrincipal>;
type Row = Rows["rows"][number];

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
	/** How long until a folder is looked at again, though nothing changed. */
	againMs: 6 * 60 * 60_000,
	/** The same of what GitHub says. */
	askMs: 60 * 60_000,
	/** The same, once either didn't answer. */
	retryMs: 60 * 60_000,
};

const UNKNOWN_MS = 60_000;

export type KeeperParts = {
	readonly runtime: () => Pick<ServerRuntime, "host">;
	readonly machines: () => MachineKeep;
	readonly ask: Ask;
	readonly now?: () => number;
	readonly pace?: Partial<typeof PACE>;
};

const EMPTY: View = { ready: false, rows: [], live: 0, looking: "", failing: false };

export class Keeper {
	readonly #parts: KeeperParts;
	readonly #pace: typeof PACE;
	readonly #sessions: Rows;
	readonly #defaults: Rows;
	/** Where each live session works, and the folder each place's sessions start in. */
	readonly #works: Places<Row>;
	readonly #starts: Places<Row>;
	#projects: readonly string[] = [];
	#stirs: ReadonlyMap<string, number> = new Map();
	/** When each machine last came, left or was another, and what it was then. */
	#machines: ReadonlyMap<string, { readonly at: number; readonly status: string; readonly host?: MachineHost }> =
		new Map();
	/** Since when all that Pi tells was followed, and when it last was; 0: not yet. */
	#since = 0;
	#knownAt = 0;
	#root: Root | undefined;
	/** Where each session was seen and isn't noted yet. */
	#unnoted: readonly (Place & { readonly session: SessionId; readonly name: string })[] = [];
	#listeners: readonly (() => void)[] = [];
	/** When all was last read, and what there was then. */
	#read = { there: "", at: 0 };
	/** When a person last asked for every folder to be looked at. */
	#askedAt = 0;
	#failing: readonly string[] = [];
	#machineNames = new Map<string, string>();
	readonly #pokes = { round: () => {}, looks: () => {} };
	#view: View = EMPTY;

	constructor(parts: KeeperParts) {
		this.#parts = parts;
		this.#pace = { ...PACE, ...parts.pace };
		this.#sessions = new Rows(LiveSessions.name, () => this.#followAll());
		this.#defaults = new Rows(AllDefaults.name, () => this.#followAll());
		const stirred = ({ folder }: Place) => {
			this.#stirs = new Map([...this.#stirs, [folder, this.#now()]]);
		};
		const heard = () => this.#pokes.round();
		const noted: Follow<Row> = (row, tell, root) => {
			const session = sessionOf(row.row as WorkspaceId);
			return followSession(
				session,
				(places) => {
					this.#unnoted = [...this.#unnoted, ...places.map((place) => ({ session, name: row.name, ...place }))];
					tell(places);
				},
				root,
			);
		};
		this.#works = new Places(noted, stirred, heard);
		this.#starts = new Places(followDefaults, stirred, heard);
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

	/** Goes over all now: something changed, or someone looks. */
	poke(): void {
		this.#pokes.round();
	}

	again(): void {
		this.#askedAt = this.#now();
		this.#read = { there: "", at: 0 };
		this.#pokes.round();
		this.#pokes.looks();
	}

	#now = (): number => this.#parts.now?.() ?? Date.now();

	async run(root: Root): Promise<void> {
		this.#root = root;
		this.#knownAt = this.#now();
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
				this.#fails(what, false);
			} catch (error) {
				if (over(root)) return;
				reportError("cleanup: the sessions' folders were not gone over", error, root);
				this.#fails(what, true);
			}
			await Promise.race([poked, soon(this.#pace.roundMs, root)]);
			await soon(this.#pace.togetherMs, root);
		}
	}

	#fails(what: string, now: boolean): void {
		const others = this.#failing.filter((each) => each !== what);
		this.#failing = now ? [...others, what] : others;
		const failing = this.#failing.length > 0;
		if (failing !== this.#view.failing) this.#show({ failing });
	}

	#live(): ReadonlyMap<SessionId, Live> {
		return new Map(
			this.#sessions.rows.map(({ row, name, attention, touchedAt }) => [
				sessionOf(row as WorkspaceId),
				{ name, busy: attention === "working" || attention === "needs-you", touchedAt },
			]),
		);
	}

	/** Follows those there are now, at once: one may be archived a moment after it was made. */
	#followAll(): void {
		const root = this.#root;
		if (root !== undefined && !over(root)) {
			const scope: Parameters<Rows["run"]>[0] = (fn, context) =>
				this.#parts.runtime().host.root((own) => fn(own as Root), context);
			const byRow = (rows: readonly Row[]) => new Map(rows.map((row) => [row.row as string, row]));
			// Not all told yet, one that isn't there may be.
			if (this.#sessions.whole) this.#works.be(byRow(this.#sessions.rows), scope, root);
			if (this.#defaults.whole) this.#starts.be(byRow(this.#defaults.rows), scope, root);
		}
		this.#pokes.round();
	}

	async #round(root: Root): Promise<void> {
		// Not all known yet: one that isn't there may only not have been told.
		if (!this.#sessions.whole || !this.#defaults.whole) return;
		await this.#noteLive(root);
		await this.#noteProjects(root);
		const there = [...this.#sessions.rows, ...this.#defaults.rows]
			.map(({ row, parent }) => `${row} ${parent}`)
			.join();
		const now = this.#now();
		// Who works or stops is heard of all the time, and moves nothing: all is read when one comes or goes, and at its time.
		if (there !== this.#read.there || now - this.#read.at >= this.#pace.roundMs) {
			await this.#noteArchived(root);
			await this.#reachAgain(root);
			this.#read = { there, at: now };
		}
		this.#hearMachines();
		// From here on nothing that Pi knows of goes by unseen.
		const all = [...this.#works.all.values(), ...this.#starts.all.values()];
		const known = all.every((places) => places !== null);
		if (this.#since === 0 && known) this.#since = now;
		// One being made isn't known for a moment. For longer, nothing can be said of any folder, and that is told.
		if (known) this.#knownAt = now;
		this.#fails("places", now - this.#knownAt > UNKNOWN_MS);
		await this.#publish(root);
		this.#pokes.looks();
	}

	async #looks(root: Root): Promise<void> {
		const store = await root.get(Store, {});
		while (this.#view.ready && !over(root)) {
			const { notes } = await store.all({}, root);
			const known = this.#known();
			const again = { ...this.#pace, askedAt: this.#askedAt };
			const [first] = notes.flatMap((note) => {
				const due = dueOf(note, known, again);
				return due === undefined ? [] : [{ note, due }];
			});
			if (first === undefined) return;
			const { note, due } = first;
			this.#show({ looking: note.folder });
			try {
				await this.#attend(note, due, root);
			} finally {
				this.#show({ looking: "" });
			}
			await this.#publish(root);
		}
	}

	/** Has the folder of `note` looked at, or GitHub alone asked about it, and keeps what they say. */
	async #attend(note: Note, due: "look" | "ask", root: Root): Promise<void> {
		const store = await root.get(Store, {});
		const { session, machine, folder, archivedAt } = note;
		const keep = (at: number, facts: Facts) =>
			// Restored, or archived, meanwhile: it is of before, and isn't kept.
			store.looked({ session, machine, folder, archivedAt, at, facts: JSON.stringify(facts) }, root);
		// From before it began: what changed meanwhile may not be in it.
		let at = note.lookedAt;
		let facts: Facts;
		if (due === "look") {
			at = this.#now();
			const known = this.#known();
			const around = { projects: known.projects, others: othersOf(session, known) };
			facts = await look({ folder, session, around }, () => this.#reach(machine, root), root);
			await keep(at, facts);
			if (facts.gone || facts.real === null) return;
		} else facts = JSON.parse(note.facts) as Facts;
		await keep(at, { ...facts, github: await askOf(facts.repos, this.#parts.ask, this.#now(), root) });
	}

	#known(): Known {
		return {
			...{ now: this.#now(), since: this.#since, live: this.#live(), works: this.#works.all, stirs: this.#stirs },
			projects: [...this.#starts.all.values()].includes(null) ? null : this.#projects,
			machines: new Map([...this.#machines].map(([machine, { at }]) => [machine, at])),
		};
	}

	/** Notes the live ones, their names, and everywhere they were since the last time. */
	async #noteLive(root: Root): Promise<void> {
		const store = await root.get(Store, {});
		const { notes } = await store.all({}, root);
		const seen = this.#unnoted;
		// One archived a moment after it was made too: what was seen of it is all there will be.
		const names = new Map(
			[...seen, ...[...this.#live()].map(([session, { name }]) => ({ session, name }))].map((one) => [
				one.session,
				one.name,
			]),
		);
		for (const [session, name] of names) {
			const places = [
				...(this.#works.all.get(session) ?? []),
				...seen.filter((place) => place.session === session).map(({ machine, folder }) => ({ machine, folder })),
			].filter(
				({ machine, folder }, n, all) => all.findIndex((o) => o.machine === machine && o.folder === folder) === n,
			);
			const had = notes.filter((note) => note.session === session);
			const same =
				had.every((note) => note.name === name && note.archivedAt === 0 && !note.deleted) &&
				places.every((place) => had.some((o) => o.machine === place.machine && o.folder === place.folder));
			if (same) continue;
			const made = places.map((place) => ({ session, ...place, made: madeOf(place.folder, session) }));
			await store.note({ session, name, at: this.#now(), places: made }, root);
		}
		this.#unnoted = this.#unnoted.slice(seen.length);
	}

	/** Pi knows that a machine came or left. */
	#hearMachines(): void {
		for (const [machine, had] of this.#machines) {
			const status = String(this.#parts.machines().status(machine as MachineId));
			if (status !== had.status)
				this.#machines = new Map([...this.#machines, [machine, { status, at: this.#now() }]]);
		}
	}

	async #reach(machine: string, root: Root): Promise<MachineHost | undefined> {
		const things = await root.get(Things, {});
		const pi = await things.pi({}, root);
		const status = () => String(this.#parts.machines().status(machine as MachineId));
		const had = this.#machines.get(machine);
		if (had === undefined) this.#machines = new Map([...this.#machines, [machine, { at: 0, status: status() }]]);
		const host = await within(
			"the machine",
			reachMachine(things, this.#parts.machines(), pi, machine as ThingId, root),
			30_000,
		);
		const { at, host: before } = this.#machines.get(machine)!;
		// Another connection may be to another machine: what was seen by the one before is of that one.
		const another = (before !== undefined && host !== before) || status() !== this.#machines.get(machine)!.status;
		this.#machines = new Map([
			...this.#machines,
			[machine, { at: another ? this.#now() : at, status: status(), ...(host === undefined ? {} : { host }) }],
		]);
		return host;
	}

	/** Whether each machine whose word is still taken is the one that gave it. */
	async #reachAgain(root: Root): Promise<void> {
		const known = this.#known();
		const { notes } = await (await root.get(Store, {})).all({}, root);
		const machines = new Set(notes.flatMap((note) => (holding(note, known) === undefined ? [] : [note.machine])));
		// One that doesn't answer now has its status changed, which is heard of.
		for (const machine of machines) await this.#reach(machine, root).catch(() => undefined);
	}

	async #noteProjects(root: Root): Promise<void> {
		const store = await root.get(Store, {});
		const { projects } = await store.all({}, root);
		const now = [...this.#starts.all.values()].flatMap((places) => (places ?? []).map(({ folder }) => folder));
		const fresh = [...new Set(now)].filter((folder) => !projects.includes(folder));
		if (fresh.length > 0) await store.projects({ folders: fresh }, root);
		this.#projects = [...projects, ...fresh];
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

	async #nameOf(machine: string, root: Root): Promise<string> {
		const things = await root.get(Things, {});
		const workspace = await things.pi({}, root);
		const caller = callerKey({ kind: "server" } as never);
		const answer = await things.answerOf({ workspace, thing: machine as ThingId, callerKey: caller }, root);
		return answer?.name ?? "";
	}

	async #publish(root: Root): Promise<void> {
		const { notes } = await (await root.get(Store, {})).all({}, root);
		const names = new Map<string, string>();
		for (const machine of new Set(notes.map((note) => note.machine)))
			names.set(machine, await this.#nameOf(machine, root).catch(() => this.#machineNames.get(machine) ?? ""));
		this.#machineNames = names;
		const known = this.#known();
		const rows = notes.flatMap((note) => rowOf(note, known, names.get(note.machine) ?? "") ?? []);
		rows.sort((a, b) => b.sizeKb - a.sizeKb || b.since - a.since);
		this.#show({ ready: true, rows, live: known.live.size });
	}
}

const forever = (root: Root) =>
	new Promise<void>((resolve) => {
		if (over(root)) resolve();
		root.abortSignal?.addEventListener("abort", () => resolve(), { once: true });
	});

/** Where a session's agents work: its main conversation, and the subagents given a place of their own. */
async function followSession(session: SessionId, tell: (places: readonly Place[]) => void, root: Root) {
	const { list } = await root.get(ThingsList, { workspace: session, kind: AgentKind.name, from: "here" });
	const { rows } = await within(
		"a session's agents",
		until(list, (all) => all.rows.length > 0, root),
	);
	const agent = await root.get(AgentKind.contract, { workspace: session, thing: idOf(AgentKind, rows[0]!)! });
	const [location, settings] = [await agent.location.watch(root), await agent.settings.watch(root)];
	const say = () => {
		const all = [location.value, ...settings.value.rows.map((setting) => setting.location)];
		tell(all.flatMap((at) => (at == null ? [] : [{ machine: at.machine, folder: at.folder }])));
	};
	location.start(async () => say());
	settings.start(async () => say());
	say();
	await forever(root);
}

/** The folder a place's sessions start in: a project's. */
const followDefaults: Follow<Row> = async ({ row, parent }, tell, root) => {
	const held = withTicks(
		await root.get(SessionDefaultsKind.contract, { workspace: parent, thing: row as never }),
		"read",
	);
	if (held === undefined) throw new Error("not let in");
	const defaults = await held.defaults.watch(root);
	const say = () => {
		const { location } = defaults.value;
		tell(
			location?.kind === "folder" ? [{ machine: location.location.machine, folder: location.location.folder }] : [],
		);
	};
	defaults.start(async () => say());
	say();
	await forever(root);
};
