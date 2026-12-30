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
import { AgentKind, SessionDefaultsKind, SessionPresence, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import type { View } from "./contract.ts";
import type { Live } from "./finished.ts";
import { type Follow, type Place, Places } from "./follow.ts";
import { type Ask, Hub, Later, PER_HOUR, pullsOf } from "./github.ts";
import { over, soon, within } from "./limits.ts";
import { askCommits, askPulls, type Facts, look, NO_COMMITS } from "./look.ts";
import { madeOf } from "./made.ts";
import { cleanupPlugin } from "./plugin.ts";
import {
	type Due,
	dueOf,
	holding,
	indexOf,
	isUnchecked,
	type Known,
	keyOf,
	othersOf,
	rowOf,
	SEEN_MS,
	storedOf,
	unsure,
} from "./row.ts";
import { Rows } from "./rows.ts";
import { isLate, LATE_MS, lateOf } from "./sources.ts";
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
	/** How often what is said is worked out though nothing was heard, and the soonest it is again when something is. */
	tickMs: 10_000,
	saidMs: 1_000,
	/** How often the lists of sessions and projects are opened anew, and where each works. */
	listMs: 30_000,
	placeMs: 5 * 60_000,
	/** How long until a folder is looked at again, though nothing changed. */
	againMs: 6 * 60 * 60_000,
	/** The same of what GitHub says of one that could go, and of one that wouldn't. */
	askMs: 60 * 60_000,
	idleMs: 6 * 60 * 60_000,
	/** The least between two looks at a folder: twice as long each time, while they go on one after the other. */
	restMs: 60_000,
	/** How much may be asked of GitHub in an hour. */
	perHour: PER_HOUR,
	/** The same, once either didn't answer. */
	retryMs: 60 * 60_000,
};
/** How long each part of a round may take. */
const PART_MS = 60_000;
/** The most a folder rests between two looks, and how long without one until that starts over. */
const MOST_REST_MS = 60 * 60_000;
const RESTED_MS = 3 * MOST_REST_MS;

export type KeeperParts = {
	readonly runtime: () => Pick<ServerRuntime, "host">;
	readonly machines: () => MachineKeep;
	readonly ask: Ask;
	readonly now?: () => number;
	readonly pace?: Partial<typeof PACE>;
};

type Sign = { readonly sign: string; readonly open: boolean };
type MachineSeen = {
	/** When it last came, left or was another. */
	readonly at: number;
	/** When it was last known to be the same; 0: it couldn't be told. */
	readonly checked: number;
	readonly status: string;
	readonly host?: MachineHost;
};
const EMPTY: View = { ready: false, rows: [], live: 0, looking: "", failing: [], unchecked: [], stuck: false };

export class Keeper {
	readonly #parts: KeeperParts;
	readonly #pace: typeof PACE;
	readonly #sessions: Rows;
	readonly #defaults: Rows;
	/** Where each live session works, and the folder each place's sessions start in. */
	readonly #works: Places<Row>;
	/** What else is followed of each: what a person may change of it, and whether one has it open. */
	#signs: ReadonlyMap<string, Sign> = new Map();
	readonly #hub: Hub;
	/** When each folder was last looked at, by this keeper, and how many times one after the other. */
	#looked: ReadonlyMap<string, { readonly at: number; readonly times: number }> = new Map();
	readonly #starts: Places<Row>;
	#notes: readonly Note[] = [];
	#projects: readonly string[] = [];
	#stirs: ReadonlyMap<string, number> = new Map();
	#machines: ReadonlyMap<string, MachineSeen> = new Map();
	/** When what is read by rounds last was; 0: never, or it failed since. */
	#read: Readonly<Record<"archive" | "machines" | "notes", number>> = { archive: 0, machines: 0, notes: 0 };
	/** Since when nothing that Pi tells went by unseen; 0: not yet, or something may have since. */
	#since = 0;
	#root: Root | undefined;
	/** Where each session was seen and isn't noted yet. */
	#unnoted: readonly (Place & { readonly session: SessionId; readonly name: string })[] = [];
	#listeners: readonly (() => void)[] = [];
	/** Those there were when the archive was last read, and when that was. */
	#whole = { there: "", at: 0 };
	/** When a person last asked for every folder to be looked at. */
	#askedAt = 0;
	/** The folders can't be gone over, whatever Pi tells. */
	#stuck = false;
	#startedAt = 0;
	/** When the machines were last asked whether they are the same. */
	#reachedAt = 0;
	#ended = false;
	#names: ReadonlyMap<string, string> = new Map();
	readonly #pokes = { round: () => {}, looks: () => {}, say: () => {} };
	#view: View = EMPTY;

	constructor(parts: KeeperParts) {
		this.#parts = parts;
		this.#pace = { ...PACE, ...parts.pace };
		this.#hub = new Hub(parts.ask, () => this.#now(), this.#pace.perHour);
		const broke = () => this.#broke();
		const now = () => this.#now();
		const list = { now, broke, heard: () => this.#followAll(), anewMs: this.#pace.listMs };
		this.#sessions = new Rows(LiveSessions.name, list);
		this.#defaults = new Rows(AllDefaults.name, list);
		const on = {
			...{ now, broke, heard: () => this.#heard(), anewMs: this.#pace.placeMs },
			stirred: ({ folder }: Place) => {
				// What was seen before the oldest of these is too old by itself.
				const recent = [...this.#stirs].filter(([, at]) => this.#now() - at <= SEEN_MS);
				this.#stirs = new Map([...recent, [folder, this.#now()]]);
			},
		};
		const noted: Follow<Row> = (row, tell, root) => {
			const session = sessionOf(row.row as WorkspaceId);
			return followSession(
				session,
				(places, sign) => {
					this.#signs = new Map([...this.#signs, [session, sign]]);
					this.#unnoted = [...this.#unnoted, ...places.map((place) => ({ session, name: row.name, ...place }))];
					tell(places);
				},
				root,
			);
		};
		this.#works = new Places(noted, { ...on, lateMs: LATE_MS.places });
		this.#starts = new Places(followDefaults, { ...on, lateMs: LATE_MS.projects });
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
		this.#heard();
	}

	again(): void {
		this.#askedAt = this.#now();
		// Whoever asks waits for no rest.
		this.#looked = new Map();
		this.#whole = { there: "", at: 0 };
		this.#pokes.round();
		this.#pokes.looks();
	}

	#now = (): number => this.#parts.now?.() ?? Date.now();

	#heard(): void {
		this.#pokes.say();
		this.#pokes.round();
	}

	/** Something of what Pi tells couldn't be read: what was seen of any folder until now may have changed unseen. */
	#broke(): void {
		this.#since = 0;
		this.#say();
	}

	/** One of those that rounds read was. After too long, as after a failure, something may have gone by unseen. */
	#told(source: "archive" | "machines" | "notes"): void {
		const [now, before] = [this.#now(), this.#read[source]];
		if (before > 0 && isLate(source, before, now)) this.#since = 0;
		this.#read = { ...this.#read, [source]: now };
	}

	async run(root: Root): Promise<void> {
		this.#root = root;
		this.#startedAt = this.#now();
		const scope: Parameters<Rows["run"]>[0] = (fn, context) =>
			this.#parts.runtime().host.root((own) => fn(own as Root), context);
		try {
			await Promise.all([
				this.#sessions.run(scope, root),
				this.#defaults.run(scope, root),
				this.#always(
					"round",
					() =>
						this.#view.failing.length + this.#view.unchecked.length > 0 ? this.#pace.listMs : this.#pace.roundMs,
					this.#pace.togetherMs,
					() => this.#round(root),
					root,
				),
				// Beside it: a folder that takes minutes keeps no new session from being noted.
				this.#always(
					"looks",
					() => this.#pace.roundMs,
					this.#pace.togetherMs,
					() => this.#looks(root),
					root,
				),
				// By itself, and with no wait in it: whatever hangs or fails, what is said gets old.
				this.#always(
					"say",
					() => this.#pace.tickMs,
					this.#pace.saidMs,
					async () => this.#say(),
					root,
				),
			]);
		} finally {
			this.#ended = true;
			this.#say();
		}
	}

	async #always(
		what: "round" | "looks" | "say",
		everyMs: () => number,
		togetherMs: number,
		work: () => Promise<void>,
		root: Root,
	): Promise<void> {
		while (!over(root)) {
			const poked = new Promise<void>((resolve) => {
				this.#pokes[what] = resolve;
			});
			try {
				await work();
				if (what === "looks") this.#stuck = false;
			} catch (error) {
				if (over(root)) return;
				reportError("cleanup: the sessions' folders were not gone over", error, root);
				if (what === "looks") this.#stuck = true;
			}
			await Promise.race([poked, soon(everyMs(), root)]);
			await soon(togetherMs, root);
		}
	}

	#live(): ReadonlyMap<SessionId, Live> {
		return new Map(
			this.#sessions.rows.map(({ row, name, attention, touchedAt }) => [
				sessionOf(row as WorkspaceId),
				{
					...{ name, touchedAt, busy: attention === "working" || attention === "needs-you" },
					open: this.#signs.get(row as string)?.open === true,
				},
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
		this.#heard();
	}

	/**
	 * Reads what no follow tells. Each part goes by itself: one that fails or hangs keeps none of the others from being
	 * read, and is known to have. Nothing of what is said waits for this.
	 */
	async #round(root: Root): Promise<void> {
		const part = async (source: "archive" | "machines" | "notes", work: () => Promise<void>) => {
			try {
				await within(`cleanup: ${source}`, work(), PART_MS);
				this.#told(source);
			} catch (error) {
				if (over(root)) return;
				reportError(`cleanup: ${source} can't be read`, error, root);
				this.#read = { ...this.#read, [source]: 0 };
				this.#broke();
			}
		};
		await part("notes", async () => {
			await this.#readNotes(root);
			await this.#noteLive(root);
			await this.#noteProjects(root);
			await this.#readNotes(root);
		});
		const there = [...this.#sessions.rows, ...this.#defaults.rows]
			.map(({ row, parent }) => `${row} ${parent}`)
			.join();
		const now = this.#now();
		const { archive, machines } = this.#read;
		// Who works or stops is heard of all the time, and moves nothing: these are read when one comes or goes, at their
		// time, and until they can be.
		const due = there !== this.#whole.there || now - this.#whole.at >= this.#pace.roundMs;
		if (this.#sessions.whole && (due || archive === 0)) {
			await part("archive", async () => {
				await this.#noteArchived(root);
				await this.#readNotes(root);
			});
			this.#whole = { there, at: now };
		}
		await part("machines", async () => {
			this.#hearMachines();
			// One that can't be told to be the same keeps its folders from being told of: asked sooner than at its time.
			const unsaid = this.#view.unchecked.length > 0 && now - this.#reachedAt >= this.#pace.listMs;
			if (due || machines === 0 || unsaid) await this.#reachAgain(root);
			await this.#nameMachines(root);
		});
		// From here on nothing that Pi tells goes by unseen.
		const { read, works, projects } = this.#known();
		const known = lateOf(read, this.#now()).length === 0 && projects !== null && ![...works.values()].includes(null);
		if (this.#since === 0 && known) this.#since = this.#now();
		this.#say();
		this.#pokes.looks();
	}

	async #readNotes(root: Root): Promise<void> {
		this.#notes = (await (await root.get(Store, {})).all({}, root)).notes;
	}

	/** Works out what is said of each folder, by what is known now and how old that is. It waits for nothing. */
	#say(): void {
		try {
			// Nobody goes over them any more: caught below.
			if (this.#ended) throw new Error("it ended");
			const known = this.#known();
			const { now, read } = known;
			const index = indexOf(known);
			const rows = this.#notes.flatMap(
				(note) => rowOf(note, known, this.#names.get(note.machine) ?? "", index) ?? [],
			);
			rows.sort((a, b) => b.sizeKb - a.sizeKb || b.since - a.since);
			const failing = lateOf(read, now);
			const unchecked = this.#notes.filter((note) => isUnchecked(note, known, index)).map(({ machine }) => machine);
			const ready = this.#view.ready || failing.length === 0;
			// As it starts, all of it is still to be read.
			const starting = !ready && now - this.#startedAt < PART_MS;
			this.#show({
				...{ ready, rows, live: known.live.size, stuck: this.#stuck, failing: starting ? [] : failing },
				unchecked: [...new Set(unchecked)].map((machine) => this.#names.get(machine) || machine).sort(),
			});
		} catch (error) {
			if (!this.#ended && this.#root !== undefined && !over(this.#root))
				reportError("cleanup: what to say of the folders can't be told", error, this.#root);
			this.#show({ rows: this.#view.rows.map(unsure), failing: ["checks"], unchecked: [] });
		}
	}

	async #looks(root: Root): Promise<void> {
		while (!over(root)) {
			const known = this.#known();
			const index = indexOf(known);
			const again = {
				...this.#pace,
				askedAt: this.#askedAt,
				freeAt: this.#hub.freeAt,
				restUntil: this.#restUntil(),
			};
			let first: { note: Note; due: Due } | undefined;
			for (const note of this.#notes) {
				const due = dueOf(note, known, again, index);
				if (due !== undefined) {
					first = { note, due };
					break;
				}
			}
			if (first === undefined) return;
			this.#show({ looking: first.note.folder });
			try {
				await this.#attend(first.note, first.due, root);
				await this.#readNotes(root);
			} catch (error) {
				// What was asked until now is kept: it goes on from there once it may.
				if (!(error instanceof Later)) throw error;
			} finally {
				this.#show({ looking: "" });
			}
			this.#say();
		}
	}

	#restUntil(): ReadonlyMap<string, number> {
		return new Map(
			[...this.#looked].map(([key, { at, times }]) => [
				key,
				at + Math.min(this.#pace.restMs * 2 ** (times - 1), MOST_REST_MS),
			]),
		);
	}

	#rest(note: Note): void {
		const [now, key] = [this.#now(), keyOf(note)];
		const had = this.#looked.get(key);
		const times = had !== undefined && now - had.at < RESTED_MS ? had.times + 1 : 1;
		const recent = [...this.#looked].filter(([, { at }]) => now - at < RESTED_MS);
		this.#looked = new Map([...recent, [key, { at: now, times }]]);
	}

	/** Has the folder of `note` looked at, or GitHub asked one thing about it, and keeps what they say. */
	async #attend(note: Note, due: Due, root: Root): Promise<void> {
		const store = await root.get(Store, {});
		const { session, machine, folder, archivedAt } = note;
		const keep = (at: number, facts: Facts) =>
			// Restored, or archived, meanwhile: it is of before, and isn't kept.
			store.looked({ session, machine, folder, archivedAt, at, facts: JSON.stringify(facts) }, root);
		const before = storedOf(note);
		// From before it began: what changed meanwhile may not be in it.
		const now = this.#now();
		if (due === "look" || before === undefined) {
			const known = this.#known();
			const around = { projects: known.projects, others: othersOf(session, known) };
			const facts = await look({ folder, session, around }, () => this.#reach(machine, root), root).finally(() =>
				this.#rest(note),
			);
			const branches = ({ repos }: Facts) =>
				JSON.stringify(repos.map(({ branch, tips, remotes }) => [branch, tips.map((tip) => tip.branch), remotes]));
			const same = before !== undefined && branches(before) === branches(facts);
			await keep(now, {
				...facts,
				...(same ? { pulls: before.pulls } : {}),
				// Its commits may be others; where those that are the same were found is no less true.
				commits: { ...NO_COMMITS, proofs: before?.commits.proofs ?? [] },
			});
			return;
		}
		// Only what is newer than when a person last asked, or than what is due.
		const hub = this.#hub.from(Math.max(now - this.#pace.askMs, this.#askedAt));
		if (due === "pulls")
			return void (await keep(note.lookedAt, { ...before, pulls: await askPulls(before, hub, now, root) }));
		const commits = await askCommits(before, hub, now, root);
		let { pulls } = before;
		// Shown beside one that is archived, by the lists all the folders of its repo share.
		if (archivedAt > 0 && commits.failed === null) {
			try {
				const listed = await Promise.all(before.repos.map((repo) => pullsOf(repo, hub, true)));
				pulls = { at: hub.at, triedAt: now, failed: null, all: listed.flat() };
			} catch (error) {
				if (over(root)) throw error;
				// Only their links are missing.
			}
		}
		await keep(note.lookedAt, { ...before, pulls, commits });
	}

	#known(): Known {
		const { archive, machines, notes } = this.#read;
		// Of two, the one that was read longest ago; 0, that one couldn't be, is less than any.
		const projects = Math.min(this.#defaults.at, this.#starts.at);
		return {
			...{ now: this.#now(), since: this.#since, live: this.#live(), works: this.#works.all, stirs: this.#stirs },
			read: { sessions: this.#sessions.at, places: this.#works.at, projects, archive, machines, notes },
			projects: [...this.#starts.all.values()].includes(null) ? null : this.#projects,
			machines: this.#machines,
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
			const sign = this.#signOf(session);
			const same =
				had.every(
					(note) =>
						note.name === name && (sign === "" || note.sign === sign) && note.archivedAt === 0 && !note.deleted,
				) && places.every((place) => had.some((o) => o.machine === place.machine && o.folder === place.folder));
			if (same) continue;
			const made = places.map((place) => ({ session, ...place, made: madeOf(place.folder, session) }));
			await store.note({ session, name, sign, at: this.#now(), places: made }, root);
		}
		this.#unnoted = this.#unnoted.slice(seen.length);
		const live = this.#live();
		this.#signs = new Map([...this.#signs].filter(([session]) => live.has(session as SessionId)));
	}

	/** What a person may change of a session, all of it; `""`: it isn't known now. */
	#signOf(session: SessionId): string {
		const row = this.#sessions.rows.find((each) => (each.row as string) === session);
		const sign = this.#signs.get(session)?.sign;
		if (row === undefined || sign === undefined || this.#works.all.get(session) == null) return "";
		return JSON.stringify([row.name, row.parent, sign]);
	}

	/** Pi knows that a machine came or left. */
	#hearMachines(): void {
		for (const [machine, had] of this.#machines) {
			const status = this.#statusOf(machine);
			if (status !== had.status) this.#setMachine(machine, { status, at: this.#now(), checked: this.#now() });
		}
	}

	#statusOf = (machine: string): string => String(this.#parts.machines().status(machine as MachineId));

	#setMachine(machine: string, seen: MachineSeen): void {
		this.#machines = new Map([...this.#machines, [machine, seen]]);
	}

	async #reach(machine: string, root: Root): Promise<MachineHost | undefined> {
		const things = await root.get(Things, {});
		const pi = await things.pi({}, root);
		if (!this.#machines.has(machine))
			this.#setMachine(machine, { at: 0, checked: this.#now(), status: this.#statusOf(machine) });
		const host = await within(
			"the machine",
			reachMachine(things, this.#parts.machines(), pi, machine as ThingId, root),
			30_000,
		);
		const [now, status, had] = [this.#now(), this.#statusOf(machine), this.#machines.get(machine)!];
		// Another connection may be to another machine, and so may one after a while without a word: what was seen by the one
		// before is of that one.
		const another =
			(had.host !== undefined && host !== had.host) || status !== had.status || isLate("machines", had.checked, now);
		this.#setMachine(machine, {
			...{ at: another ? now : had.at, checked: now, status },
			...(host === undefined ? {} : { host }),
		});
		return host;
	}

	/** Whether each machine whose word is still taken is the one that gave it. */
	async #reachAgain(root: Root): Promise<void> {
		this.#reachedAt = this.#now();
		const known = this.#known();
		const index = indexOf(known);
		const machines = new Set(
			this.#notes.flatMap((note) => {
				const facts = holding(note, known, index);
				return facts === undefined || facts.real === null ? [] : [note.machine];
			}),
		);
		await Promise.all(
			[...machines].map(async (machine) => {
				try {
					await this.#reach(machine, root);
				} catch (error) {
					if (over(root)) return;
					reportError("cleanup: a machine didn't answer", error, root);
					const had = this.#machines.get(machine);
					if (had !== undefined) this.#setMachine(machine, { ...had, checked: 0 });
				}
			}),
		);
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
		);
		return found;
	}

	async #nameMachines(root: Root): Promise<void> {
		const things = await root.get(Things, {});
		const workspace = await things.pi({}, root);
		const caller = callerKey({ kind: "server" } as never);
		const names = await Promise.all(
			[...new Set(this.#notes.map(({ machine }) => machine))].map(async (machine) => {
				const answer = await things.answerOf({ workspace, thing: machine as ThingId, callerKey: caller }, root);
				return [machine, answer?.name ?? ""] as const;
			}),
		);
		this.#names = new Map(names);
	}
}

const forever = (root: Root) =>
	new Promise<void>((resolve) => {
		if (over(root)) resolve();
		root.abortSignal?.addEventListener("abort", () => resolve(), { once: true });
	});

/**
 * Where a session's agents work: its main conversation, and the subagents given a place of their own. With it, what a
 * person may change of them, and whether one has the session open.
 */
async function followSession(session: SessionId, tell: (places: readonly Place[], sign: Sign) => void, root: Root) {
	const { list } = await root.get(ThingsList, { workspace: session, kind: AgentKind.name, from: "here" });
	const { rows } = await within(
		"a session's agents",
		until(list, (all) => all.rows.length > 0, root),
	);
	const agent = await root.get(AgentKind.contract, { workspace: session, thing: idOf(AgentKind, rows[0]!)! });
	const here = await (await root.get(SessionPresence, { session })).count.watch(root);
	const [location, settings, model] = [
		await agent.location.watch(root),
		await agent.settings.watch(root),
		await agent.model.watch(root),
	];
	const say = () => {
		const chosen = settings.value.rows.map((one) => [one.conversation, one.model ?? null, one.location ?? null]);
		const all = [location.value, ...settings.value.rows.map((setting) => setting.location)];
		tell(
			all.flatMap((at) => (at == null ? [] : [{ machine: at.machine, folder: at.folder }])),
			{ sign: JSON.stringify([location.value, model.value, chosen.sort()]), open: here.value > 0 },
		);
	};
	location.start(async () => say());
	settings.start(async () => say());
	model.start(async () => say());
	here.start(async () => say());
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
