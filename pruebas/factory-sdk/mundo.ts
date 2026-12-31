// A real Pi Roam server (the SDK's test server) with the probe, on a folder of its own, and its sessions.

import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	idOf,
	type PersonId,
	type PiRoamPrincipal,
	type SessionId,
	sessionOf,
	ThingsList,
	until,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { type MachineId, ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import type { ProviderId } from "@earendil-works/pi-roam/v1/providers";
import { makeThing, OneThing, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentKind, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { owner as machineOwner, testServer } from "@earendil-works/pi-roam/v1/testing";
import { Attempts, PROBE_MODEL, ProbeModel } from "./sonda/contract.ts";

export type Root = Ctx<PiRoamPrincipal>;
export const PROBE = fileURLToPath(new URL("./sonda/", import.meta.url));

type Setting = { owner: PersonId; home: WorkspaceId; machine: string; provider: ProviderId };

/**
 * `folder`: the server's data, kept from one start to the next. `idleMs`: how long a worker waits before it leaves. `probe`:
 * a copy of the probe, to be edited. */
export async function openWorld(folder: string, { idleMs = 60_000, probe = PROBE } = {}) {
	const dataDir = join(folder, "data");
	const t = await testServer({ plugins: [probe], dataDir, idleMs }, context);
	const as = <T>(fn: (root: Root) => Promise<T>) => t.host.root(fn, context);
	const kept = join(folder, "world.json");
	const setting: Setting = await readFile(kept, "utf8").then(
		(text) => JSON.parse(text) as Setting,
		async () => {
			const owner = await machineOwner(t, context);
			const made = await as(async (root) => {
				const things = await root.get(Things, {});
				const home = await things.pi({}, root);
				const by = { kind: "person", person: owner.person } as const;
				const { thing } = await makeThing(
					things,
					ProbeModel,
					{ workspace: home, name: "Sonda", input: {}, by },
					root,
				);
				const machine = (await root.get(OneThing, { kind: ThisDevice.name })).thing.value;
				return { owner: owner.person, home, machine: String(machine), provider: thing as unknown as ProviderId };
			});
			await writeFile(kept, JSON.stringify(made));
			return made;
		},
	);
	const asOwner = <T>(fn: (own: Root) => Promise<T>) =>
		as((root) => t.host.root(fn, root, { principal: { kind: "person", person: setting.owner, name: "Nora" } }));

	return {
		t,
		as,
		setting,
		/** This server's own id, as Chord gives it to every call it makes. */
		boot: () => as(async (root) => root.incarnation),
		/** Makes a session as its owner would: what an adapter does, and what a cut can leave unknown. */
		make: (name: string): Promise<SessionId> =>
			asOwner(async (own) => {
				const place = withTicks(await own.get(Workspace, { workspace: setting.home }), "make")!;
				const model = { provider: setting.provider, model: PROBE_MODEL.id, thinking: "off" } as const;
				const location = { kind: "scratch", machine: setting.machine as MachineId } as const;
				const made = await place.makeWorkspace(
					{ kind: SessionWorkspace.name, name, input: { model, location } },
					own,
				);
				return sessionOf(made.workspace);
			}),
		/** The sessions of its home now, archived ones left out. */
		sessions: () =>
			as(async (root) => {
				const watch = await (await root.get(Workspace, { workspace: setting.home })).children.watch(root);
				await watch.stop();
				return watch.value.rows
					.filter((row) => row.kind === SessionWorkspace.name)
					.map(({ workspace, name }) => ({ session: sessionOf(workspace), name }));
			}),
		archive: (session: SessionId, archived = true) =>
			asOwner(async (own) => {
				const place = withTicks(await own.get(Workspace, { workspace: setting.home }), "move")!;
				await place.archiveWorkspace({ workspace: session as unknown as WorkspaceId, archived }, own);
			}),
		archived: (session: SessionId) =>
			as(async (root) => {
				const things = await root.get(Things, {});
				const [row] = await things.archivedOf({ workspaces: [session as unknown as WorkspaceId] }, root);
				return row === undefined ? "gone" : row.archived ? "archived" : "live";
			}),
		rename: (session: SessionId, name: string) =>
			asOwner(async (own) => {
				const workspace = await own.get(Workspace, { workspace: session as unknown as WorkspaceId });
				await withTicks(workspace, "rename")!.setName({ name }, own);
			}),
		/** Makes `conversation` the session's main one, as its owner can. */
		setMain: (session: SessionId, conversation: string) =>
			asOwner(async (own) => {
				const workspace = session as unknown as WorkspaceId;
				const { list } = await own.get(ThingsList, { workspace, kind: AgentKind.name, from: "here" });
				const { rows } = await until(list, (all) => all.rows.length > 0, own);
				const agent = await own.get(AgentKind.contract, { workspace, thing: idOf(AgentKind, rows[0]!)! });
				// Cast: a key the session's worker gave.
				await withTicks(agent, "configure")!.setMain({ conversation: conversation as ConversationKey }, own);
			}),
		/** The process of the session's worker now, if one runs. */
		worker: async (session: SessionId) => {
			const state = (await t.workers(context))[session];
			return state !== undefined && "pid" in state ? state.pid : undefined;
		},
		on: <T>(session: SessionId, fn: (attempts: Awaited<ReturnType<typeof attemptsOf>>, root: Root) => Promise<T>) =>
			as(async (root) => fn(await attemptsOf(root, session), root)),
	};
}
const attemptsOf = (root: Root, session: SessionId) => root.get(Attempts, { session });
export type World = Awaited<ReturnType<typeof openWorld>>;

export const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** The signs of life a `beat` left in `path`: when each was, and how many times it began. */
export async function beatsOf(path: string) {
	const lines = async (from: string) => (await readFile(from, "utf8").catch(() => "")).split("\n").filter(Boolean);
	return { at: (await lines(path)).map(Number), starts: (await lines(`${path}.starts`)).length };
}

/** How a call ended, once it did: `kind` is `pending` until then. Nothing of it is thrown. */
export function outcomeOf<T>(call: Promise<T>) {
	const began = Date.now();
	const seen: { kind: "pending" | "in" | "refused"; code: string; ms: number; value?: T } = {
		...{ kind: "pending", code: "", ms: 0 },
	};
	const end = (kind: "in" | "refused", code: string) => Object.assign(seen, { kind, code, ms: Date.now() - began });
	const done = call.then(
		(value) => {
			seen.value = value;
			end("in", "");
		},
		(error: { code?: string }) => {
			end("refused", error.code ?? "unknown");
		},
	);
	return { seen, done };
}

/** Whether process `pid` is gone. */
export function gone(pid: number): boolean {
	try {
		process.kill(pid, 0);
		return false;
	} catch {
		return true;
	}
}

/** Waits until `ready` answers something, and answers it. */
export async function eventually<T>(what: string, ready: () => Promise<T | undefined | false>, ms = 300_000) {
	const until = Date.now() + ms;
	for (;;) {
		const found = await ready();
		if (found !== undefined && found !== false) return found;
		if (Date.now() > until) throw new Error(`not yet: ${what}`);
		await pause(25);
	}
}

const lookAt = (w: World, session: SessionId, attempt: string) =>
	w.on(session, (attempts, root) => attempts.look({ attempt }, root));

/**
 * Attempt `attempt` of `session`, once it has an end on record and the worker noted it. A note that never came is one
 * the server's fall took: then 1 s is enough; else a slow machine has its time.
 */
export async function settled(w: World, session: SessionId, attempt: string) {
	const ended = () =>
		eventually(`the end of ${attempt}`, async () => {
			const known = await lookAt(w, session, attempt);
			return !["queued", "placed"].includes(known.status) && known;
		});
	const first = await ended();
	if (first.counted !== "guess") return first;
	const noted = async () => {
		const known = await ended();
		return known.counted !== "guess" && known;
	};
	const fell = first.sentBoot !== first.nowBoot;
	return eventually("its note", noted, fell ? 1_000 : 20_000).catch(() => first);
}
/** Once its run has it. */
export const running = (w: World, session: SessionId, attempt: string) =>
	eventually(`${attempt} at work`, async () => {
		const known = await lookAt(w, session, attempt);
		return known.runs && known;
	});

/**
 * What a restored session does by itself in 1.5 s, before anyone asks it anything; and how each of `attempts` stands
 * once nothing of it runs any more.
 */
export async function afterRestore(w: World, session: SessionId, attempts: readonly string[]) {
	await pause(1_500);
	const alone = (await w.worker(session)) !== undefined;
	await eventually("idle", async () => !(await w.on(session, (it, root) => it.contents({}, root))).working);
	const found: Record<string, { status: string; reason: string; placed: number; queued: number }> = {};
	for (const attempt of attempts) {
		const { status, reason } = await lookAt(w, session, attempt);
		found[attempt] = { status, reason, ...(await w.on(session, (it, root) => it.copies({ attempt }, root))) };
	}
	return { alone, found };
}

/** What `w`'s server reported as failures so far: their kinds, without the words, which name folders and sessions. */
export const errorKinds = (w: World) =>
	w.t.errors.map((error) => `${error.kind}${"object" in error && error.object ? ` ${String(error.object)}` : ""}`);
