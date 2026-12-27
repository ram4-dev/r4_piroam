// For the Inbox, when the person says whether something was important (`inbox-recall.contract.ts`).

import { contribute, type FacetHost, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import type { Hub } from "./hub.ts";
import { Recalls } from "./inbox-recall.contract.ts";
import { whatsappPlugin } from "./plugin.ts";

/** `running`: the hub, once it is there; it throws before. */
export function serveRecall(host: FacetHost<PiRoamPrincipal>, running: () => Hub): void {
	contribute(host, whatsappPlugin.id("recall"), (self) => {
		self.contribute(Recalls, {
			id: "whatsapp",
			one: async (person, conversation, until) => running().line(person).copy.recall(conversation, until),
			out: async (person) => ({ conversations: running().line(person).copy.silenced(), who: [] }),
		});
	});
}
