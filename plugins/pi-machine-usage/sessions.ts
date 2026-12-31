// How many sessions work on a machine now, of those who asks sees: asked as them, so nobody learns of another's.
import {
	attention,
	type Ctx,
	type PiRoamPrincipal,
	reportError,
	SelectionList,
	type SessionId,
	sessionOf,
	until,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { callerKey, SessionAccess } from "@earendil-works/pi-roam/v1/server";
import { AgentKind, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import type { Cage } from "./contract.server.ts";
import { usagePlugin } from "./plugin.ts";

export const Working = usagePlugin.selection("working", {
	kinds: [SessionWorkspace],
	depth: "everything",
	where: attention("working"),
	sort: [],
});

/** Who shuts sessions in, and the machines that whoever asks knows. */
export type Shut = { readonly cages: readonly Cage[]; readonly machines: readonly MachineId[] };

/** One page of them: more at work at once than any Pi has. */
export async function workingOn(
	workspace: WorkspaceId,
	machine: MachineId,
	ctx: Ctx<PiRoamPrincipal>,
	principal: PiRoamPrincipal,
	shut: Shut = { cages: [], machines: [] },
): Promise<number> {
	const list = await ctx.get(SelectionList, {
		screen: usagePlugin.id("count"),
		selection: Working.name,
		workspace,
	});
	const watch = await list.list.watch(ctx);
	const { rows } = watch.value;
	await watch.stop();
	list.release();
	const there = await Promise.all(
		rows.map(({ row }) => worksOn(sessionOf(row as WorkspaceId), machine, ctx, principal, shut).catch(() => false)),
	);
	ctx.abortSignal?.throwIfAborted();
	return there.filter(Boolean).length;
}

/** When each last didn't tell: noted once, and again only after it did well for a while. */
const failed = new Map<Cage, number>();
const WELL_MS = 10 * 60_000;
/** The machine one says; one that fails, or says one that isn't here, holds up nobody: that session counts where it is. */
function saidBy(
	{ cages, machines }: Shut,
	session: SessionId,
	machine: MachineId,
	ctx: Ctx<PiRoamPrincipal>,
): MachineId | undefined {
	for (const cage of cages)
		try {
			const on = cage.on(session, machine);
			if (on == null) continue;
			if (!machines.includes(on)) throw new Error("what it says is no machine here");
			return on;
		} catch (error) {
			const now = Date.now();
			if (now - (failed.get(cage) ?? 0) > WELL_MS)
				reportError("machine usage: where a session is shut in was not told", error, ctx);
			failed.set(cage, now);
		}
	return undefined;
}

async function worksOn(
	session: SessionId,
	machine: MachineId,
	ctx: Ctx<PiRoamPrincipal>,
	principal: PiRoamPrincipal,
	shut: Shut,
) {
	const access = await ctx.get(SessionAccess, { session, callerKey: callerKey(principal) });
	try {
		const answer = await until(access.answer, (value) => value !== undefined, ctx);
		if (answer === null) return false;
		const agent = await ctx.get(AgentKind.contract, { workspace: session, thing: answer.agentThing });
		try {
			const at = agent.location.value?.machine;
			return at === machine || (at !== undefined && saidBy(shut, session, at, ctx) === machine);
		} finally {
			agent.release();
		}
	} finally {
		access.release();
	}
}
