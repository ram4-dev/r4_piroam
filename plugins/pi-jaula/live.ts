// Every session of this Pi that isn't archived, on whatever machine.

import { PI_WORKSPACE, SelectionList, type SessionId, sessionOf, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { jaulaPlugin } from "./plugin.ts";
import type { Root } from "./roles.ts";

export const LiveSessions = jaulaPlugin.selection("live-sessions", {
	kinds: [SessionWorkspace],
	depth: "everything",
	sort: [],
});

export async function liveSessions(ctx: Root): Promise<SessionId[]> {
	const screen = jaulaPlugin.id("outside");
	const all = await ctx.get(SelectionList, { screen, selection: LiveSessions.name, workspace: PI_WORKSPACE });
	// A list has a window only while it is followed.
	const followed = await all.list.watch(ctx);
	followed.start(async () => {});
	try {
		while (all.list.value.moreAfter) await all.more(ctx);
		return all.list.value.rows.map(({ row }) => sessionOf(row as WorkspaceId));
	} finally {
		await followed.stop();
		all.release();
	}
}
