// What a collie took back of what it had sent: asked by the session's own process before it begins, and told to it.

import { arr, bool, method, obj, Server, Session, SessionId, type Static, str } from "@earendil-works/pi-roam/v1";
import { captainsPlugin } from "./plugin.ts";

/** On the server, for the worker of a session: the messages of logbook `thing` it is not to work on, by Pi's ids. */
export const Recalled = captainsPlugin.remote("recalled", {
	version: 1,
	params: { thing: str({ min: 1, max: 200 }) },
	hostAddress: () => Server(),
	admission: obj({ session: SessionId }),
	methods: { ids: method(obj({}), arr(str())) },
});

/**
 * How one taken back is by now, out of the session's queue if it was there. `runs`: the run under way began with it.
 * `worked`: the session has said or done something since it had it.
 */
export const Recall = obj({ id: str(), runs: bool(), worked: bool() });
export type Recall = Static<typeof Recall>;
/** On a session's worker, which alone knows; for the server. */
export const RecallDesk = captainsPlugin.remote("recall-desk", {
	version: 1,
	params: { session: SessionId },
	hostAddress: ({ session }) => Session({ session }),
	admission: obj({}),
	methods: { takeBack: method(obj({ ids: arr(str()) }), arr(Recall)) },
});
