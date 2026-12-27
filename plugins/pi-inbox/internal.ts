// A plugin may keep a session of its own to ask a model with, as the Inbox does to sort messages: nobody writes to it.
// It is known by how its place is made, whatever plugin it is of: private, with nothing of what is above in it, and of a
// kind no person makes. The same as in GitHub PRs and Automations.

import {
	type Context,
	type Ctx,
	until,
	Workspace,
	type WorkspaceId,
	withAbortSignal,
	withTicks,
} from "@earendil-works/pi-roam/v1";

const READ_MS = 10_000;
export type Made = {
	readonly private: boolean;
	readonly showsThings: boolean;
	/** Whether people make places of its kind there. */
	readonly byPeople: boolean;
};
export const isInternal = ({ private: alone, showsThings, byPeople }: Made): boolean =>
	alone && !showsThings && !byPeople;

/** How `place` is made; `undefined`: Pi itself, or one whoever asks can't look into. */
async function madeOf(place: WorkspaceId, ctx: Ctx, within: Context): Promise<Made | undefined> {
	const info = await until((await ctx.get(Workspace, { workspace: place })).info, () => true, within);
	if (!info.present || info.parent === null) return undefined;
	// Only then is there anything else to know.
	if (!info.private || info.showsThings) return { ...info, byPeople: true };
	const above = withTicks(await ctx.get(Workspace, { workspace: info.parent }), "present");
	const makes = above === undefined ? [] : await until(above.makes, () => true, within);
	return { ...info, byPeople: makes.includes(info.kind) };
}
/** Of these places, those that are a plugin's own. One that can't be read isn't said to be. */
export async function internalOf(places: Iterable<WorkspaceId>, ctx: Ctx): Promise<ReadonlySet<WorkspaceId>> {
	const within = withAbortSignal(AbortSignal.timeout(READ_MS), ctx);
	const found = await Promise.all(
		[...new Set(places)].map(async (place) => {
			const made = await madeOf(place, ctx, within).catch(() => undefined);
			return made !== undefined && isInternal(made) ? [place] : [];
		}),
	);
	return new Set(found.flat());
}
