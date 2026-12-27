// What the Feed asks of whoever has collies, to know its person's from any other session: a registry it owns, bound by
// name and version. Without that plugin nobody reads the contribution.

import { type Ctx, type PiRoamPrincipal, plugin, type SessionId, type WorkspaceId } from "@earendil-works/pi-roam/v1";

export type FeedCaptain = {
	/** The collie's own session at `place`; `null`: it is no collie's, or it has none yet. */
	captainAt(place: WorkspaceId, root: Ctx<PiRoamPrincipal>): Promise<{ readonly captain: SessionId } | null>;
};
export const FeedCaptains = plugin("ram4.feed").registry<FeedCaptain, FeedCaptain | undefined>("captains", {
	version: 1,
});
