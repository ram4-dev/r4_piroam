// Whose limits a person sees, how each is asked, and what the sessions they may read consumed.
import { createHash } from "node:crypto";
import {
	type Admission,
	type AdmitSelf,
	allow,
	BACKGROUND_CONTEXT,
	type Context,
	type Ctx,
	callerKeyOf,
	constant,
	contribute,
	defineFacet,
	deny,
	type Host,
	invalid,
	type PiRoamPrincipal,
	reportError,
	type SessionId,
	type Static,
	ThingsList,
	type Watchable,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { Machines } from "@earendil-works/pi-roam/v1/environments";
import { MyPreferences, type PreferenceKey, readPreferenceValue } from "@earendil-works/pi-roam/v1/preferences";
import { ModelProvider, type ProviderId } from "@earendil-works/pi-roam/v1/providers";
import {
	callerOfPrincipal,
	givesTo,
	ServerRuntime,
	SessionAccess,
	Things,
	thingAs,
} from "@earendil-works/pi-roam/v1/server";
import { MachineConnections, type MachineKeep, reachMachine } from "@earendil-works/pi-roam/v1/server/environments";
import { Preferences } from "@earendil-works/pi-roam/v1/server/preferences";
import { RadiusAccess, type RadiusAccessValue } from "@earendil-works/pi-roam/v1/server/radius";
import { SessionRemoved } from "@earendil-works/pi-roam/v1/server/sessions";
import { type Account, accountOf, formerKey, type Person } from "./account.ts";
import { askMachine, type Runs, whoOnMachine } from "./ask-machine.ts";
import { askChatgpt, askClaude, askRadius, tokenOf, whoOnChatgpt, whoOnClaude, whoOnRadius } from "./ask-provider.ts";
import { type Answer, Asker } from "./asker.ts";
import { KINDS, Limits, Shown, typeOf } from "./contract.ts";
import { entriesOf, type Source, sourcesOf } from "./entries.ts";
import { Ledger } from "./own.ts";
import { limitsPlugin } from "./plugin.ts";
import { NoLimits } from "./read.ts";
import { reportOf } from "./report.ts";
import { Secret, serveSecret } from "./secret.ts";
import { Store, serveStore } from "./store.ts";

type Root = Ctx<PiRoamPrincipal>;
type Server = {
	readonly host: Pick<Host<PiRoamPrincipal>, "root">;
	readonly keep: MachineKeep;
	readonly radius: RadiusAccessValue | undefined;
	readonly provider: ReturnType<typeof thingAs<typeof ModelProvider>>;
};

export default defineFacet((host, facet) => {
	serveStore(host);
	serveSecret(host);
	facet.contribute(Preferences, [Shown]);
	const say = (line: string) => console.info(`${new Date().toISOString()} limits: ${line}`);
	let server: (() => Server) | undefined;
	const now = () => {
		if (server === undefined) throw invalid("args", "limits: still starting");
		return server();
	};
	contribute(host, limitsPlugin.id("server"), (self) => {
		const runtime = self.registry(ServerRuntime);
		const connections = self.registry(MachineConnections);
		const radius = self.registry(RadiusAccess);
		const provider = thingAs(self, ModelProvider);
		server = () => ({ host: runtime.value.host, keep: connections.value, radius: radius.value, provider });
		self.open(
			async () => undefined,
			() => {
				asker.close();
			},
		);
		self.onLive((ctx) =>
			runtime.value.host.root(async (root) => {
				await (await root.get(Store, {})).begin({ now: Date.now() }, root);
			}, ctx),
		);
		self.contribute(SessionRemoved, async (session, ctx) => {
			await (await ctx.get(Store, {})).forget({ session }, ctx);
		});
	});

	let secret: Promise<string> | undefined;
	/** The keys accounts had before this Pi's own secret, and the ones they have. */
	const former = new Map<string, string>();
	const accountFor = async (person: Person | undefined): Promise<Account | undefined> => {
		if (person === undefined) return undefined;
		secret ??= now().host.root(async (root: Root) => (await root.get(Secret, {})).read({}, root), BACKGROUND_CONTEXT);
		const account = accountOf(
			person,
			await secret.catch((error) => {
				secret = undefined;
				throw error;
			}),
		);
		former.set(formerKey(person), account.key);
		return account;
	};
	/** What `principal` hid by an account's former key is hidden by the one it has: the page is told neither. */
	const keepHidden = (principal: PiRoamPrincipal, context: Context) =>
		now().host.root(
			async (ctx: Root) => {
				const mine = await ctx.get(MyPreferences, { key: Shown.name as Static<typeof PreferenceKey> });
				try {
					const shown = readPreferenceValue(Shown, mine.current.value);
					if (!shown.hidden.some((id) => former.has(id))) return;
					const hidden = [...new Set(shown.hidden.map((id) => former.get(id) ?? id))];
					await mine.set({ version: Shown.version, value: { ...shown, hidden } }, ctx);
				} finally {
					mine.release();
				}
			},
			context,
			{ principal },
		);

	/** The token of one of Pi's own providers, as Pi's server, once Pi says how it signed in. */
	const authorized = ({ workspace, provider: { provider: thing, kind } }: Source, context: Context) => {
		const { host, provider } = now();
		return host.root(async (root: Root) => {
			const held = await provider({ workspace, thing }, root).catch(() => {
				throw new NoLimits("network");
			});
			try {
				const { method } = held.info.value;
				if (method !== "oauth") throw new NoLimits("apiKey");
				if (kind === KINDS.openai) throw new NoLimits("chatgpt");
				// Not by its status: one refresh that failed marks it until another goes well, and this may be the one.
				const use = withTicks(held, "use");
				if (use === undefined) throw new NoLimits("signIn");
				return await tokenOf(() => use.authorize({}, root));
			} finally {
				held.release();
			}
		}, context);
	};
	/** Whose the last token of each was: only a new one is asked about. */
	const tokens = new Map<string, { readonly digest: string; readonly account: Account }>();
	const whoseIs = async ({ id, provider: { kind } }: Source, token: string, context: Context) => {
		if (kind !== KINDS.anthropic) return accountFor(whoOnChatgpt(token));
		const digest = createHash("sha256").update(token).digest("hex");
		const before = tokens.get(id);
		if (before?.digest === digest) return before.account;
		const account = await accountFor(await whoOnClaude(token, context));
		if (account !== undefined) tokens.set(id, { digest, account });
		return account;
	};
	const machineOf = async ({ workspace, machine }: Source, context: Context): Promise<Runs> => {
		const { host, keep } = now();
		const there = await host
			.root(
				async (root: Root) => reachMachine(await root.get(Things, {}), keep, workspace, machine!.machine, root),
				context,
			)
			.catch(() => undefined);
		if (there === undefined || there.platform !== "posix") throw new NoLimits("offline");
		return there.env as unknown as Runs;
	};
	const askWho = async (source: Source, context: Context): Promise<Account> => {
		const { kind } = source.provider;
		let account: Account | undefined;
		if (source.machine !== null)
			account = await accountFor(await whoOnMachine(kind, await machineOf(source, context), context));
		else if (kind === KINDS.radius) account = await accountFor(whoOnRadius(now().radius));
		else account = await whoseIs(source, await authorized(source, context), context);
		if (account === undefined) throw new NoLimits("noAccount");
		return account;
	};
	const askLimits = async (source: Source, context: Context): Promise<Answer> => {
		const { kind } = source.provider;
		const documented = DOCUMENTED.has(kind);
		if (source.machine !== null) {
			const { person, windows } = await askMachine(kind, await machineOf(source, context), context);
			return { account: await accountFor(person), windows, documented };
		}
		if (kind === KINDS.radius) {
			const { radius } = now();
			return {
				account: await accountFor(whoOnRadius(radius)),
				windows: await askRadius(radius, context),
				documented,
			};
		}
		const token = await authorized(source, context);
		// Whose it is can fail to be told where its limits are.
		const account = await whoseIs(source, token, context).catch(() => undefined);
		const windows = await (kind === KINDS.anthropic ? askClaude(token, context) : askChatgpt(token, context));
		return { account, windows, documented };
	};

	const asker = new Asker({ who: askWho, limits: askLimits }, say);

	host.serve(
		Limits,
		({ workspace }, principal, _admitted, self) => {
			const list = self.get(ThingsList, { workspace, kind: ModelProvider.name, from: "" });
			const machines = self.get(Machines, { workspace });
			const changed = self.writable(0);
			const providers = self.derive([list.list], ([things]) =>
				things.rows.flatMap(({ thing, kind, name, hidden }) =>
					hidden ? [] : [{ provider: thing as ProviderId, kind, type: typeOf(kind), name }],
				),
			);
			const sources = self.derive([providers, machines.machines], ([all, there]) =>
				sourcesOf(
					workspace,
					all,
					there.rows.flatMap(({ machine, name, access, status }) =>
						access === "use" ? [{ machine, name, ready: status === "ready" }] : [],
					),
				),
			);
			const entries = self.derive([sources, changed], ([all]) => entriesOf(all, asker.knows));
			// Followed only while a page shows the bar: that is when limits are asked for.
			self.onLive(async (ctx) => {
				const holder = {};
				let kept = 0;
				const keep = () => {
					if (former.size === kept) return;
					kept = former.size;
					keepHidden(principal, ctx).catch((error) => {
						if (ctx.abortSignal?.aborted !== true) reportError("limits: what was hidden before", error, ctx);
					});
				};
				const stop = asker.listen(() => {
					changed.set(changed.value + 1);
					keep();
				});
				keep();
				ctx.abortSignal?.addEventListener(
					"abort",
					() => {
						stop();
						asker.leave(holder);
					},
					{ once: true },
				);
				const watch = await sources.watch(ctx);
				if (ctx.abortSignal?.aborted) return;
				asker.look(holder, watch.value);
				watch.start(async (call) => {
					if (call.kind === "value") asker.look(holder, call.value);
				});
			});
			return {
				providers,
				accounts: self.derive([entries], ([{ accounts }]) => accounts),
				apart: self.derive([entries], ([{ apart }]) => apart),
				refresh: async () => {
					asker.refresh(
						sources.value,
						entries.value.accounts.map(({ id }) => id),
					);
					return null;
				},
				report: async ({ starts }, ctx) => {
					const { host } = now();
					const { hours, since } = await host.root(async (root: Root) => {
						const store = await root.get(Store, {});
						return {
							hours: await store.hours({ from: starts[0]! }, root),
							since: await store.begin({ now: Date.now() }, root),
						};
					}, ctx);
					const sessions = [...new Set(hours.map(({ session }) => session))];
					const readable = await host.root((root: Root) => readableBy(principal, sessions, root), ctx);
					return reportOf(
						hours.filter(({ session }) => readable.has(session)),
						starts,
						since,
					);
				},
			};
		},
		{ admit: admitPerson },
	);
	host.serve(
		Ledger,
		(_params, _principal, { session }, self) => {
			const store = self.get(Store, {});
			return {
				tell: ({ spent }, ctx) => store.tell({ session, madeAt: madeAt(session), now: Date.now(), spent }, ctx),
			};
		},
		{
			admit: (_params, principal) =>
				constant(
					principal.kind === "worker" ? allow({ session: principal.session }) : deny("limits: sessions only"),
				),
		},
	);
});

/** What their providers document for this use. */
const DOCUMENTED: ReadonlySet<string> = new Set([KINDS.radius, KINDS.codex, KINDS.claudeCode]);

/** How many sessions are checked at once. */
const BATCH = 16;

/** Those of `sessions` whose conversations `principal` may read now, as Pi's own search asks it. */
async function readableBy(
	principal: PiRoamPrincipal,
	sessions: readonly SessionId[],
	root: Root,
): Promise<Set<SessionId>> {
	const callerKey = callerKeyOf(callerOfPrincipal(principal));
	const readable = new Set<SessionId>();
	for (let at = 0; at < sessions.length; at += BATCH)
		await Promise.all(
			sessions.slice(at, at + BATCH).map(async (session) => {
				const access = await root.get(SessionAccess, { session, callerKey });
				if (access.answer.value?.ticks.includes("read") === true) readable.add(session);
				access.release();
			}),
		);
	return readable;
}

/** When a session was made: its id is a UUIDv7, which begins with it. */
export function madeAt(session: SessionId): number {
	const ms = Number.parseInt(session.replaceAll("-", "").slice(0, 12), 16);
	return Number.isFinite(ms) ? ms : 0;
}

const HERE: Admission<Record<string, never>> = allow({});
const NOT_HERE: Admission<never> = deny("limits: people present here only");

function admitPerson(
	{ workspace }: { readonly workspace: WorkspaceId },
	principal: PiRoamPrincipal,
	self: AdmitSelf,
): Watchable<Admission<Record<string, never>>> {
	if (principal.kind !== "person") return constant(NOT_HERE);
	const answers = givesTo(self, workspace, callerOfPrincipal(principal));
	return self.derive([answers], ([answers]) => (Object.hasOwn(answers, workspace) ? HERE : NOT_HERE));
}
