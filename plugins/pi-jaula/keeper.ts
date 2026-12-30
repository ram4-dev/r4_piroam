// Shuts sessions in and lets them out. What a person decided is kept first, and `settle` makes Pi be so: it runs before a
// session's worker starts, so no agent works on a machine that is on without its cage; when that can't be done the worker
// doesn't start, and says why. It only writes in Pi: the machine is asked for the cage at the first use.

import {
	BACKGROUND_CONTEXT,
	type Context,
	callerKeyOf,
	type EpochMs,
	idOf,
	invalid,
	type Reference,
	type RequestId,
	reportError,
	type SessionId,
	type ThingId,
	ThingsList,
	until,
	uuidv7,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import {
	makeThing,
	RequestOutcomeOf,
	type ServerRuntime,
	Things,
	type Transport,
	type TransportEvents,
} from "@earendil-works/pi-roam/v1/server";
import {
	type MachineHost,
	type MachineKeep,
	reachMachine,
	reconnectMachine,
} from "@earendil-works/pi-roam/v1/server/environments";
import { AgentKind } from "@earendil-works/pi-roam/v1/sessions";
import {
	type Accounts,
	Cage,
	type CageId,
	type CageNow,
	type EmptiedRepo,
	type Grant,
	type Lasts,
	type LogRow,
	type MachineNow,
	type Mode,
	Opening,
	type View,
} from "./contract.ts";
import { act, type Emptied, emptiedIn, enter, NoCage, nameOf, type Plan } from "./door.ts";
import { HOUR_MS, Lines, soon } from "./limits.ts";
import { messages } from "./messages.ts";
import { unknownPlugins } from "./paths.ts";
import { jaulaPlugin } from "./plugin.ts";
import { Roles, type Root, type Seen } from "./roles.ts";
import { type CageRow, type MachineRow, NOTHING, type Seal, Store, type Write } from "./store.ts";
import { refusalOf } from "./words.ts";

/** How often a session at work is looked at again: a machine may have come since. */
const LOOK_MS = 30_000;
/** How long after its last use a session counts as no longer at work. */
const QUIET_MS = 5_000;
const FINE = { why: "", detail: "" } as const;
const NO_SHELL = /[\n\0]/;

export class Keeper {
	readonly #runtime: () => ServerRuntime;
	readonly #keep: () => MachineKeep;
	readonly #roles: Roles;
	readonly #lines = new Lines<string>();
	readonly #listeners = new Set<() => void>();
	readonly #looked = new Map<string, number>();
	/** What a cage said it closed, by session. */
	readonly #closed = new Map<string, { ports: number[]; can: boolean }>();
	/** The folder that was empty when its session's cage was made: a worktree may be put in its place. */
	readonly #empty = new Map<string, string>();
	/** Those that aren't as it was decided yet, and when each is tried again. */
	readonly #owed = new Map<string, { tries: number; at: number }>();
	/** When each cage was used last, and when what it may harm was kept last. */
	readonly #used = new Map<string, { at: number; kept: number }>();
	readonly #following = new Set<string>();
	/** The sessions being moved into their cage: their folder is known, and no machine is asked for it. */
	readonly placing = new Set<string>();
	#store!: Reference<typeof Store>;
	#root: Root | undefined;
	/** Ends with this plugin's life on the server: work left halfway then keeps nobody waiting. */
	live: Context = BACKGROUND_CONTEXT;
	#opened: Promise<void> | undefined;
	readonly #machines = new Map<string, MachineRow>();
	readonly #cages = new Map<string, CageRow>();
	readonly #seals = new Map<string, Seal>();
	readonly #grants = new Map<string, Grant>();
	readonly #asks = new Map<string, string>();
	readonly #repos = new Map<string, EmptiedRepo>();
	#log: readonly LogRow[] = [];

	constructor(runtime: () => ServerRuntime, keep: () => MachineKeep) {
		this.#runtime = runtime;
		this.#keep = keep;
		this.#roles = new Roles(runtime);
	}

	// --- What it knows

	/** Reads what is kept, once; everything else waits for it. */
	open(root: Root): Promise<void> {
		this.#opened ??= (async () => {
			this.#store = await root.get(Store, {});
			const all = await this.#store.all({}, root);
			for (const row of all.machines) this.#machines.set(row.machine, row);
			for (const row of all.cages) this.#cages.set(row.session, row);
			for (const row of all.seals) this.#seals.set(`${row.session} ${row.machine}`, row);
			for (const row of all.grants) this.#grants.set(row.id, row);
			for (const row of all.asks) this.#asks.set(row.request, row.session);
			for (const row of all.repos) this.#repos.set(`${row.machine} ${row.copy}`, row);
			this.#log = all.log;
			this.#root = root;
		})();
		return this.#opened;
	}

	listen(listener: () => void): () => void {
		this.#listeners.add(listener);
		return () => this.#listeners.delete(listener);
	}

	#changed(): void {
		for (const listener of this.#listeners) listener();
	}

	/** Kept first, and then believed. */
	async #write(write: Partial<Write>, ctx: Root): Promise<void> {
		const whole = { ...NOTHING, ...write };
		this.#log = await this.#store.write(whole, ctx);
		for (const session of whole.uncaged) this.#cages.delete(session);
		for (const { session, machine } of whole.unsealed) this.#seals.delete(`${session} ${machine}`);
		for (const id of whole.ungranted) this.#grants.delete(id);
		for (const request of whole.answered) this.#asks.delete(request);
		for (const { machine, copy } of whole.unrepoed) this.#repos.delete(`${machine} ${copy}`);
		for (const row of whole.repos) this.#repos.set(`${row.machine} ${row.copy}`, row);
		for (const row of whole.machines) this.#machines.set(row.machine, row);
		for (const row of whole.cages) this.#cages.set(row.session, row);
		for (const row of whole.seals) this.#seals.set(`${row.session} ${row.machine}`, row);
		for (const row of whole.grants) this.#grants.set(row.id, row);
		for (const row of whole.asks) this.#asks.set(row.request, row.session);
		this.#changed();
	}

	cageOf = (session: string): CageRow | undefined => {
		const row = this.#cages.get(session);
		return row === undefined || row.cage === "" ? undefined : row;
	};
	sessionOf = (cage: string): string | undefined =>
		[...this.#cages.values()].find((row) => (row.cage as string) === cage)?.session;
	machineOf = (row: CageRow): MachineRow | undefined => this.#machines.get(row.machine);

	#accountsOf(machine: string): Accounts {
		const row = this.#machines.get(machine);
		return { github: row?.github ?? false, agents: row?.agents ?? false };
	}

	grantsOf(row: Pick<CageRow, "session" | "machine">): Grant[] {
		const now = Date.now();
		return [...this.#grants.values()]
			.filter(
				(grant) =>
					grant.machine === row.machine &&
					(grant.session === "" || grant.session === row.session) &&
					(grant.until === 0 || grant.until > now),
			)
			.sort((a, b) => a.at - b.at);
	}

	#planOf(row: CageRow): Plan {
		const { session, folder, round } = row;
		return { session, folder, round, accounts: this.#accountsOf(row.machine), grants: this.grantsOf(row) };
	}

	/** Names the cage that `session` is to be in now: a way into one with another name is left. */
	nameOf = (session: string): string => {
		const row = this.cageOf(session);
		return row === undefined ? "" : nameOf(this.#planOf(row));
	};

	now(cage: CageId): CageNow {
		const row = [...this.#cages.values()].find((each) => each.cage === cage);
		if (row === undefined)
			return {
				...{ on: "", machine: "?" as MachineId, folder: "", accounts: { github: false, agents: false } },
				...{ grants: [], trouble: FINE, closed: [], closes: false, seen: false },
			};
		const closed = this.#closed.get(row.session);
		const machine = this.machineOf(row);
		return {
			on: machine?.name ?? "",
			machine: row.machine,
			folder: row.folder,
			accounts: this.#accountsOf(row.machine),
			grants: this.grantsOf(row),
			trouble: { why: row.why, detail: row.detail },
			closed: closed?.ports ?? [],
			closes: closed?.can ?? machine?.python ?? false,
			seen: closed !== undefined && (row.why === "" || row.why === "admin"),
		};
	}

	/** The page's: every machine of Pi's, on or off. */
	async view(ctx: Root): Promise<View> {
		await this.open(ctx);
		const things = await ctx.get(Things, {});
		const pi = await things.pi({}, ctx);
		const seen = await this.#roles.machines(pi as string as SessionId, ctx);
		const kinds = await Promise.all(
			seen.map(async (one) => ({ one, kind: (await things.answerOf(server(pi, one.machine), ctx))?.kind })),
		);
		const cages = [...this.#cages.values()];
		// One with trouble isn't shut in: it is told apart. Of a machine that is off, all who still have a cage are left to do.
		const insideOf = (machine: string, on: boolean) =>
			cages.filter((each) => each.cage !== "" && (each.machine as string) === machine && (!on || each.why === ""))
				.length;
		const machines = kinds
			.filter(({ kind }) => kind !== Cage.name)
			.map(({ one: { machine, name } }): MachineNow => {
				const row = this.#machines.get(machine);
				return {
					machine: machine as string as MachineId,
					name,
					on: row?.on ?? false,
					accounts: row === undefined ? { github: true, agents: true } : this.#accountsOf(machine),
					sessions: insideOf(machine, row?.on ?? false),
					trouble: FINE,
					closesPorts: row?.python ?? false,
				};
			});
		const known = new Set(machines.map(({ machine }) => machine as string));
		for (const row of this.#machines.values())
			if (row.on && !known.has(row.machine))
				machines.push({
					...{ machine: row.machine, name: row.name, on: true, accounts: this.#accountsOf(row.machine) },
					...{ sessions: insideOf(row.machine, true) },
					...{ trouble: { why: "gone", detail: "" }, closesPorts: row.python },
				});
		return {
			machines,
			grants: [...this.#grants.values()].filter(({ until }) => until === 0 || until > Date.now()),
			loose: cages
				.filter(({ cage }) => cage === "")
				.map(({ session, name, who, at }) => ({ session: session as SessionId, name, who, at: at as EpochMs })),
			troubled: cages
				.filter(({ cage, why }) => cage !== "" && why !== "")
				.map(({ session, name, why, detail }) => ({
					session: session as SessionId,
					name,
					trouble: { why, detail },
				})),
			emptied: [...this.#repos.values()],
			unknown: unknownPlugins(
				this.#runtime()
					.plugins.rows()
					.all.flatMap(({ manifest }) =>
						manifest === null ? [] : [{ name: manifest.name, title: manifest.title }],
					),
			),
			log: this.#log.slice(0, 50),
		};
	}

	// --- Shutting in and letting out

	/** Runs `work` as Pi's server, one at a time for each session. */
	#for<T>(session: string, work: (ctx: Root) => Promise<T>): Promise<T> {
		return this.#lines.in(
			session,
			() =>
				this.#runtime().host.root(async (ctx) => {
					await this.open(ctx as Root);
					return work(ctx as Root);
				}, this.live) as Promise<T>,
		);
	}

	/** Makes Pi be as it was decided about `session`. Rejects when it can't: then nothing of it may run. */
	settle = (session: SessionId): Promise<void> => this.#for(session, (ctx) => this.#settle(session, ctx));

	async #settle(session: SessionId, ctx: Root): Promise<void> {
		const workspace = session as string as WorkspaceId;
		// Gone, or about to be.
		if ((await (await ctx.get(Things, {})).answerOf(server(workspace, workspace), ctx)) === null) return;
		const row = this.#cages.get(session);
		if (row !== undefined && row.cage !== "") {
			if (this.#machines.get(row.machine)?.on !== true) return this.#release(row, ctx);
			const things = await ctx.get(Things, {});
			if ((await things.answerOf(server(workspace, row.cage as string as ThingId), ctx)) !== null) {
				await this.#seal(session, row.cage, ctx);
				// Halfway, if this was cut before.
				return this.#move(session, row.machine, row.cage, ctx);
			}
			// Someone deleted it, maybe its own agents, who may in their session: it gets another.
			const next = { ...row, cage: await this.#makeCage(session, this.#machines.get(row.machine)!.name, ctx) };
			await this.#write({ cages: [next] }, ctx);
			await this.#seal(session, next.cage, ctx);
			await this.#move(session, row.cage, next.cage, ctx);
			// On the machine itself: the plugin was off for a while, and let it out.
			return this.#move(session, row.machine, next.cage, ctx);
		}
		const on = [...this.#machines.values()].filter((each) => each.on);
		if (row !== undefined || on.length === 0) {
			// Nothing of ours, for whoever never used it.
			if (row !== undefined || this.#machines.size > 0) await this.#sweep(session, ctx);
			return this.#unseal(session, ctx);
		}
		const agent = await agentOf(workspace, ctx);
		if (agent === undefined) return;
		const at = agent.location.value;
		const machine = at === null ? undefined : on.find((each) => (each.machine as string) === at.machine);
		if (at === null || machine === undefined) {
			// It works elsewhere: it can't come here without a cage. One that a shut-in session opened has no machine at all.
			const shut = [...this.#cages.values()].flatMap((each) => (each.cage === "" ? [] : [each.session]));
			if (await this.#roles.heir(session, shut, ctx)) return this.#seal(session, "", ctx);
			for (const seen of await this.#roles.machines(session, ctx))
				if (on.some((each) => (each.machine as string) === seen.machine)) await this.#close(session, seen, ctx);
			return;
		}
		const { info } = await ctx.get(Workspace, { workspace });
		const thing = await this.#makeCage(session, machine.name, ctx);
		const cage: CageRow = {
			...{ session, name: info.value.name, cage: thing, machine: machine.machine, folder: at.folder },
			...{ who: "", at: Date.now(), round: 0, why: "", detail: "" },
		};
		await this.#write({ cages: [cage] }, ctx);
		// Closed first: whatever fails after this leaves it with no machine, never with one that is loose.
		await this.#seal(session, thing, ctx);
		await this.#move(session, machine.machine, thing as string, ctx);
	}

	async #makeCage(session: SessionId, name: string, ctx: Root): Promise<CageId> {
		const by = { kind: "plugin", plugin: jaulaPlugin.name } as const;
		const workspace = session as string as WorkspaceId;
		const input = { workspace, name, input: {}, by, key: `cage/${uuidv7()}` };
		return (await makeThing(await ctx.get(Things, {}), Cage, input, ctx)).thing;
	}

	/** The cage `cage` was deleted: if a session was in it, it gets another. */
	lost(cage: string): void {
		const session = this.sessionOf(cage);
		if (session !== undefined) this.#later("a deleted cage", () => this.settle(session as SessionId));
	}

	/** Moves every conversation of `session` that works on `from` to `to`, in the same folder. */
	async #move(session: SessionId, from: string, to: string, ctx: Root): Promise<void> {
		const agent = await agentOf(session as string as WorkspaceId, ctx);
		const configure = agent === undefined ? undefined : withTicks(agent, "configure");
		if (agent === undefined || configure === undefined) throw new Error("the session has no agent to move");
		const machine = to as MachineId;
		this.placing.add(session);
		try {
			const settings = await until(agent.settings, () => true, ctx);
			for (const { conversation, location } of settings.rows)
				if (location != null && (location.machine as string) === from)
					await configure.moveLocation({ conversation, location: { machine, folder: location.folder } }, ctx);
			const at = agent.location.value;
			if (at !== null && (at.machine as string) === from)
				await configure.moveLocation({ location: { machine, folder: at.folder } }, ctx);
		} finally {
			this.placing.delete(session);
		}
	}

	/** Closes every machine but `cage` to `session`, and makes sure of it. */
	async #seal(session: SessionId, cage: CageId | "", ctx: Root): Promise<void> {
		this.#looked.set(session, Date.now());
		const still: string[] = [];
		for (const seen of await this.#roles.machines(session, ctx)) {
			// One of its own from before is about to be removed, and lets nobody in.
			if ((seen.machine as string) === cage || seen.kind === Cage.name) continue;
			await this.#close(session, seen, ctx);
			// An Admin of a place above passes any role: only a person can take that away.
			if (await this.#roles.may(session, seen.machine, ctx)) still.push(seen.name);
		}
		const row = this.#cages.get(session);
		if (row === undefined) return;
		const [why, detail] =
			still.length > 0 ? ["admin", still.join(", ")] : row.why === "admin" ? ["", ""] : [row.why, row.detail];
		if (why !== row.why || detail !== row.detail) await this.#write({ cages: [{ ...row, why, detail }] }, ctx);
	}

	async #close(session: SessionId, seen: Seen, ctx: Root) {
		if (!(await this.#roles.may(session, seen.machine, ctx))) return;
		const seal = await this.#roles.close(session, seen, ctx);
		if (!this.#seals.has(`${session} ${seen.machine}`)) await this.#write({ seals: [seal] }, ctx);
	}

	/** Gives back the machines that were closed to `session`, and no other; `first`: the one it can't do without. */
	async #unseal(session: string, ctx: Root, first = ""): Promise<void> {
		const mine = [...this.#seals.values()].filter((seal) => seal.session === session);
		const failed: unknown[] = [];
		// One that can't be given back keeps none of the others: it is tried again (`run`).
		for (const seal of mine)
			try {
				await this.#roles.open(seal, ctx);
				await this.#write({ unsealed: [{ session, machine: seal.machine }] }, ctx);
			} catch (error) {
				if (seal.machine === first) throw error;
				failed.push(error);
			}
		if (failed.length > 0) reportError("jaula: a machine isn't given back yet", failed[0], ctx);
	}

	/** Lets one out: it goes on in the same folder of the machine. `loose`: a person said so of it alone. */
	async #release(row: CageRow, ctx: Root, loose?: { who: string }): Promise<void> {
		const session = row.session as SessionId;
		await this.#unseal(session, ctx, row.machine);
		await this.#move(session, row.cage, row.machine, ctx);
		if (loose === undefined) await this.#write({ uncaged: [session] }, ctx);
		else await this.#write({ cages: [{ ...row, cage: "" as CageId, who: loose.who, at: Date.now() }] }, ctx);
		this.#closed.delete(session);
		this.#later("a cage is left running", () => this.#end(row));
		// Later: whoever let it out did so through this very thing, and waits for its answer.
		this.#later("a cage stays in its session", async () => {
			await soon(1_000, this.live);
			await this.#for(session, (own) => this.#sweep(session, own));
		});
	}

	/** Removes the cages in `session` that aren't its own any more. */
	async #sweep(session: SessionId, ctx: Root): Promise<void> {
		const { list } = await ctx.get(ThingsList, {
			workspace: session as string as WorkspaceId,
			kind: Cage.name,
			from: "here",
		});
		const things = await ctx.get(Things, {});
		for (const { thing } of (await until(list, () => true, ctx)).rows)
			if ((thing as string) !== this.cageOf(session)?.cage) await things.remove({ thing }, ctx);
	}

	/** Stops the cage of `row` on its machine; `forget` deletes what it kept there; `unless`: but one with that name. */
	#end = (row: CageRow, ...how: readonly string[]): Promise<void> => this.#act(row, ["end", row.session, ...how]);

	/** One of the script's acts about `row`; a repository that it found emptied is told. */
	async #act(row: CageRow, args: readonly string[]): Promise<void> {
		await this.#runtime().host.root(async (ctx) => {
			const said = await act(await this.#hostOf(row, ctx as Root), args, ctx);
			await this.#emptied(row, emptiedIn(said), ctx as Root);
		}, this.live);
	}

	async #emptied({ name, machine }: CageRow, found: Emptied | undefined, ctx: Root): Promise<void> {
		if (found === undefined || this.#repos.has(`${machine} ${found.copy}`)) return;
		const { copy, repo, at } = found;
		await this.#write(
			{
				repos: [{ machine, copy, repo, name, at: at as EpochMs }],
				notes: [{ act: "emptied", who: "", name, what: repo }],
			},
			ctx,
		);
	}

	/** What a person decided about an emptied repository: to put back what it lacks, or to drop the copy. */
	settleRepo = (machine: MachineId, copy: string, how: "restore" | "discard", who: string): Promise<void> =>
		this.#for("", async (ctx) => {
			const row = this.#repos.get(`${machine} ${copy}`);
			if (row === undefined) return;
			const pi = await (await ctx.get(Things, {})).pi({}, ctx);
			try {
				await act(await this.#reach(machine, pi, ctx), [how, copy], ctx);
			} catch (error) {
				if (!(error instanceof NoCage)) throw error;
				throw invalid("args", `jaula: ${error.trouble.why} ${error.trouble.detail}`, {
					message: refusalOf(error.trouble),
				});
			}
			const note = { act: how === "restore" ? ("mended" as const) : ("discarded" as const), who };
			await this.#write(
				{ unrepoed: [{ machine, copy }], notes: [{ ...note, name: row.name, what: row.repo }] },
				ctx,
			);
		});

	/** Work nobody waits for; tried a few times, as the machine may be away. */
	#later(what: string, work: () => Promise<unknown>): void {
		void (async () => {
			for (let tries = 0; ; tries++)
				try {
					await work();
					return;
				} catch (error) {
					if (this.live.abortSignal?.aborted === true) return;
					if (tries >= 5) return reportError(`jaula: ${what}`, error, this.live);
					await soon(2_000 * 4 ** tries, this.live);
				}
		})();
	}

	removed = (session: string): Promise<void> =>
		this.#for(session, async (ctx) => {
			const row = this.#cages.get(session);
			const mine = [...this.#seals.values()].filter((seal) => seal.session === session);
			for (const seal of mine) await this.#roles.open(seal, ctx).catch(() => undefined);
			await this.#write(
				{
					uncaged: [session],
					unsealed: mine.map(({ machine }) => ({ session, machine })),
					ungranted: [...this.#grants.values()].filter((each) => each.session === session).map(({ id }) => id),
					answered: [...this.#asks].filter(([, whose]) => whose === session).map(([request]) => request),
				},
				ctx,
			);
			if (row !== undefined && row.cage !== "") this.#later("a cage is left behind", () => this.#end(row, "forget"));
		});

	// --- What people decide

	async turn(machine: MachineId, on: boolean, who: string, running: readonly SessionId[]): Promise<void> {
		await this.#turn(machine, on, who).catch((error) => {
			if (!(error instanceof NoCage)) throw error;
			throw invalid("args", `jaula: ${error.trouble.why} ${error.trouble.detail}`, {
				message: refusalOf(error.trouble),
			});
		});
		// Those at work now, at once; the others before their next message.
		const about = on
			? running
			: [...this.#cages.values()].flatMap((row) => (row.machine === machine ? [row.session] : []));
		const sealed = on ? [] : [...this.#seals.values()].map(({ session }) => session);
		for (const session of new Set<string>([...about, ...sealed])) this.#sure(session);
	}

	/** Settles `session` in its own time: one that can't be now is told once and tried ever less often (`run`). */
	#sure(session: string): void {
		void this.settle(session as SessionId).then(
			() => this.#owed.delete(session),
			(error) => {
				const tries = (this.#owed.get(session)?.tries ?? 0) + 1;
				this.#owed.set(session, { tries, at: Date.now() + Math.min(3_600_000, 10_000 * 2 ** tries) });
				if (tries === 1) reportError("jaula: a session waits for another try", error, this.live);
			},
		);
	}

	#turn = (machine: MachineId, on: boolean, who: string): Promise<void> =>
		this.#for("", async (ctx) => {
			const had = this.#machines.get(machine);
			if (had?.on === on || (had === undefined && !on)) return;
			let row: MachineRow;
			if (on) {
				const things = await ctx.get(Things, {});
				const pi = await things.pi({}, ctx);
				const answer = await things.answerOf(server(pi, machine as string as ThingId), ctx);
				if (answer === null || answer.kind === Cage.name) throw invalid("args", "jaula: no such machine in Pi");
				const host = await this.#reach(machine, pi, ctx);
				const said = await act(host, ["check"], ctx);
				if (host.terminals === undefined) throw new NoCage("terminals", "");
				row = {
					...{ machine, name: answer.name, on, github: had?.github ?? true, agents: had?.agents ?? true },
					...{ home: host.home, uploads: host.uploads, python: /JAULA-OK 1/.test(said) },
				};
			} else row = { ...had!, on };
			const note = { act: on ? ("on" as const) : ("off" as const), who, name: row.name, what: "" };
			await this.#write({ machines: [row], notes: [note] }, ctx);
		});

	setAccounts = (machine: MachineId, accounts: Accounts, who: string): Promise<void> =>
		this.#for("", async (ctx) => {
			const row = this.#machines.get(machine);
			if (row === undefined) throw invalid("args", "jaula: turn the machine on first");
			const what = [accounts.github ? "GitHub" : "", accounts.agents ? "Claude Code, Codex…" : ""].filter(Boolean);
			const note = { act: "accounts" as const, who, name: row.name, what: what.join(", ") };
			await this.#write({ machines: [{ ...row, ...accounts }], notes: [note] }, ctx);
		});

	/** Opens something to `session`, or to every session of its machine. */
	allow = (session: string, asked: { what: string; mode: Mode; lasts: Lasts }, who: string, why = "", id = uuidv7()) =>
		this.#for(session, (ctx) => this.#allow(session, asked, who, why, id, ctx));

	async #allow(
		session: string,
		{ what: asked, mode, lasts }: { what: string; mode: Mode; lasts: Lasts },
		who: string,
		why: string,
		id: string,
		ctx: Root,
	): Promise<void> {
		const row = this.cageOf(session);
		const machine = row === undefined ? undefined : this.machineOf(row);
		if (row === undefined || machine === undefined) throw invalid("args", "jaula: the session isn't in a cage");
		if (this.#grants.has(id)) return;
		const what = await this.#checked(asked, mode, row, machine, ctx);
		const now = Date.now();
		const grant: Grant = {
			...{ id, session: lasts === "machine" ? "" : session, name: row.name, machine: row.machine, what, mode },
			...{ at: now as EpochMs, until: lasts === "hour" ? now + HOUR_MS : 0, who, why },
		};
		const name = lasts === "machine" ? machine.name : row.name;
		const note = { act: "allowed" as const, who, name, what: `${mode} ${what} (${lasts})` };
		await this.#write({ grants: [grant], notes: [note] }, ctx);
		await this.#renew(row, ctx);
	}

	/** Refuses in words what couldn't be opened to `session`. */
	check = (session: string, { what, mode }: { what: string; mode: Mode }): Promise<void> =>
		this.#for(session, async (ctx) => {
			const row = this.cageOf(session);
			const machine = row === undefined ? undefined : this.machineOf(row);
			if (row === undefined || machine === undefined) throw invalid("args", "jaula: the session isn't in a cage");
			await this.#checked(what, mode, row, machine, ctx);
		});

	/** What may be opened, as its machine spells it. */
	async #checked(what: string, mode: Mode, row: CageRow, machine: MachineRow, ctx: Root): Promise<string> {
		if (mode === "port") {
			if (!/^\d{1,5}$/.test(what) || Number(what) < 1 || Number(what) > 65_535)
				throw invalid("args", `jaula: ${what} is no port`, { message: messages.message("noPort", what) });
			return String(Number(what));
		}
		if (!/^(\/|~(\/|$))/.test(what) || NO_SHELL.test(what))
			throw invalid("args", `jaula: ${what} is no full path`, { message: messages.message("noPath", what) });
		const host = await this.#hostOf(row, ctx);
		const real = await host.env.canonicalPath(what, ctx);
		if (!real.ok)
			throw invalid("args", `jaula: ${what} isn't on ${machine.name}: ${real.error.message}`, {
				message: messages.message("notThere", what, machine.name),
			});
		const path = real.value;
		if (`${machine.home}/`.startsWith(path === "/" ? "/" : `${path}/`))
			throw invalid("args", `jaula: ${path} holds the whole home folder. Open the folder that is needed`, {
				message: messages.message("tooWide", path),
			});
		if (`${path}/`.startsWith(`${machine.home}/.local/share/pi/jaula/`))
			throw invalid("args", "jaula: that is the cages' own");
		return path;
	}

	takeBack = (id: string, who: string): Promise<void> => {
		const grant = this.#grants.get(id);
		if (grant === undefined) return Promise.resolve();
		return this.#for(grant.session, (ctx) => this.#takeBack(grant, who, ctx));
	};

	async #takeBack(grant: Grant, who: string, ctx: Root): Promise<void> {
		if (!this.#grants.has(grant.id)) return;
		const note = {
			...{ act: who === "" ? ("ended" as const) : ("takenBack" as const), who },
			...(grant.session === ""
				? { name: this.#machines.get(grant.machine)?.name ?? "", what: `${grant.mode} ${grant.what} (machine)` }
				: { name: grant.name, what: `${grant.mode} ${grant.what}` }),
		};
		await this.#write({ ungranted: [grant.id], notes: [note] }, ctx);
		for (const row of this.#cages.values())
			if (
				row.cage !== "" &&
				row.machine === grant.machine &&
				(grant.session === "" || grant.session === row.session)
			)
				await this.#renew(row, ctx);
	}

	/** Its cage is made anew at the next use, as it is to be now; whoever is in the one before is let go at once. */
	async #renew(row: CageRow, ctx: Root): Promise<void> {
		await reconnectMachine(row.cage as string as MachineId, ctx);
		this.#later("a cage is as it was", () => this.#end(row, "unless", nameOf(this.#planOf(row))));
	}

	async #anew(row: CageRow, ctx: Root): Promise<void> {
		const next = { ...row, round: row.round + 1 };
		await this.#write({ cages: [next] }, ctx);
		await this.#renew(next, ctx);
	}

	free = (session: string, who: string): Promise<void> =>
		this.#for(session, async (ctx) => {
			const row = this.cageOf(session);
			if (row === undefined) return;
			await this.#release(row, ctx, { who });
			await this.#write({ notes: [{ act: "free", who, name: row.name, what: "" }] }, ctx);
		});

	async shut(session: SessionId, who: string): Promise<void> {
		await this.#for(session, async (ctx) => {
			const row = this.#cages.get(session);
			if (row === undefined || row.cage !== "") return;
			await this.#write({ uncaged: [session], notes: [{ act: "shut", who, name: row.name, what: "" }] }, ctx);
		});
		await this.settle(session);
	}

	again = (session: string): Promise<void> =>
		this.#for(session, async (ctx) => {
			const row = this.cageOf(session);
			if (row !== undefined) await this.#anew(row, ctx);
		});

	// --- What agents ask for

	/** An agent of `session` raised `request`: its answer is done once a person gives it. */
	asked = (session: string, request: RequestId): Promise<void> =>
		this.#for(session, async (ctx) => {
			if (!this.#asks.has(request)) await this.#write({ asks: [{ request, session }] }, ctx);
			this.#follow(request);
		});

	/** Follows the answers still missing, also those given while Pi was down. */
	followAll(): void {
		for (const request of this.#asks.keys()) this.#follow(request as RequestId);
	}

	#follow(request: RequestId): void {
		if (this.#following.has(request) || this.#root === undefined) return;
		this.#following.add(request);
		const root = this.#root;
		void (async () => {
			try {
				await this.#runtime().host.root(async (ctx) => {
					const { outcome } = await ctx.get(RequestOutcomeOf, { request });
					await until(outcome, (now) => now.kind !== "open", ctx);
				}, root);
				const session = this.#asks.get(request);
				if (session !== undefined) await this.#for(session, (ctx) => this.#answer(request, session, ctx));
			} catch (error) {
				if (root.abortSignal?.aborted !== true) reportError("jaula: an answer isn't done", error, root);
			} finally {
				this.#following.delete(request);
			}
		})();
	}

	/** Does what a person answered. The input is the one the person read, which Pi keeps, never the agent's word. */
	async #answer(request: RequestId, session: string, ctx: Root): Promise<void> {
		if (!this.#asks.has(request)) return;
		const { outcome } = await ctx.get(RequestOutcomeOf, { request });
		const now = outcome.value;
		if (now.kind === "open") return;
		if (now.kind === "resolved") {
			const asked = await this.#roles.request(request, ctx);
			const first = now.answers[0];
			if (asked !== undefined && asked.type === Opening.name && asked.workspace === session) {
				const { what, mode } = Opening.inputAt(asked.input) as { what: string; mode: Mode };
				const { lasts } = Opening.answerAt(first?.answer) as { lasts: Lasts };
				await this.#allow(
					session,
					{ what, mode, lasts },
					first?.name ?? "",
					asked.why,
					`ask-${request}`,
					ctx,
				).catch(async (error) => {
					reportError("jaula: what a person opened can't be opened", error, ctx);
					const name = this.#cages.get(session)?.name ?? "";
					await this.#write({ notes: [{ act: "failed", who: "", name, what: `${mode} ${what}` }] }, ctx);
				});
			}
		}
		await this.#write({ answered: [request] }, ctx);
	}

	// --- The machines

	async #reach(machine: MachineId, workspace: WorkspaceId, ctx: Root): Promise<MachineHost> {
		let host: MachineHost | undefined;
		try {
			const things = await ctx.get(Things, {});
			host = await reachMachine(things, this.#keep(), workspace, machine as string as ThingId, ctx);
		} catch (error) {
			throw new NoCage("offline", error instanceof Error ? error.message : String(error));
		}
		if (host === undefined) throw new NoCage("offline", "it isn't in this Pi any more");
		return host;
	}

	#hostOf = async (row: CageRow, ctx: Root): Promise<MachineHost> =>
		this.#reach(row.machine, await (await ctx.get(Things, {})).pi({}, ctx), ctx);

	kindOf = (machine: MachineId): Promise<string | undefined> =>
		this.#runtime().host.root(async (ctx) => {
			const things = await ctx.get(Things, {});
			const pi = await things.pi({}, ctx);
			return (await things.answerOf(server(pi, machine as string as ThingId), ctx))?.kind as string | undefined;
		}, this.live) as Promise<string | undefined>;

	isShut = (session: string, port: number): boolean => {
		const row = this.cageOf(session);
		const open =
			row !== undefined && this.grantsOf(row).some(({ mode, what }) => mode === "port" && Number(what) === port);
		return !open && this.#closed.get(session)?.ports.includes(port) === true;
	};

	/** A new way into the cage of `session`, which is made if it isn't up. */
	enter(session: string, token: string, events: TransportEvents, tries = 10): Promise<Transport> {
		return this.#runtime().host.root(async (ctx) => {
			await this.open(ctx as Root);
			const row = this.cageOf(session);
			if (row === undefined) throw new NoCage("offline", "the session has no cage now");
			try {
				const host = await this.#hostOf(row, ctx as Root);
				const transport = await enter(host, this.#planOf(row), token, events, ({ inode, how, shut, emptied }) => {
					if (how === "empty") this.#empty.set(session, inode);
					else this.#empty.delete(session);
					if (emptied !== undefined)
						this.#later("a repository was emptied", () =>
							this.#for(session, (own) => this.#emptied(row, emptied, own)),
						);
					this.#closed.set(session, { ports: [...(shut ?? [])], can: shut !== null });
					this.#changed();
				});
				await this.#trouble(session, FINE, ctx as Root);
				return transport;
			} catch (error) {
				// Made anew while somebody was on their way in: in the next one, then.
				if (error instanceof NoCage && error.trouble.why === "cut" && tries > 1) {
					await soon(100, ctx as Root);
					return this.enter(session, token, events, tries - 1);
				}
				if (error instanceof NoCage) await this.#trouble(session, error.trouble, ctx as Root);
				throw error;
			}
		}, this.live) as Promise<Transport>;
	}

	async #trouble(session: string, { why, detail }: { why: string; detail: string }, ctx: Root): Promise<void> {
		const row = this.cageOf(session);
		if (row === undefined || (row.why === why && row.detail === detail) || (why === "" && row.why === "admin"))
			return;
		await this.#write({ cages: [{ ...row, why, detail }] }, ctx);
	}

	/**
	 * Called at each use of a cage, before it. What a person just answered counts from now on, though Pi may tell the
	 * agent first; and whoever put a worktree in its empty folder made another folder of it.
	 */
	async fresh(session: string): Promise<void> {
		for (const [request, whose] of [...this.#asks])
			if (whose === session) await this.#for(session, (ctx) => this.#answer(request as RequestId, session, ctx));
		const inode = this.#empty.get(session);
		if (inode === undefined) return;
		await this.#for(session, async (ctx) => {
			const row = this.cageOf(session);
			if (row === undefined || this.#empty.get(session) !== inode) return;
			let said = "";
			const look = ["/bin/sh", "-c", 'stat -c %i -- "$1"; ls -A -- "$1" | head -n 1', "jaula", row.folder];
			const onOutput = (text: string) => {
				said += text;
			};
			const ran = await (await this.#hostOf(row, ctx)).env.exec(look, { timeout: 20, onOutput }, ctx);
			if (!ran.ok) return;
			const [now = "", first = ""] = said.split("\n");
			if (now !== "" && now !== inode) {
				this.#empty.delete(session);
				await this.#anew(row, ctx);
			} else if (first !== "") this.#empty.delete(session);
		});
	}

	/** Called at each use of a cage: a machine that came since is closed too. */
	look(session: string): void {
		const now = Date.now();
		this.#used.set(session, { at: now, kept: this.#used.get(session)?.kept ?? now });
		if (now - (this.#looked.get(session) ?? 0) < LOOK_MS) return;
		this.#looked.set(session, now);
		this.#sure(session);
	}

	/**
	 * Keeps a copy of what the sessions at work could harm outside their cages: every so often, and once more when one
	 * stops working, as nobody else may come after it.
	 */
	async #keepAll(): Promise<void> {
		const now = Date.now();
		for (const [session, { at, kept }] of [...this.#used]) {
			const quiet = now - at >= QUIET_MS;
			if (!quiet && now - kept < LOOK_MS) continue;
			const row = this.cageOf(session);
			if (quiet || row === undefined) this.#used.delete(session);
			else this.#used.set(session, { at, kept: now });
			if (row !== undefined)
				await this.#act(row, ["save", session]).catch((error) =>
					reportError("jaula: a repository isn't kept", error, this.live),
				);
		}
	}

	/** Until `root` ends: takes back what was opened for a while, once it is over, and goes on with what was left. */
	async run(root: Root, running: () => readonly SessionId[]): Promise<void> {
		await this.open(root);
		this.followAll();
		this.#changed();
		// Those at work while this plugin was off.
		if ([...this.#machines.values()].some(({ on }) => on)) for (const session of running()) this.#sure(session);
		const left = () =>
			[...this.#cages.values()]
				.filter(({ cage, machine }) => cage !== "" && this.#machines.get(machine)?.on !== true)
				.map(({ session }) => session);
		for (const session of left()) this.#sure(session);
		for (let turn = 1; root.abortSignal?.aborted !== true; turn++) {
			for (const grant of [...this.#grants.values()])
				if (grant.until !== 0 && grant.until <= Date.now())
					await this.#for(grant.session, (ctx) => this.#takeBack(grant, "", ctx)).catch((error) =>
						reportError("jaula: what was opened isn't closed", error, root),
					);
			await this.#keepAll();
			for (const session of new Set([...this.#owed.keys(), ...left()]))
				if (turn % 4 === 0 && (this.#owed.get(session)?.at ?? 0) <= Date.now()) this.#sure(session);
			await soon(5_000, root);
		}
	}

	/**
	 * This plugin was turned off, or removed: its cages go with it, so every session goes back to its machine as if no person had shut
	 * any in. What was decided stays kept, for when it is turned on again.
	 */
	async leave(context: Context): Promise<void> {
		this.live = context;
		this.#store = { write: async () => this.#log } as never;
		await Promise.all(
			[...this.#cages.values()]
				.filter(({ cage }) => cage !== "")
				.map((row) =>
					this.#for(row.session, (ctx) => this.#release(row, ctx)).catch((error) =>
						reportError("jaula: a session is left in its cage", error, context),
					),
				),
		);
		for (const session of new Set([...this.#seals.values()].map((seal) => seal.session)))
			await this.#for(session, (ctx) => this.#unseal(session, ctx)).catch((error) =>
				reportError("jaula: a machine isn't given back", error, context),
			);
	}
}

const server = (workspace: WorkspaceId, thing: ThingId | WorkspaceId) => ({
	workspace,
	thing,
	callerKey: callerKeyOf({ kind: "server" }),
});

async function agentOf(workspace: WorkspaceId, ctx: Root) {
	const { list } = await ctx.get(ThingsList, { workspace, kind: AgentKind.name, from: "" });
	const [row] = (await until(list, () => true, ctx)).rows;
	const thing = row === undefined ? undefined : idOf(AgentKind, row);
	return thing === undefined ? undefined : ctx.get(AgentKind.contract, { workspace, thing });
}
