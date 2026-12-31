import {
	type Admission,
	type AdmitSelf,
	allow,
	BACKGROUND_CONTEXT,
	constant,
	contribute,
	defineFacet,
	deny,
	type FolderPath,
	forbidden,
	invalid,
	type PiRoamPrincipal,
	plugin,
	reportError,
	type SessionId,
	sessionOf,
	type Watchable,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import {
	Connection,
	callerOfPrincipal,
	connectionFetch,
	givesTo,
	People,
	RemoteExecutionEnv,
	ServerRuntime,
	serveRequestTypes,
	serveSelections,
	thingServer,
	type WorkerRunner,
	WorkerRunnerWraps,
} from "@earendil-works/pi-roam/v1/server";
import {
	keptTerminals,
	MachineConnections,
	MachineHosts,
	machineGone,
	machineStatus,
} from "@earendil-works/pi-roam/v1/server/environments";
import { type ForwardCarrier, ForwardCarriers } from "@earendil-works/pi-roam/v1/server/ports";
import { SessionRemoved } from "@earendil-works/pi-roam/v1/server/sessions";
import { Cage, type CageId, EMPTY, Jaula, Opening, Out, type View } from "./contract.ts";
import { Keeper } from "./keeper.ts";
import { LiveSessions } from "./live.ts";
import { jaulaPlugin } from "./plugin.ts";
import { Relay } from "./relay.ts";
import type { Root } from "./roles.ts";
import { serveStore } from "./store.ts";

/** What the plugins that count the sessions of each machine read (`Cages`, in their `contract.server.ts`): copied. */
type Counted = { on(session: SessionId, machine: MachineId): MachineId | undefined };

/** The files of a cage as one place, whoever reads them: the server or a worker. */
export const filesOf = (cage: string) => `ram4.jaula:${cage}`;

export default defineFacet((host, self) => {
	serveStore(host);
	serveRequestTypes(self, [Opening]);
	serveSelections(host, [LiveSessions]);
	let keeper: Keeper | undefined;
	let relay: Relay | undefined;
	let runner: WorkerRunner | undefined;
	const ours = (): Keeper => {
		if (keeper === undefined) throw invalid("args", "jaula: still starting");
		return keeper;
	};
	const running = (): SessionId[] => Object.keys(runner?.state() ?? {}) as SessionId[];

	contribute(host, jaulaPlugin.id("keeper"), (part) => {
		const runtime = part.registry(ServerRuntime);
		const keep = part.registry(MachineConnections);
		const mine = new Keeper(
			() => runtime.value,
			() => keep.value,
		);
		keeper = mine;
		part.contribute(SessionRemoved, (session) => mine.removed(session));
		part.contribute(WorkerRunnerWraps, (inner) => {
			runner = inner;
			return {
				start: async (address, context) => {
					// It fails closed: a session that should be shut in and can't doesn't start.
					await mine.settle(address.params.session);
					return inner.start(address, context);
				},
				stop: (session) => inner.stop(session),
				retry: (session) => inner.retry(session),
				remove: (session, context) => inner.remove(session, context),
				stored: (context) => inner.stored(context),
				state: () => inner.state(),
				pids: () => inner.pids(),
				reload: (context) => inner.reload(context),
			};
		});
		part.contribute(MachineHosts, {
			kind: Cage.name,
			connect: async (machine) => {
				const session = mine.sessionOf(machine);
				const row = session === undefined ? undefined : mine.cageOf(session);
				const base = row === undefined ? undefined : mine.machineOf(row);
				if (session === undefined || row === undefined || base === undefined)
					throw new Error("jaula: this cage is gone");
				// It is made at its first use: a machine that is away keeps nobody from reading the session.
				const connection = new Connection({ transport: (token, events) => mine.enter(session, token, events) });
				const http = connectionFetch(connection);
				return {
					host: {
						env: new CageEnv(connection, machine, row.folder, () => mine.placing.has(session)),
						hidden: [],
						platform: "posix",
						home: base.home as FolderPath,
						uploads: base.uploads,
						terminals: keptTerminals(connection),
						fetch: http.fetch,
					},
					close: () => {
						http.close();
						void connection.close();
					},
				};
			},
		});
		// A session that is shut in counts on its machine. Without them, or with one from before this, nobody reads it.
		for (const name of ["ram4.balancer", "ram4.machine-usage"])
			part.contribute(plugin(name).registry<Counted, readonly Counted[]>("cages", { version: 1 }), {
				on: (session, machine) => {
					const row = mine.cageOf(session);
					return (row?.cage as string | undefined) === machine ? row?.machine : undefined;
				},
			});
		const carriers = part.registry(ForwardCarriers);
		/** The forwards of a cage are its machine's: the net is the same. */
		const under = async (
			cage: MachineId,
		): Promise<{ carrier: ForwardCarrier; machine: MachineId; session: string }> => {
			const session = mine.sessionOf(cage);
			const row = session === undefined ? undefined : mine.cageOf(session);
			const kind = row === undefined ? undefined : await mine.kindOf(row.machine);
			const carrier = kind === undefined ? undefined : carriers.value.get(kind)?.value;
			if (session === undefined || row === undefined || carrier === undefined)
				throw invalid("args", "jaula: that machine can't forward ports");
			return { carrier, machine: row.machine, session };
		};
		part.contribute(ForwardCarriers, [
			{
				kind: Cage.name,
				follow: async (cage, observer, context) => {
					const { carrier, machine } = await under(cage);
					return carrier.follow(machine, observer, context);
				},
				read: async (cage, context) => {
					const { carrier, machine } = await under(cage);
					return carrier.read(machine, context);
				},
				open: async (cage, request, context) => {
					const { carrier, machine, session } = await under(cage);
					// Forwarded, a service that was closed to the session could be reached from anywhere.
					if (mine.isShut(session, request.port))
						throw forbidden(`jaula: port ${request.port} is a program's outside the session's cage`);
					return carrier.open(machine, request, context);
				},
				setPublic: async (cage, request, context) => {
					const { carrier, machine } = await under(cage);
					return carrier.setPublic(machine, request, context);
				},
				close: async (cage, forward, context) => {
					const { carrier, machine } = await under(cage);
					return carrier.close(machine, forward, context);
				},
			},
		]);
		part.onLive(async (ctx) => {
			mine.live = ctx;
			const ways = new Relay((session, token, events) => mine.enter(session, token, events));
			await ways.start();
			relay = ways;
			ctx.abortSignal?.addEventListener("abort", () => void ways.end(), { once: true });
			const { value } = runtime;
			ctx.abortSignal?.addEventListener(
				"abort",
				() => {
					// Turned off or removed, and not just made anew or stopped with Pi.
					const here = value.plugins.rows().all.some(({ manifest }) => manifest?.name === jaulaPlugin.name);
					if (!here || value.excluded().includes(jaulaPlugin.name as never))
						void mine
							.leave(BACKGROUND_CONTEXT)
							.catch((error) =>
								reportError("jaula: sessions are left in their cages", error, BACKGROUND_CONTEXT),
							);
				},
				{ once: true },
			);
			void runtime.value.host
				.root((root) => mine.run(root as Root, running), ctx)
				.catch((error) => {
					if (ctx.abortSignal?.aborted !== true) reportError("jaula: nobody looks after the cages", error, ctx);
				});
		});
	});

	const done = <T>(work: Promise<T>): Promise<null> => work.then(() => null);
	/** The person who acts, by name. */
	const nameOf = async (caller: { kind: string; person?: unknown }, ctx: Root): Promise<string> => {
		if (caller.kind !== "person") throw forbidden("jaula: only a person opens or closes a cage");
		return (await (await ctx.get(People, {})).named({ person: caller.person as never }, ctx))?.name || "?";
	};

	host.serve(
		Out,
		({ session }, _principal, _admitted, self) => {
			const out = self.writable(false);
			self.onLive(async (ctx) => {
				const now = () => out.set(ours().isOut(session));
				const stop = ours().listen(now);
				ctx.abortSignal?.addEventListener("abort", stop, { once: true });
				now();
			});
			return { out: self.derive([out], ([value]) => value) };
		},
		{ admit: admitReader },
	);

	thingServer(host, Jaula, {
		implement: ({ caller, self }) => {
			const view = self.writable<View>(EMPTY);
			const runtime = self.registry(ServerRuntime);
			let over = false;
			const refresh = () =>
				runtime.value.host
					.root(async (ctx) => {
						const now = await ours().view(ctx as Root);
						if (!over) view.set(now);
					}, BACKGROUND_CONTEXT)
					.catch((error) => over || reportError("jaula: the page is behind", error, BACKGROUND_CONTEXT));
			self.onLive(async (ctx) => {
				ctx.abortSignal?.addEventListener(
					"abort",
					() => {
						over = true;
					},
					{ once: true },
				);
				const stop = ours().listen(() => void refresh());
				ctx.abortSignal?.addEventListener("abort", stop, { once: true });
				void refresh();
			});
			return {
				view: () => self.derive([view], ([now]) => now),
				turn: async ({ machine, on }, ctx) => {
					await ours().turn(machine, on, await nameOf(caller, ctx), running());
					await refresh();
					return null;
				},
				outside: async ({ machine }) => ours().outside(machine),
				setAccounts: async ({ machine, accounts }, ctx) =>
					done(ours().setAccounts(machine, accounts, await nameOf(caller, ctx))),
				takeBack: async ({ grant }, ctx) => done(ours().takeBack(grant, await nameOf(caller, ctx))),
				shut: async ({ session }, ctx) => done(ours().shut(session, await nameOf(caller, ctx))),
			};
		},
	});

	thingServer(host, Cage, {
		implement: ({ thing, workspace, caller, self }) => {
			const session = sessionOf(workspace);
			const now = self.writable(ours().now(thing as CageId));
			self.onLive(async (ctx) => {
				const stop = ours().listen(() => now.set(ours().now(thing as CageId)));
				ctx.abortSignal?.addEventListener("abort", stop, { once: true });
				now.set(ours().now(thing as CageId));
			});
			const own = () => {
				if (caller.kind !== "agent" || caller.session !== session)
					throw forbidden("jaula: only the session's own agents go into its cage");
				if (ours().cageOf(session)?.cage !== thing) throw forbidden("jaula: this cage is gone");
			};
			return {
				status: machineStatus(self, thing),
				now: () => self.derive([now], ([value]) => value),
				allow: async (asked, ctx) => done(ours().allow(session, asked, await nameOf(caller, ctx))),
				takeBack: async ({ grant }, ctx) => done(ours().takeBack(grant, await nameOf(caller, ctx))),
				free: async (_args, ctx) => done(ours().free(session, await nameOf(caller, ctx))),
				again: async (_args, ctx) => {
					await nameOf(caller, ctx);
					return done(ours().again(session));
				},
				ready: async () => {
					own();
					ours().look(session);
					await ours().fresh(session);
					if (relay === undefined) throw invalid("args", "jaula: still starting");
					return { ...relay.ticketOf(session), name: ours().nameOf(session) };
				},
				check: async (asked) => {
					own();
					return done(ours().check(session, asked));
				},
				asked: async ({ request }) => {
					own();
					return done(ours().asked(session, request));
				},
			};
		},
		deleted: async (cage, ctx) => {
			await machineGone(cage as string as MachineId, ctx);
			keeper?.lost(cage);
		},
	});
});

/** The machine as seen from inside the cage. While Pi moves a session into it, its folder is taken as known. */
class CageEnv extends RemoteExecutionEnv {
	readonly #folder: string;
	readonly #placing: () => boolean;

	constructor(connection: Connection, cage: string, folder: string, placing: () => boolean) {
		super({ connection, id: filesOf(cage), cwd: "/" });
		this.#folder = folder;
		this.#placing = placing;
	}

	override canonicalPath: RemoteExecutionEnv["canonicalPath"] = async (path, context) =>
		this.#placing() && path === this.#folder ? { ok: true, value: path } : super.canonicalPath(path, context);

	override fileInfo: RemoteExecutionEnv["fileInfo"] = async (path, context) =>
		this.#placing() && path === this.#folder
			? { ok: true, value: { name: path.split("/").at(-1)!, path, kind: "directory", size: 0, mtimeMs: 0 } }
			: super.fileInfo(path, context);
}

/** People let in at the session, as who reads its chat is. */
function admitReader(
	{ session }: { readonly session: SessionId },
	principal: PiRoamPrincipal,
	self: AdmitSelf,
): Watchable<Admission<Record<string, never>>> {
	const workspace = session as string as WorkspaceId;
	const refused = deny("jaula: people of this session only");
	if (principal.kind !== "person") return constant(refused);
	return self.derive([givesTo(self, workspace, callerOfPrincipal(principal))], ([gives]) =>
		Object.hasOwn(gives, workspace) ? allow({}) : refused,
	);
}
