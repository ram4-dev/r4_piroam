// The feed's own sessions on the server (engine.ts): made as a model that needs one is first asked, and taken away whole
// as the person chooses another.

import {
	type Ctx,
	idOf,
	type PersonId,
	type PiRoamPrincipal,
	type ThingId,
	ThingsList,
	until,
	Workspace,
	withAbortSignal,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { MessagesKind } from "@earendil-works/pi-roam/v1/agent-to-agent";
import { type ProviderId, SessionModels } from "@earendil-works/pi-roam/v1/providers";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { setSessionInbox } from "@earendil-works/pi-roam/v1/server/agent-to-agent";
import { AgentKind, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { Asking, type Engine, EnginePlace } from "./engine.ts";
import { EngineStore } from "./engine-store.ts";
import { FeedError } from "./trouble.ts";

type Root = Ctx<PiRoamPrincipal>;
type Choice = { readonly provider: string; readonly model: string };
const REACH_MS = 15_000;
const NAME = "Feed: modelo";

async function isThere({ place, session }: Engine, root: Root): Promise<boolean> {
	const things = await root.get(Things, {});
	const both = await things.archivedOf({ workspaces: [place, session] }, root).catch(() => []);
	return both.length === 2 && both.every(({ archived }) => !archived);
}
/** One thing at a time: two never make one each. */
let turn: Promise<unknown> = Promise.resolve();
function next<T>(fn: () => Promise<T>): Promise<T> {
	const mine = turn.then(fn);
	turn = mine.catch(() => undefined);
	return mine;
}
/** Whoever is asked for `person`, with `choice`: the one there is, or a new one. */
export const engineOf = (person: PersonId, choice: Choice, root: Root): Promise<Engine> =>
	next(() => made(person, choice, root));
/** With its session, its worker and its data. */
export const endEngine = (person: PersonId, root: Root): Promise<void> => next(() => ended(person, root));

/** Takes away those of nobody: made as Pi stopped, before it was written down whose it was, or left by one turned off. */
export const sweepEngines = (root: Root): Promise<void> => next(() => swept(root));

async function swept(root: Root): Promise<void> {
	const { places } = await (await root.get(EngineStore, {})).engines({}, root);
	const pi = await (await root.get(Things, {})).pi({}, root);
	const at = await root.get(Workspace, { workspace: pi });
	const watch = await at.children.watch(root);
	const { rows } = watch.value;
	await watch.stop();
	for (const { workspace, kind } of rows)
		if (kind === EnginePlace.name && !places.includes(workspace))
			await withTicks(at, "move")?.removeWorkspace({ workspace }, root);
}
async function made(person: PersonId, { provider, model }: Choice, root: Root): Promise<Engine> {
	const choice = { provider, model };
	const store = await root.get(EngineStore, {});
	const { engine } = await store.engine({ person }, root);
	if (engine !== undefined) {
		const same = engine.provider === choice.provider && engine.model === choice.model;
		if (same && (await isThere(engine, root))) return engine;
		await ended(person, root);
	}
	await swept(root);
	const things = await root.get(Things, {});
	const pi = await things.pi({}, root);
	const by = { kind: "person", person } as const;
	const { workspace: place } = await makeWorkspace(
		things,
		EnginePlace,
		{ workspace: pi, name: NAME, input: {}, by },
		root,
	);
	await alone(place, provider as ThingId, root);
	// In a place just made, Pi may still be finding which providers reach it.
	const models = await root.get(SessionModels, { workspace: place, agents: "new" });
	const within = withAbortSignal(AbortSignal.timeout(REACH_MS), root);
	await until(models.providers!, (all) => all.includes(provider as ProviderId), within).catch(() => {
		// It lives in a place below, and doesn't reach there.
		throw new FeedError("provider");
	});
	await until(models.complete!, (complete) => complete, within);
	const input = { shared: false, model: null } as never;
	const { workspace } = await makeWorkspace(
		things,
		SessionWorkspace,
		{ workspace: place, name: NAME, input, by },
		root,
	);
	await closed(workspace as Engine["session"], choice, root);
	const now = { place, session: workspace as Engine["session"], ...choice };
	await store.setEngine({ person, engine: now }, root);
	return now;
}
/** Of all there is above, it has that provider. Pi's agents reach each other by a thing no quiet place hides by itself. */
async function alone(place: Engine["place"], provider: ThingId, root: Root): Promise<void> {
	const shows = withTicks(await root.get(Workspace, { workspace: place }), "hide");
	await shows?.hideThing({ thing: provider, shown: true }, root);
	const { list } = await root.get(ThingsList, { workspace: place, kind: MessagesKind.name, from: "" });
	const watch = await list.watch(root);
	const { rows } = watch.value;
	await watch.stop();
	for (const row of rows) await shows?.hideThing({ thing: idOf(MessagesKind, row)! as ThingId, shown: false }, root);
}
/** It works on no machine, takes no other session's messages, and only what never speaks has the model. */
async function closed(session: Engine["session"], choice: Choice, root: Root): Promise<void> {
	const { list } = await root.get(ThingsList, { workspace: session, kind: AgentKind.name, from: "" });
	const { rows } = await until(list, ({ rows }) => rows.length > 0, root);
	const agent = await root.get(AgentKind.contract, { workspace: session, thing: idOf(AgentKind, rows[0]!)! });
	await withTicks(agent, "configure")?.moveLocation({ location: null }, root);
	const model = { ...choice, thinking: "off" };
	const conversation = await (await root.get(Asking, { session })).aside({}, root);
	await withTicks(agent, "spawn")?.addAgent({ conversation, name: "feed", model, tools: [] } as never, root);
	await setSessionInbox(session, "replies", root);
}
async function ended(person: PersonId, root: Root): Promise<void> {
	const store = await root.get(EngineStore, {});
	const { engine } = await store.engine({ person }, root);
	if (engine !== undefined) {
		const pi = await (await root.get(Things, {})).pi({}, root);
		const move = withTicks(await root.get(Workspace, { workspace: pi }), "move");
		await move?.removeWorkspace({ workspace: engine.place }, root).catch(() => undefined);
		await store.setEngine({ person }, root);
	}
	await swept(root);
}
