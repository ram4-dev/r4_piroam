// Which machines a session's agents may work on. A machine is closed to them by a role of theirs on it (`none`), written
// where the machine lives, as Pi's owner: hiding it isn't enough, since whoever opened the session is its Admin and could
// show it again. Pi's answer is asked for afterwards: nothing here is taken for granted.

import {
	type Ctx,
	callerKeyOf,
	type PersonId,
	type PiRoamPrincipal,
	Request,
	type RequestId,
	type SessionId,
	ShareList,
	type ThingId,
	ThingsList,
	until,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { Machine } from "@earendil-works/pi-roam/v1/environments";
import { callerKey, type ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import type { Seal } from "./store.ts";

export type Root = Ctx<PiRoamPrincipal>;
export type Seen = {
	readonly machine: ThingId;
	readonly place: WorkspaceId;
	readonly name: string;
	readonly kind: string;
};
const PLACE = "" as ThingId;

export class Roles {
	readonly #runtime: () => ServerRuntime;
	constructor(runtime: () => ServerRuntime) {
		this.#runtime = runtime;
	}

	async #asOwner<T>(fn: (own: Root) => Promise<T>, ctx: Root): Promise<T> {
		const person: PersonId = await (await ctx.get(Things, {})).owner({}, ctx);
		return (await this.#runtime().host.root(fn, ctx, { principal: { kind: "person", person, name: "" } })) as T;
	}

	/** Every machine that comes down to `session`, with where it lives. */
	async machines(session: SessionId, ctx: Root): Promise<Seen[]> {
		const workspace = session as string as WorkspaceId;
		const { list } = await ctx.get(ThingsList, { workspace, kind: Machine.name, from: "" });
		const { rows } = await until(list, () => true, ctx);
		return rows.map((row) => ({
			machine: row.thing,
			place: row.from ?? workspace,
			name: row.name,
			kind: row.kind as string,
		}));
	}

	/** Whether the agents of `session` may work on `machine` now, by Pi's own answer. */
	async may(session: SessionId, machine: ThingId, ctx: Root): Promise<boolean> {
		const workspace = session as string as WorkspaceId;
		const asked = { workspace, thing: machine, callerKey: callerKey({ kind: "worker", session }) };
		return (await (await ctx.get(Things, {})).answerOf(asked, ctx))?.ticks.includes("work") === true;
	}

	/** Closes `machine` to `session`; answers what is to be written back one day. */
	close(session: SessionId, { machine, place }: Seen, ctx: Root): Promise<Seal> {
		const party = { kind: "agent", session } as const;
		return this.#asOwner(async (own) => {
			const { list } = await own.get(ShareList, { workspace: place, thing: machine });
			const mine = (await until(list, () => true, own)).rows.find(
				(row) => row.party.kind === "agent" && row.party.session === session && row.rowHere && row.from === null,
			);
			const share = withTicks(await own.get(Workspace, { workspace: place }), "share");
			if (share === undefined) throw new Error("Pi's owner may not share there");
			await share.setRole({ party, role: "none", thing: machine }, own);
			return { session, machine, place, had: mine?.set ?? "" };
		}, ctx);
	}

	open({ session, machine, place, had }: Seal, ctx: Root): Promise<void> {
		const party = { kind: "agent", session: session as SessionId } as const;
		const thing = machine as ThingId;
		return this.#asOwner(async (own) => {
			// One that is gone took its roles with it.
			const asked = { workspace: place as WorkspaceId, thing, callerKey: callerKeyOf({ kind: "server" }) };
			if ((await (await own.get(Things, {})).answerOf(asked, own)) === null) return;
			const share = withTicks(await own.get(Workspace, { workspace: place as WorkspaceId }), "share");
			if (share === undefined) return;
			if (had === "") await share.unsetRole({ party, thing }, own);
			else await share.setRole({ party, role: had as "editor", thing }, own);
		}, ctx);
	}

	/** What was asked in `request`, as Pi keeps it. */
	request(request: RequestId, ctx: Root) {
		return this.#asOwner(async (own) => {
			const view = withTicks(await own.get(Request, { request }), "view");
			const read = await view?.read({}, own);
			return read === undefined || read === null
				? undefined
				: { type: read.type, workspace: read.workspace as string, input: read.input, why: read.why };
		}, ctx);
	}

	/**
	 * Whether an agent of `shut` may have opened `session`: Pi doesn't say who did, but a person who opens one is noted in
	 * it, and an agent needs to be let make sessions in that place.
	 */
	async heir(session: SessionId, shut: readonly string[], ctx: Root): Promise<boolean> {
		if (shut.length === 0) return false;
		const workspace = session as string as WorkspaceId;
		const { info } = await ctx.get(Workspace, { workspace });
		const parent = info.value.parent;
		if (parent === null) return false;
		const byPerson = await this.#asOwner(async (own) => {
			const { list } = await own.get(ShareList, { workspace, thing: PLACE });
			return (await until(list, () => true, own)).rows.some(
				({ party, rowHere }) => party.kind === "person" && rowHere,
			);
		}, ctx);
		if (byPerson) return false;
		const things = await ctx.get(Things, {});
		for (const each of shut) {
			const caller = callerKey({ kind: "worker", session: each as SessionId });
			const answer = await things.answerOf({ workspace: parent, thing: parent, callerKey: caller }, ctx);
			if (answer?.ticks.includes("make") === true) return true;
		}
		return false;
	}
}
