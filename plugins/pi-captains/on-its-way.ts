// Whether a session has work on its way to it that Pi hasn't taken yet: the one place that knows. To Pi such a session is
// at rest, so whoever judges one by what Pi shows of it asks here too. `parcels.ts` carries what is kept here.

import {
	arr,
	bool,
	EpochMs,
	type IdOf,
	obj,
	oneOf,
	opt,
	type PiRoamPrincipal,
	type Self,
	SessionId,
	type Static,
	str,
} from "@earendil-works/pi-roam/v1";
import { LogbookKind } from "./contract.ts";
import { captainsPlugin } from "./plugin.ts";

export const Parcel = obj({
	/** The request's: sent twice, Pi places it once. */
	id: str(),
	to: SessionId,
	/** The name of the session it goes to. */
	name: str(),
	text: str(),
	by: oneOf("collie", "plugin"),
	whenBusy: oneOf("steer", "followUp"),
	at: EpochMs,
	/** Its collie was told that it is late. */
	late: bool(),
	/** To a collie, of what `session` got: no news any more once it reported since. */
	news: opt(obj({ session: SessionId, since: EpochMs })),
});
export type Parcel = Static<typeof Parcel>;

/** Apart from the book: an older version of the plugin leaves it be. */
export const Parcels = captainsPlugin.thingValue(LogbookKind, "parcels", {
	version: 1,
	schema: arr(Parcel),
	empty: [],
});

/** Whether something is on its way to a session, as it is at each call. */
export function onItsWay(self: Self<PiRoamPrincipal>, thing: IdOf<typeof LogbookKind>) {
	const { value } = Parcels.at(self, thing);
	return (session: SessionId): boolean => value.value.some(({ to }) => to === session);
}
