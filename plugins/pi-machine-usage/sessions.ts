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

/** One page of them: more at work at once than any Pi has. */
export async function workingOn(
	workspace: WorkspaceId,
	machine: MachineId,
	ctx: Ctx<PiRoamPrincipal>,
	principal: PiRoamPrincipal,
	cages: readonly Cage[] = [],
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
		rows.map(({ row }) => worksOn(sessionOf(row as WorkspaceId), machine, ctx, principal, cages).catch(() => false)),
	);
	ctx.abortSignal?.throwIfAborted();
	return there.filter(Boolean).length;
}

/** What each last failed with: told once, not at each count. */
const failed = new Map<Cage, string>();
/** The machine one says; one that fails holds up nobody: the session counts where it says it works. */
function saidBy(cage: Cage, session: SessionId, machine: MachineId, ctx: Ctx<PiRoamPrincipal>): MachineId | undefined {
	try {
		const on = cage.on(session, machine);
		failed.delete(cage);
		return on ?? undefined;
	} catch (error) {
		const why = error instanceof Error ? error.message : String(error);
		if (failed.get(cage) !== why) reportError("machine usage: where a session is shut in was not told", error, ctx);
		failed.set(cage, why);
		return undefined;
	}
}

async function worksOn(
	session: SessionId,
	machine: MachineId,
	ctx: Ctx<PiRoamPrincipal>,
	principal: PiRoamPrincipal,
	cages: readonly Cage[],
) {
	const access = await ctx.get(SessionAccess, { session, callerKey: callerKey(principal) });
	try {
		const answer = await until(access.answer, (value) => value !== undefined, ctx);
		if (answer === null) return false;
		const agent = await ctx.get(AgentKind.contract, { workspace: session, thing: answer.agentThing });
		try {
			const at = agent.location.value?.machine;
			return (
				at === machine || (at !== undefined && cages.some((cage) => saidBy(cage, session, at, ctx) === machine))
			);
		} finally {
			agent.release();
		}
	} finally {
		access.release();
	}
}
