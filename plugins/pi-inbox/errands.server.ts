// Errands on the server: made and told as the person, by the same ways they have by hand, and followed from here.

import { open, stat } from "node:fs/promises";
import {
	allow,
	BACKGROUND_CONTEXT,
	type Ctx,
	constant,
	contribute,
	deny,
	type FacetHost,
	forbidden,
	idOf,
	int,
	invalid,
	method,
	obj,
	type PiRoamPrincipal,
	PluginError,
	type SessionId,
	sessionOf,
	type ThingId,
	ThingsList,
	until,
	Workspace,
	type WorkspaceId,
	withAbortSignal,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { MessagesKind } from "@earendil-works/pi-roam/v1/agent-to-agent";
import { CodemodeKind } from "@earendil-works/pi-roam/v1/harness";
import { SessionModels } from "@earendil-works/pi-roam/v1/providers";
import {
	callerKey,
	makeThing,
	ServerRuntime,
	SessionAccess,
	Things,
	thingServer,
} from "@earendil-works/pi-roam/v1/server";
import { nearestDefaults } from "@earendil-works/pi-roam/v1/server/sessions";
import { type LocationChoiceInput, SessionControl, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	type Asked,
	ErrandCaptainsRegistry,
	ErrandEntry,
	ErrandPlacers,
	Errands,
	Heard,
	LockKind,
	PIECE,
	ReadingKind,
} from "./errand-contract.ts";
import { type By, ErrandKeeper } from "./errand-keeper.ts";
import { ErrandStore, serveErrandStore } from "./errand-store.ts";
import { errandText } from "./errand-text.ts";
import { messages } from "./messages.ts";
import { inboxPlugin } from "./plugin.ts";
import { ItemReaders } from "./readers.ts";
import { SorterStore } from "./sorter-store.ts";
import { world } from "./world.ts";

type Root = Ctx<PiRoamPrincipal>;
const EVERY_MS = 3_000;
const HEAR_MS = 20_000;
const SEND_MS = 60_000;
const NO_MORE = "inbox: your person no longer lets you read this";
const NAME_MAX = 80;
const nameOf = (who: string, subject: string) =>
	[who, subject].filter(Boolean).join(": ").replace(/\s+/g, " ").trim().slice(0, NAME_MAX) || "Inbox";
/** As much of a conversation as an agent gets at once. */
const READ = { messages: 40, letters: 60_000 };
/** The most of a file it may bring. */
const FILE_MAX = 25_000_000;
const PEOPLE = constant(allow({}));
const NOBODY = constant(deny("inbox: a person's own"));
const Pulse = inboxPlugin.local("errand-pulse", {
	version: 1,
	params: {},
	members: { beat: int(), up: method(obj({})) },
});
const refused = (message: ReturnType<typeof messages.message>) =>
	new PluginError(inboxPlugin.id("not-given"), "inbox: not given", { message });

/** `PIECE` letters of base64 of it, from letter `from`: only those bytes are read. */
async function pieceOf(path: string, from: number): Promise<string> {
	const file = await open(path);
	try {
		const { buffer, bytesRead } = await file.read(
			Buffer.alloc((PIECE / 4) * 3),
			0,
			(PIECE / 4) * 3,
			Math.floor(from / 4) * 3,
		);
		return buffer.subarray(0, bytesRead).toString("base64");
	} finally {
		await file.close();
	}
}

export function serveErrands(host: FacetHost<PiRoamPrincipal>): void {
	serveErrandStore(host);
	host.serve(ErrandPlacers, { compose: (table) => table[0]?.value });
	host.serve(ErrandCaptainsRegistry, { compose: (table) => table[0]?.value });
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
	let running: ErrandKeeper | undefined;
	thingServer(host, LockKind, {
		implement: ({ self }) => {
			const here = self.writable(true);
			return { here: () => self.derive([here], ([value]) => value) };
		},
	});
	host.serve(ItemReaders, { compose: (table) => table.map(({ value }) => value) });
	thingServer(host, ReadingKind, {
		implement: ({ thing, caller, self }) => {
			const readers = self.registry(ItemReaders);
			const here = self.writable(true);
			/** Asked each time, before and after: what its person took back is taken back at once. */
			const own = async () => {
				const at = running?.through(thing);
				if (at === undefined || caller.kind !== "agent" || caller.session !== at.errand.session)
					throw forbidden(NO_MORE);
				if (await running!.put(at.person, at.errand)) throw forbidden(NO_MORE);
				return at;
			};
			const readerOf = (source: string) => {
				const reader = readers.value?.find(({ id }) => id === source);
				if (reader === undefined) throw invalid("args", "inbox: it can't be read now; try again later");
				return reader;
			};
			return {
				here: () => self.derive([here], ([value]) => value),
				read: async () => {
					const { person, errand } = await own();
					const found = await readerOf(errand.source).read(person, errand.conversation, READ.messages);
					await own();
					if (found === undefined) throw invalid("args", "inbox: it isn't there any more");
					let room = READ.letters;
					const messages = [];
					for (const each of found.messages.toReversed()) {
						if (room <= 0) break;
						const text = each.text.slice(0, room);
						room -= text.length;
						messages.unshift({ ...each, text, files: [...each.files] });
					}
					return { messages, more: found.more || room <= 0 };
				},
				file: async ({ file, from }) => {
					const { person, errand } = await own();
					const found = await readerOf(errand.source).file(person, errand.conversation, file, FILE_MAX);
					if (found === undefined) throw invalid("args", "inbox: no such file here");
					// Told by who has it before it is brought; what it really has, before it is read.
					const size = "path" in found ? (await stat(found.path)).size : found.size;
					if (!("path" in found) || size > FILE_MAX)
						throw invalid("args", `inbox: that file is too big: ${size} bytes, and the most is ${FILE_MAX}`);
					const data = await pieceOf(found.path, from);
					await own();
					return { data, size, locked: errand.locked };
				},
				draft: async ({ text }) => {
					await own();
					await running!.write(thing, text);
					return null;
				},
			};
		},
	});
	contribute(host, inboxPlugin.id("errand-keeper"), (self) => {
		const runtime = self.registry(ServerRuntime);
		const placers = self.registry(ErrandPlacers);
		const captains = self.registry(ErrandCaptainsRegistry);
		const readers = self.registry(ItemReaders);
		self.onLive(async (ctx) => {
			const pi = () => runtime.value.host;
			const asServer = <T>(fn: (root: Root) => Promise<T>, ms = SEND_MS) =>
				pi().root(fn, withAbortSignal(AbortSignal.timeout(ms), BACKGROUND_CONTEXT));
			const asPerson = <T>(by: By, fn: (own: Root) => Promise<T>, root: Root) =>
				pi().root(fn, root, { principal: { kind: "person", ...by } as PiRoamPrincipal });
			const make = async (by: By, { who, subject }: Asked, root: Root) => {
				const home = await (await root.get(Things, {})).pi({}, root);
				const name = nameOf(who, subject);
				const at = (location: LocationChoiceInput | undefined) =>
					asPerson(
						by,
						async (own) => {
							const here = await own.get(Workspace, { workspace: home });
							const may = withTicks(here, "make");
							if (may === undefined) throw refused(messages.message("askCantMake"));
							// What it is given is the person's own mail: nobody else's to read, where Pi lets them say so.
							const alone = withTicks(here, "share") === undefined ? {} : { shared: false };
							const input = { ...alone, ...(location === undefined ? {} : { location }) };
							const made = await may.makeWorkspace({ kind: SessionWorkspace.name, name, input }, own);
							return sessionOf(made.workspace);
						},
						root,
					);
				const { location: usual } = await nearestDefaults(home, root);
				const placed = await placers.value?.place({ home, owner: by.person, usual }, at, root);
				if (typeof placed === "string") throw refused(messages.message("askNoRoom", placed));
				const session = placed?.session ?? (await at(undefined));
				await lock(session, by, root);
				return { session, name: "" };
			};
			/** The collie's own session: Collies says which; without its word, the one that goes by its place's name. */
			const collieAt = async (place: WorkspaceId, name: string, root: Root): Promise<SessionId> => {
				const there = await captains.value?.captainAt(place, root);
				if (there != null) return there.captain;
				const { children } = await root.get(Workspace, { workspace: place });
				const { rows } = await until(children, () => true, root);
				const sessions = rows.filter(({ kind }) => kind === SessionWorkspace.name);
				const own = sessions.find((row) => row.name === name) ?? sessions[0];
				if (own === undefined) throw refused(messages.message("askGone"));
				return sessionOf(own.workspace);
			};
			const maySend = async ({ person, name }: By, session: SessionId, root: Root) => {
				const key = callerKey({ kind: "person", person, name });
				const access = await root.get(SessionAccess, { session, callerKey: key });
				try {
					const now = await until(access.answer, (answer) => answer !== undefined, root);
					if (now?.ticks.includes("send") !== true) throw refused(messages.message("askGone"));
				} finally {
					access.release();
				}
			};
			const keeper = new ErrandKeeper({
				keep: {
					put: (person, errand) =>
						asServer(
							async (root) => void (await (await root.get(ErrandStore, {})).put({ person, errand }, root)),
						),
					drop: (person, ids) =>
						asServer(
							async (root) =>
								void (await (await root.get(ErrandStore, {})).drop({ person, ids: [...ids] }, root)),
						),
				},
				session: (by, asked) =>
					asServer(async (root) => {
						const no = world().refuse?.() ?? "";
						if (no !== "") throw refused(messages.message("askNoRoom", no));
						const { to, id, name } = asked.whom;
						if (to === "new") return make(by, asked, root);
						const place = id as WorkspaceId;
						const session = to === "collie" ? await collieAt(place, name, root) : sessionOf(place);
						await maySend(by, session, root);
						// Where messages are sorted, nobody is there to ask.
						const { engine } = await (await root.get(SorterStore, {})).engine({ person: by.person }, root);
						if (engine?.session === session) throw refused(messages.message("askGone"));
						return { session, name };
					}),
				send: (by, session, asked) =>
					asServer(async (root) => {
						await maySend(by, session as SessionId, root);
						const about = [asked.who, asked.subject].filter(Boolean).join(": ");
						const data = { id: asked.id, about, wants: asked.wants, given: asked.given.text };
						await (await root.get(SessionControl, { session: session as SessionId })).send(
							{
								text: errandText(asked),
								author: { kind: "person", ...by },
								entry: { kind: ErrandEntry.kind, data },
								requestId: `${inboxPlugin.name}:${asked.id}`,
								whenBusy: "followUp",
							},
							root,
						);
					}),
				facts: (sessions) =>
					asServer(async (root) => {
						const things = await root.get(Things, {});
						const rows = sessions as SessionId[];
						const [lines, facts] = await Promise.all([
							things.archivedOf({ workspaces: rows }, root),
							things.factsOf({ rows }, root),
						]);
						const live = new Set(lines.filter(({ archived }) => !archived).map(({ workspace }) => workspace));
						return new Map(
							facts
								.filter(({ row }) => live.has(row as WorkspaceId))
								.map(({ row, attention }) => [
									row as string,
									attention === "failed" ? "failed" : attention === "none" ? "idle" : "working",
								]),
						);
					}),
				open: ({ person }, session) =>
					asServer(async (root) => {
						const by = { kind: "person", person } as const;
						const of = { workspace: session as WorkspaceId, name: "Inbox", input: {}, by };
						return (await makeThing(await root.get(Things, {}), ReadingKind, of, root)).thing as string;
					}),
				away: async (person, { source, conversation }) =>
					(await readers.value?.find(({ id }) => id === source)?.away(person, conversation)) ?? false,
				unlock: (session) => asServer((root) => unlock(session as SessionId, root)),
				shut: (session, reading) =>
					asServer(async (root) => {
						const at = await root.get(Workspace, { workspace: session as WorkspaceId });
						await withTicks(at, "move")?.removeThing({ thing: reading as ThingId }, root);
					}),
				hear: (session, id) =>
					asServer(
						async (root) => (await root.get(Heard, { session: session as SessionId })).of({ id }, root),
						HEAR_MS,
					),
				changed: () =>
					void pi()
						.root(async (root) => (await root.get(Pulse, {})).up({}, root), BACKGROUND_CONTEXT)
						.catch(() => undefined),
				heard: (error) => world().heard?.(error),
			});
			const { errands } = await asServer(async (root) => (await root.get(ErrandStore, {})).all({}, root));
			keeper.load(errands);
			running = keeper;
			const clock = setInterval(() => {
				if (keeper.busy) void keeper.look();
			}, world().every ?? EVERY_MS);
			try {
				await new Promise<void>((resolve) => {
					if (ctx.abortSignal?.aborted === true) resolve();
					ctx.abortSignal?.addEventListener("abort", () => resolve(), { once: true });
				});
			} finally {
				clearInterval(clock);
				if (running === keeper) running = undefined;
			}
		});
	});

	host.serve(
		Errands,
		(_params, principal, _admitted, self) => {
			if (principal.kind !== "person") throw forbidden("inbox: a person's own");
			const { person, name } = principal;
			const pulse = self.get(Pulse, {});
			const now = (): ErrandKeeper => {
				if (running === undefined) throw invalid("args", "inbox: still starting");
				return running;
			};
			return {
				mine: self.derive([pulse.beat], () => running?.view(person) ?? { errands: [] }),
				give: (asked) => now().give({ person, name }, asked),
				take: async ({ id }) => ({ text: await now().take(person, id) }),
				cut: async ({ id }) => {
					await now().cut(person, id);
					return null;
				},
				work: async ({ id }) => {
					await now().work(person, id);
					return null;
				},
				close: async ({ id }) => {
					await now().cut(person, id, true);
					return null;
				},
				see: async ({ id, seen }) => {
					await now().see(person, id, seen);
					return null;
				},
			};
		},
		{ admit: (_params, principal) => (principal.kind === "person" ? PEOPLE : NOBODY), untraced: true },
	);
}

const rowsOf = async (
	place: WorkspaceId,
	kind: typeof MessagesKind | typeof LockKind | typeof CodemodeKind,
	root: Root,
) => {
	const { list } = await root.get(ThingsList, { workspace: place, kind: kind.name, from: "" });
	const watch = await list.watch(root);
	await watch.stop();
	return watch.value.rows.map((row) => idOf(kind, row)! as ThingId);
};
/**
 * What it reads was written by somebody else, so it begins with nothing: of what a place gives its sessions, only the
 * models, and what runs a script of its three tools. And what doesn't come from a place, the lock itself refuses (reading.worker.ts).
 */
async function lock(session: SessionId, { person }: By, root: Root): Promise<void> {
	const place = session as WorkspaceId;
	await makeThing(
		await root.get(Things, {}),
		LockKind,
		{ workspace: place, name: "Inbox", input: {}, by: { kind: "person", person } },
		root,
	);
	const models = await root.get(SessionModels, { workspace: place, agents: "new" });
	const within = withAbortSignal(AbortSignal.timeout(HEAR_MS), root);
	const providers = await until(models.providers!, (all) => all.length > 0, within);
	const scripts = await rowsOf(place, CodemodeKind, root);
	const shows = withTicks(await root.get(Workspace, { workspace: place }), "hide");
	if (shows === undefined) throw new Error("inbox: it can't be locked");
	await shows.setShowsThings({ shown: false }, root);
	for (const thing of [...(providers as readonly string[] as readonly ThingId[]), ...scripts])
		await shows.hideThing({ thing, shown: true }, root);
	for (const thing of await rowsOf(place, MessagesKind, root)) await shows.hideThing({ thing, shown: false }, root);
}
async function unlock(session: SessionId, root: Root): Promise<void> {
	const place = session as WorkspaceId;
	const at = await root.get(Workspace, { workspace: place });
	const shows = withTicks(at, "hide");
	await shows?.setShowsThings({ shown: true }, root);
	for (const thing of await rowsOf(place, MessagesKind, root)) await shows?.hideThing({ thing, shown: true }, root);
	for (const thing of await rowsOf(place, LockKind, root)) await withTicks(at, "move")?.removeThing({ thing }, root);
}
