// The desk on the server: it hears who calls and hands on to `desk.ts`, winds its clock, and serves its pictures.

import {
	BACKGROUND_CONTEXT,
	type Caller,
	type Context,
	type Ctx,
	contribute,
	defineFacet,
	type FacetHost,
	forbidden,
	int,
	invalid,
	method,
	obj,
	type PersonId,
	type PiRoamPrincipal,
	reportError,
	type SessionId,
	ShareList,
	type ShareRow,
	type ThingId,
	ThingsList,
	until,
	Workspace,
	type WorkspaceId,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import { ModelProvider } from "@earendil-works/pi-roam/v1/providers";
import {
	callerKey,
	fileResponse,
	Http,
	type HttpRequest,
	type HttpResponse,
	ServerRuntime,
	Things,
	thingAs,
	thingServer,
	workspaceServer,
} from "@earendil-works/pi-roam/v1/server";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { type FeedCaptain, FeedCaptains } from "./captains.contract.ts";
import { DeskKind } from "./contract.ts";
import { Desk, Refused } from "./desk.ts";
import { endEngine, sweepEngines } from "./engine.server.ts";
import { EnginePlace } from "./engine.ts";
import { EngineStore, serveEngineStore } from "./engine-store.ts";
import { zoneKnown } from "./hours.ts";
import { MIMES, NAME } from "./media.ts";
import { messages } from "./messages.ts";
import { type AsProvider, askInSession, askModel, needsSession, offeredAt } from "./model.ts";
import { feedPlugin } from "./plugin.ts";
import { send } from "./send.ts";
import { HelpersStore, Store, serveStore } from "./store.ts";
import { FeedError } from "./trouble.ts";
import { world } from "./world.ts";

type Root = Ctx<PiRoamPrincipal>;
const MEDIA = "/x/ram4.feed/media";
const PACE = { first: 45_000, every: 60_000 };

/** Goes up when there is something to read again; it says nothing of what. */
const Pulse = feedPlugin.local("pulse", { version: 1, params: {}, members: { beat: int(), up: method(obj({})) } });

export default defineFacet((host) => {
	serveStore(host);
	serveEngineStore(host);
	host.serve(FeedCaptains, { compose: ([first]) => first?.value });
	// Nobody but who it is made for sees it, and Pi's owner, who sees all.
	workspaceServer(host, EnginePlace, { making: async () => ({ private: true }) });
	host.serve(Pulse, (_params, self) => {
		const beat = self.writable(0);
		return {
			beat: self.derive([beat], ([value]) => value),
			up: async () => {
				beat.set(beat.value + 1);
				return null;
			},
		};
	});
	let desk: Desk | undefined;
	const addresses = new Addresses();
	const running = (): Desk => {
		if (desk === undefined) throw forbidden("feed: starting", { message: messages.message("starting") });
		return desk;
	};
	contribute(host, feedPlugin.id("clock"), (self) => {
		const runtime = self.registry(ServerRuntime);
		const asProvider: AsProvider = thingAs(self, ModelProvider);
		self.onLive(async (ctx) => {
			const asServer = <T>(fn: (root: Root) => Promise<T>, within: Context = ctx) =>
				runtime.value.host.root(fn, within);
			// What is kept is kept, also as this stops.
			const store = <T>(fn: (kept: Awaited<ReturnType<typeof storeOf>>, root: Root) => Promise<T>) =>
				asServer(async (root) => fn(await storeOf(root), root), BACKGROUND_CONTEXT);
			const ours = new Desk({
				cacheDir: runtime.value.cacheDir,
				keep: {
					settings: () => store((kept, root) => kept.settings({}, root)),
					change: (row) => store(async (kept, root) => void (await kept.change(row, root))),
					marks: (owner) => store((kept, root) => kept.marks({ owner }, root)),
					mark: (row) => store(async (kept, root) => void (await kept.mark(row, root))),
					unmark: (owner, id, mark) =>
						store(async (kept, root) => void (await kept.unmark({ owner, id, mark }, root))),
					helpers: () =>
						asServer(async (root) => (await root.get(HelpersStore, {})).all({}, root), BACKGROUND_CONTEXT),
					keepHelpers: (row) =>
						asServer(
							async (root) => void (await (await root.get(HelpersStore, {})).keep(row, root)),
							BACKGROUND_CONTEXT,
						),
				},
				ask: ({ owner, place, value: { model } }, asked, signal, most) =>
					asServer(
						async (root) => {
							// Its person may have lost the place since, and with it the models paid for there.
							if (model === null || !(await mayMake(owner, place, root))) throw new FeedError("noModel");
							return (await needsSession(model, root))
								? askInSession({ person: owner, choice: model, place, most }, asked, signal, root)
								: askModel(model, place, asProvider, asked, signal, root);
						},
						withAbortSignal(signal, ctx),
					),
				held: ({ value: { model } }) =>
					asServer(async (root) => model !== null && (await needsSession(model, root))),
				chose: ({ owner, value: { model } }) =>
					asServer(async (root) => {
						if (model === null || !(await needsSession(model, root))) await endEngine(owner, root);
					}, BACKGROUND_CONTEXT),
				changed: () => {
					asServer(async (root) => (await root.get(Pulse, {})).up({}, root), BACKGROUND_CONTEXT).catch(
						() => undefined,
					);
				},
			});
			let clock: NodeJS.Timeout | undefined;
			try {
				await ours.start();
				desk = ours;
				await asServer(async (root) => (await root.get(Pulse, {})).up({}, root));
				// Those that a Pi that died left, and of who has another model by now.
				void asServer((root) => tidyEngines(ours, root)).catch((error: unknown) => {
					if (ctx.abortSignal?.aborted !== true) reportError("feed: its own sessions", error, ctx);
				});
				const { first, every } = world().pace ?? PACE;
				const tick = () => {
					try {
						ours.due();
					} catch (error) {
						reportError("feed: the clock", error, ctx);
					}
					clock = setTimeout(tick, every);
				};
				clock = setTimeout(tick, first);
				await new Promise<void>((resolve) => {
					if (ctx.abortSignal?.aborted === true) resolve();
					ctx.abortSignal?.addEventListener("abort", () => resolve(), { once: true });
				});
			} finally {
				if (desk === ours) desk = undefined;
				clearTimeout(clock);
				await ours.stop();
			}
		});
	});

	thingServer(host, DeskKind, {
		implement: ({ workspace, caller, self }) => {
			const pulse = self.get(Pulse, {});
			const runtime = self.registry(ServerRuntime);
			const collies = self.registry(FeedCaptains);
			const me = (): PersonId => personOf(caller);
			const asServer = <T>(fn: (root: Root) => Promise<T>, ctx: Context): Promise<T> =>
				runtime.value.host.root(fn, ctx) as Promise<T>;
			/** Whose feed this agent may set up, asked anew each time; refused when nobody's. */
			const served = async (ctx: Context) => {
				const { session, person } = await asServer((root) => personServed(caller, root), ctx);
				if (person === "" || !running().letsHelpers(person))
					throw forbidden("feed: your person doesn't let this session set up their feed");
				return { session, person };
			};
			return {
				whose: () => {
					const whose = self.writable<PersonId | "">("");
					if (caller.kind === "agent")
						asServer((root) => personServed(caller, root), BACKGROUND_CONTEXT)
							.then(({ person }) => whose.set(person))
							// Also when it was let go meanwhile: nobody else would hear of it.
							.catch((error: unknown) => world().heard?.(error));
					return self.derive([whose, pulse.beat], ([person]) =>
						person !== "" && desk?.letsHelpers(person) === true ? person : "",
					);
				},
				plan: async (_args, ctx) => running().plan((await served(ctx)).person),
				setPlan: async ({ change: part, run }, ctx) => {
					const { session, person } = await served(ctx);
					const signal = ctx.abortSignal ?? new AbortController().signal;
					return asServer(async (root) => {
						const pi = await (await root.get(Things, {})).pi({}, root);
						const place = running().placeOf(person) ?? pi;
						if (part.model !== undefined) {
							const why = (await mayMake(person, place, root))
								? await offeredAt(part.model, place, signal, root).then(
										() => undefined,
										(error: unknown) => (error instanceof FeedError ? error.trouble : "noModel"),
									)
								: "noModel";
							if (why === "provider")
								throw invalid(
									"args",
									"feed: it can't use a model of a compatible endpoint or another harness yet",
								);
							if (why !== undefined) throw invalid("args", "feed: the person's feed can't use that model");
						}
						const { name } = await until(
							(await root.get(Workspace, { workspace: session as string as WorkspaceId })).info,
							() => true,
							root,
						);
						try {
							return await running().setPlan(person, place, { session, name, run }, part);
						} catch (error) {
							throw error instanceof Refused ? invalid("args", `feed: ${error.message}`) : error;
						}
					}, ctx);
				},
				isTheirs: async ({ from }, ctx) => {
					const { person } = await served(ctx);
					return asServer(
						(root) =>
							"session" in from
								? isTheirCollie(person, from.session, collies.value, root)
								: isTheirAutomation(person, from.automation, workspace, root),
						ctx,
					);
				},
				lookNow: async (_args, ctx) => running().lookNow((await served(ctx)).person),
				helpers: async () => running().helpers(me()),
				letHelpers: async ({ on }) => {
					await running().letHelpers(me(), on);
					return null;
				},
				undoHelper: async ({ id }) => running().undoHelper(me(), id),
				mine: () =>
					self.derive([pulse.beat], ([beat]) => ({
						...{ ready: desk !== undefined, beat },
						...(desk !== undefined && caller.kind === "person" ? desk.mine(caller.person) : NOTHING),
					})),
				order: async (tab) => running().order(me(), tab),
				posts: async ({ ids }) => running().posts(me(), ids),
				media: async ({ names, again }, ctx) => {
					me();
					return addresses.of(names, again, ctx as Root);
				},
				mark: async ({ id, mark, on }) => {
					await running().mark(me(), id, mark, on);
					return null;
				},
				look: async () => {
					running().looked(me());
					return null;
				},
				refresh: async () => running().refresh(me()),
				aside: async () => running().aside(me()),
				follow: async ({ handle, on }) => {
					await running().follow(me(), handle, on);
					return null;
				},
				settings: async () => running().about(me()),
				change: async (settings) => {
					if (!zoneKnown(settings.zone)) throw invalid("args", "feed: no such time zone");
					await running().save(me(), workspace, settings);
					return null;
				},
				check: async ({ line }, ctx) => {
					if (caller.kind === "agent") await served(ctx);
					else me();
					return running().check(line);
				},
				suggest: async () => running().suggest(me()),
				send: async ({ id, words, place, request }, ctx) => {
					const owner = me();
					const [post] = id === "" ? [] : await running().posts(owner, [id]);
					if (words.trim() === "" || (id !== "" && post === undefined))
						throw invalid("args", "feed: nothing to send");
					const session = await send(runtime.value.host, { post, words, place, request }, ctx);
					if (post !== undefined) await running().mark(owner, id, "sent", true);
					return { session: session as string as WorkspaceId };
				},
			};
		},
	});
	serveMedia(host, () => desk);
});

const NOTHING = {
	...{ set: false, working: false, last: 0, next: 0, trouble: null, failed: [], fresh: 0, theme: "auto" as const },
};
const storeOf = (root: Root) => root.get(Store, {});
function personOf(caller: Caller): PersonId {
	if (caller.kind !== "person") throw forbidden("feed: a person's only", { message: messages.message("noSignIn") });
	return caller.person;
}
/**
 * The person whose session an agent works in: who made it, as Pi wrote it down then, a collie's and its flock's too.
 * Nobody, where the session was locked: what it reads there was written by others, and the desk is hidden from it.
 */
async function personServed(caller: Caller, root: Root): Promise<{ session: SessionId; person: PersonId | "" }> {
	if (caller.kind !== "agent") throw forbidden("feed: an agent's only");
	const { session } = caller;
	const workspace = session as string as WorkspaceId;
	const desks = await root.get(ThingsList, { workspace, kind: DeskKind.name, from: "" });
	if ((await until(desks.list, () => true, root)).rows.length === 0) return { session, person: "" };
	const { list } = await root.get(ShareList, { workspace, thing: "" as ThingId });
	const { rows } = await until(list, () => true, root);
	return { session, person: makerIn(rows) ?? "" };
}
/** Who made what those roles are of. */
function makerIn(rows: readonly ShareRow[]): PersonId | undefined {
	const maker =
		rows.find(
			({ party, by, from }) => party.kind === "person" && from === null && by.kind === "system" && by.as === "maker",
		) ??
		// Of Pi's owner the row told is the one they have everywhere, and only that there is one here too.
		rows.find(({ party, owner, rowHere }) => party.kind === "person" && owner && rowHere);
	return maker?.party.kind === "person" ? maker.party.person : undefined;
}
/** Made by that person, and nobody else may do anything there but look: what comes of it is their word. */
async function onlyTheirs(person: PersonId, at: { workspace: WorkspaceId; thing: ThingId }, root: Root) {
	const { list } = await root.get(ShareList, at);
	const { rows } = await until(list, () => true, root);
	const others = rows.filter(
		({ party, role }) =>
			role !== "viewer" && (party.kind === "group" || (party.kind === "person" && party.person !== person)),
	);
	return makerIn(rows) === person && others.length === 0;
}
/** In doubt, and without Collies to say it, it isn't. */
async function isTheirCollie(
	person: PersonId,
	session: SessionId,
	collies: FeedCaptain | undefined,
	root: Root,
): Promise<boolean> {
	const workspace = session as string as WorkspaceId;
	const { parent } = await until((await root.get(Workspace, { workspace })).info, () => true, root);
	if (parent === null || (await collies?.captainAt(parent, root))?.captain !== session) return false;
	return onlyTheirs(person, { workspace, thing: "" as ThingId }, root);
}
async function isTheirAutomation(person: PersonId, thing: ThingId, at: WorkspaceId, root: Root): Promise<boolean> {
	const kind = await (await root.get(Things, {})).kindOf({ thing }, root);
	if (kind !== "ram4.automations.automation") return false;
	// Where it lives: the place it is seen in from here, or any above.
	for (let workspace: WorkspaceId | null = at; workspace !== null; ) {
		const { list } = await root.get(ThingsList, { workspace, kind, from: "here" });
		if ((await until(list, () => true, root)).rows.some((row) => row.thing === thing))
			return onlyTheirs(person, { workspace, thing }, root);
		const info: { parent: WorkspaceId | null } = await until(
			(await root.get(Workspace, { workspace })).info,
			() => true,
			root,
		);
		workspace = info.parent;
	}
	return false;
}
async function tidyEngines(desk: Desk, root: Root): Promise<void> {
	const { people } = await (await root.get(EngineStore, {})).engines({}, root);
	for (const person of people) {
		const { model } = desk.settings(person);
		if (model === null || !(await needsSession(model, root))) await endEngine(person, root);
	}
	await sweepEngines(root);
}
/** Whether `person` may open sessions in `place`, which is what it takes to use its models. */
async function mayMake(person: PersonId, place: WorkspaceId, root: Root): Promise<boolean> {
	const asked = { workspace: place, thing: place, callerKey: callerKey({ kind: "person", person, name: "" }) };
	return (await (await root.get(Things, {})).answerOf(asked, root))?.ticks.includes("make") === true;
}

/**
 * Where a page finds files of the person's: a picture carries no sign-in of its own, so its address does, for a day and
 * for that file alone. The same one is given for some hours, or a browser would bring all again each time it opens.
 */
class Addresses {
	readonly #given = new Map<string, { readonly url: string; readonly at: number }>();
	async of(names: readonly string[], again: boolean, ctx: Root): Promise<string[]> {
		const { principal } = ctx;
		if (principal?.kind !== "person" || principal.signIn === undefined)
			throw forbidden("feed: a person's only", { message: messages.message("noSignIn") });
		const { signIn } = principal;
		const signIns = await ctx.get(SignIns, {});
		const at = Date.now();
		if (this.#given.size > MOST_GIVEN) this.#given.clear();
		return Promise.all(
			names.map(async (name) => {
				if (!NAME.test(name)) return "";
				const key = `${signIn} ${name}`;
				const had = this.#given.get(key);
				if (had !== undefined && at - had.at < GIVEN_MS && !again) return had.url;
				const { url } = await signIns.urlToken({ signIn, path: `${MEDIA}/${name}`, lasts: "day" }, ctx);
				this.#given.set(key, { url, at });
				return url;
			}),
		);
	}
}
const GIVEN_MS = 6 * 3_600_000;
const MOST_GIVEN = 10_000;

function serveMedia(host: FacetHost<PiRoamPrincipal>, running: () => Desk | undefined): void {
	const file = async ({ params }: HttpRequest, ctx: Ctx): Promise<HttpResponse> => {
		const { principal } = ctx as Root;
		if (principal?.kind !== "person") return { kind: "error", status: 403 };
		const name = params.name ?? "";
		// Its own folder and nobody else's: a name of another's is not found.
		const path = running()?.file(principal.person, name);
		if (path === undefined) return { kind: "error", status: 404 };
		const mime = MIMES[name.split(".")[1] as keyof typeof MIMES];
		const answer = await fileResponse(path, { inline: true, ranges: true, mime });
		if (answer.kind !== "bytes") return answer;
		// Pi's own word is `no-store`; a file here never changes under its name.
		return { ...answer, headers: { ...answer.headers, "Cache-Control": "private, max-age=604800, immutable" } };
	};
	contribute(host, feedPlugin.id("routes"), (self) => {
		self.contribute(Http, { routes: { [`GET ${MEDIA}/:name`]: { handler: file } } });
	});
}
