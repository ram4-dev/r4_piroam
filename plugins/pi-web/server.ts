import { gunzipSync } from "node:zlib";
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
	forbidden,
	invalid,
	type PersonId,
	type PiRoamPrincipal,
	type Presence,
	type Reference,
	reportError,
	type Watchable,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { type MachineId, ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import type { ForwardId } from "@earendil-works/pi-roam/v1/ports";
import {
	callerOfPrincipal,
	givesTo,
	Http,
	OneThing,
	OwnerAccess,
	PersonsRemoved,
	ServerRuntime,
	Things,
	thingServer,
} from "@earendil-works/pi-roam/v1/server";
import { type ForwardCarrier, ForwardCarriers } from "@earendil-works/pi-roam/v1/server/ports";
import { COPY_MAX, Pins, Site, type SiteId, SiteKind, START_MAX, Visit } from "./contract.ts";
import { iconOf } from "./icon.ts";
import { messages } from "./messages.ts";
import { siblingsOf, siteUrl } from "./network.ts";
import { webPlugin } from "./plugin.ts";
import { probe } from "./probe.ts";
import { BRIDGE, Store, serveStore } from "./store.ts";
import { copyOf, type Forwarding, NOTHING_OPEN, Visits } from "./visits.ts";
import { AWAY, world } from "./world.ts";

const DAY_MS = 24 * 60 * 60_000;

/** The bridge, for a browser on Pi's own machine. */
const LOCAL = "http://*.localhost:*";
/** More sites than anybody adds: the header of every page carries them. */
const SOURCES = 200;

const SiteValue = webPlugin.thingValue(SiteKind, "about", {
	version: 1,
	schema: Site,
	empty: { address: "", icon: "", way: "outside", checkedAt: 0 } as Site,
});

type Host = ServerRuntime["host"];
type Reads = Reference<typeof Store>;
type Running = { readonly visits: Visits };
type Whose = {
	readonly visit: string;
	readonly workspace: WorkspaceId;
	readonly site: SiteId;
	readonly by: PiRoamPrincipal;
};

export default defineFacet((host) => {
	serveStore(host);
	let running: Running | undefined;
	const now = (): Running => {
		if (running === undefined) throw invalid("args", "web: still starting");
		return running;
	};
	/** The panels that are told. They are there from before this starts: one open as Pi, or the plugin, starts again. */
	const listeners = new Set<() => void>();
	const tell = () => {
		for (const listener of listeners) listener();
	};
	/** What waits for this to start. */
	const starting = Promise.withResolvers<void>();

	contribute(host, webPlugin.id("server"), (self) => {
		const runtime = self.registry(ServerRuntime);
		const carriers = self.registry(ForwardCarriers);
		const references = host.references(Visit);
		self.open(
			async (context) => {
				const pi = runtime.value.host;
				const forwards = forwarding(pi, () => carriers.value.get(ThisDevice.name)?.value);
				const store = <T>(fn: (kept: Reads, ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
					pi.root(async (ctx) => fn(await ctx.get(Store, {}), ctx), BACKGROUND_CONTEXT);
				const visits = new Visits({
					...forwards,
					copy: (site, person) => store((kept, ctx) => kept.copy({ site: site as SiteId, person }, ctx)),
					changed: tell,
					failed: (error) => reportError("web: something went wrong with the bridge", error),
					outside: outside(),
				});
				// What a Pi that stopped at once left open.
				void forwards
					.sweep()
					.catch((error) => reportError("web: an address of the bridge may be open still", error));
				const mine: Running = { visits };
				const stop = await followHolds(pi, visits, references, context);
				running = mine;
				starting.resolve();
				tell();
				return { mine, stop };
			},
			async ({ mine, stop }) => {
				if (running === mine) running = undefined;
				stop();
				await mine.visits.stop();
			},
		);
		self.contribute(PersonsRemoved, async (persons, context) => {
			await runtime.value.host.root(
				async (ctx) => (await ctx.get(Store, {})).removed({ persons: [...persons] }, ctx),
				context,
			);
		});
	});

	// Pi's page frames what was added and nothing else. It reads this as it loads: a page open from before is told to load
	// again (`site.tsx`).
	contribute(host, webPlugin.id("frames"), (self) => {
		const rows = self.liveQuery(self.get(Store, {}).sources.all, {}, { first: SOURCES });
		self.contribute(
			Http,
			self.derive([rows], ([{ rows }]) => ({
				csp: { "frame-src": [LOCAL, ...new Set(rows.map(({ source }) => source))] },
				routes: {},
			})),
		);
	});

	host.serve(
		Visit,
		({ site, visit }, principal, _admitted, self) => {
			const person = principal?.kind === "person" ? principal.person : "";
			const changes = self.writable(0);
			/** What is being handed over, by name: one at a time. */
			let handed = { name: "", packed: "" };
			const textOf = (name: string, most: number): string | undefined => {
				if (name !== handed.name) throw invalid("args", "web: it isn't here");
				const { packed } = handed;
				handed = { name: "", packed: "" };
				return unpacked(packed, most);
			};
			self.onLive((ctx) => {
				const listener = () => changes.set(changes.value + 1);
				listeners.add(listener);
				ctx.abortSignal?.addEventListener("abort", () => listeners.delete(listener), { once: true });
			});
			const value = SiteValue.at(self, site);
			const store = self.get(Store, {});
			const shown = () => running?.visits.shown(visit, person) ?? NOTHING_OPEN;
			return {
				run: self.derive([changes], () => shown().run),
				entered: self.derive([changes], () => shown().entered),
				came: self.derive([changes], () => shown().came),
				failed: self.derive([changes], () => shown().failed),
				asked: self.derive([changes], () => shown().asked),
				person: self.derive([self.writable(person)], ([who]) => who),
				open: async ({ framers, local, start, base }) => {
					const { address, way } = value.value.value;
					if (way !== "bridge") throw invalid("args", "web: this site doesn't go through the bridge");
					if (framers.length === 0 || framers.length > 4 || !framers.every(isOrigin))
						throw invalid("args", "web: not the page's address");
					const text = start === "" ? undefined : textOf(start, START_MAX);
					if (start !== "" && text === undefined) throw invalid("args", "web: too big to open with");
					await starting.promise;
					return now().visits.open({
						...{ visit, site, person, address, framers, local },
						start: text === undefined ? undefined : { text, rev: base },
					});
				},
				hand: async ({ name, at, part }) => {
					if (at === 0) handed = { name, packed: "" };
					if (name !== handed.name || at !== handed.packed.length) throw invalid("args", "web: a part is missing");
					if (at + part.length > START_MAX) throw invalid("args", "web: too big");
					handed = { name, packed: handed.packed + part };
					return null;
				},
				keep: async ({ name, by, seq, base }, ctx) => {
					const text = name === "" ? undefined : textOf(name, COPY_MAX);
					if (text === undefined) return store.place({ site, person, base, by, seq }, ctx);
					copyOf(text);
					return store.keep({ site, person, text, base, by, seq, at: Date.now() }, ctx);
				},
				closed: async () => {
					running?.visits.end(visit, person);
					return null;
				},
			};
		},
		{ admit: reader },
	);

	host.serve(
		Pins,
		(_params, principal, _admitted, self) => {
			const store = self.get(Store, {});
			const person = principal?.kind === "person" ? principal.person : "";
			const rows = self.liveQuery(store.pins.of, { person }, { first: 100 });
			return {
				pins: self.derive([rows], ([{ rows }]) =>
					rows.toSorted((a, b) => a.at - b.at).map(({ workspace, site }) => ({ workspace, site })),
				),
			};
		},
		{ admit: (_params, principal) => constant(principal.kind === "person" ? allow({}) : PEOPLE) },
	);

	thingServer(host, SiteKind, {
		values: [SiteValue],
		implement: ({ thing, workspace, caller, self }) => {
			const store = self.get(Store, {});
			const value = SiteValue.at(self, thing);
			const mine = { site: thing, person: caller.kind === "person" ? caller.person : "" };
			const copies = self.liveQuery(store.copies.of, mine, { first: 1 });
			const pins = self.liveQuery(store.pins.one, mine, { first: 1 });
			return {
				site: () => value.value,
				mine: () =>
					self.derive([copies, pins], ([copy, pin]) => ({
						pinned: pin.rows.length > 0,
						copy: copy.rows.map(({ at, size }) => ({ at, size })).find(({ size }) => size > 0) ?? null,
					})),
				check: async (ctx) => {
					const { address, checkedAt } = value.value.value;
					const at = world().now?.() ?? Date.now();
					if (at - checkedAt < DAY_MS) return null;
					const found = await probe(address, outside());
					if (found.kind === "found")
						await store.allow({ of: thing, source: found.way === "direct" ? new URL(address).origin : "" }, ctx);
					await value.update(
						(site) => ({
							...site,
							checkedAt: at,
							// Out of reach for a while, it stays as it was.
							...(found.kind === "found" ? { way: found.way } : {}),
						}),
						ctx,
					);
					return null;
				},
				pin: async ({ on }, ctx) => {
					if (on) await store.pin({ ...mine, workspace, at: Date.now() }, ctx);
					else await store.unpin(mine, ctx);
					return null;
				},
				forget: (ctx) => store.forget({ ...mine, at: Date.now() }, ctx),
				setIcon: async ({ icon }, ctx) => {
					await value.update((site) => ({ ...site, icon: iconOf(icon) }), ctx);
					return null;
				},
			};
		},
		making: async ({ thing, input, by }, ctx) => {
			if (by.kind !== "person" || !(await ctx.get(OwnerAccess, { callerKey: callerKeyOf(by) })).owner.value)
				throw forbidden("web: only an owner adds a site", { message: messages.message("ownerOnly") });
			const refused = (message: ReturnType<typeof messages.message>) =>
				invalid("args", "web: this address can't be added", { message });
			const url = siteUrl(input.address);
			if (url === undefined) throw refused(messages.message("badAddress"));
			const found = await probe(url.href, outside());
			if (found.kind === "elsewhere") throw refused(messages.message("elsewhere", found.host));
			if (found.kind === "failed") throw refused(messages.message("noAnswer", found.status));
			const { address, way } = found;
			if (way === "direct")
				await (await ctx.get(Store, {})).allow({ of: thing, source: new URL(address).origin }, ctx);
			await SiteValue.start(thing, { address, way, icon: iconOf(input.icon), checkedAt: Date.now() }, ctx);
		},
		deleted: async (thing, ctx) => {
			await (await ctx.get(Store, {})).clear({ site: thing }, ctx);
		},
	});
});

const outside = () => {
	const { away: _away, now: _now, ...rest } = world();
	return rest;
};
const NO_READ: Admission<never> = deny("web: this site isn't yours to open");
const PEOPLE: Admission<never> = deny("web: people only");

/** A person who may open the site where they see it, for as long as they may. */
function reader(
	{ workspace, site }: { readonly workspace: WorkspaceId; readonly site: SiteId },
	principal: PiRoamPrincipal,
	self: AdmitSelf,
): Watchable<Admission<Record<string, never>>> {
	if (principal.kind !== "person") return constant(NO_READ);
	return self.derive([givesTo(self, workspace, callerOfPrincipal(principal))], ([answers]) => {
		const answer = Object.hasOwn(answers, site) ? answers[site] : undefined;
		return answer?.kind === SiteKind.name && answer.ticks.includes("read") ? allow({}) : NO_READ;
	});
}

/** What was packed, as text; `undefined`: more than `most` once out. */
function unpacked(packed: string, most: number): string | undefined {
	try {
		return gunzipSync(Buffer.from(packed, "base64"), { maxOutputLength: most }).toString("utf8");
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ERR_BUFFER_TOO_LARGE") return undefined;
		throw invalid("args", "web: not a copy");
	}
}

/** An origin and nothing else: it goes into a header. */
const isOrigin = (text: string): boolean => {
	const url = URL.parse(text);
	return url !== null && url.origin === text && (url.protocol === "https:" || url.protocol === "http:");
};

/**
 * Ends the visits whose panel is gone: at once when the person may no longer open the site, else after giving a
 * browser that reloads or lost its connection the time to come back.
 */
async function followHolds(
	pi: Host,
	visits: Visits,
	references: Watchable<readonly Presence<typeof Visit, PiRoamPrincipal>[]>,
	context: Context,
): Promise<() => void> {
	const holders = new Map<string, Whose>();
	const grace = world().away ?? AWAY;
	const away = new Map<string, ReturnType<typeof setTimeout>>();
	let stopped = false;
	const mayOpen = ({ workspace, site, by }: Whose) =>
		pi.root(async (ctx) => {
			const things = await ctx.get(Things, {});
			const answer = await things.answerOf(
				{ workspace, thing: site, callerKey: callerKeyOf(callerOfPrincipal(by)) },
				ctx,
			);
			return answer?.ticks.includes("read") === true;
		}, BACKGROUND_CONTEXT);
	const leave = async (whose: Whose, until: number) => {
		const { visit } = whose;
		// Not known now (Pi may be stopping): it is asked again.
		const may = await mayOpen(whose).catch(() => true);
		if (stopped || !away.has(visit)) return;
		if (may && Date.now() < until) {
			away.set(
				visit,
				setTimeout(() => void leave(whose, until), grace.each),
			);
			return;
		}
		away.delete(visit);
		holders.delete(visit);
		visits.end(visit);
	};
	const tell = (held: readonly Presence<typeof Visit, PiRoamPrincipal>[]) => {
		const here = new Set<string>();
		for (const { params, principal } of held) {
			if (principal?.kind !== "person") continue;
			here.add(params.visit);
			holders.set(params.visit, { ...params, by: principal });
			clearTimeout(away.get(params.visit));
			away.delete(params.visit);
		}
		for (const [visit, whose] of holders) {
			if (here.has(visit) || away.has(visit)) continue;
			away.set(
				visit,
				setTimeout(() => undefined, 0),
			);
			void leave(whose, Date.now() + grace.all);
		}
	};
	const watch = await references.watch(context);
	tell(watch.value);
	watch.start(async (call) => {
		if (call.kind === "value") tell(call.value);
	});
	return () => {
		stopped = true;
		for (const timer of away.values()) clearTimeout(timer);
	};
}

/** The bridge's address on the internet, given by what carries this machine's ports (Radius), and written down while open. */
function forwarding(pi: Host, carrier: () => ForwardCarrier | undefined) {
	const asServer = <T>(fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) => pi.root(fn, BACKGROUND_CONTEXT);
	const thisDevice = async (ctx: Ctx<PiRoamPrincipal>) =>
		(await ctx.get(OneThing, { kind: ThisDevice.name })).thing.value as string as MachineId;
	const unforward = (forward: string) =>
		asServer(async (ctx) => {
			await carrier()?.close(await thisDevice(ctx), forward as ForwardId, ctx);
			await (await ctx.get(Store, {})).shut({ forward: forward as ForwardId }, ctx);
		});
	return {
		unforward,
		forward: (port: number, person: string): Promise<Forwarding> =>
			asServer(async (ctx) => {
				const by = carrier();
				const machine = await thisDevice(ctx);
				const noWay = () => invalid("args", "web: no way to the bridge", { message: messages.message("noWay") });
				if (by === undefined || (await by.read(machine, ctx)).status.kind !== "ready") throw noWay();
				const opened = { kind: "person", person: person as PersonId } as const;
				const { forward, publicUrl } = await by.open(machine, { port, name: "Web", public: true, opened }, ctx);
				await (await ctx.get(Store, {})).opened({ forward }, ctx);
				if (publicUrl === null) {
					await unforward(forward);
					throw noWay();
				}
				await (await ctx.get(Store, {})).allow({ of: BRIDGE, source: siblingsOf(publicUrl) }, ctx);
				return { forward, url: publicUrl };
			}),
		sweep: async () => {
			const left = await asServer(async (ctx) => (await ctx.get(Store, {})).forwards({}, ctx));
			for (const forward of left) await unforward(forward);
		},
	};
}
