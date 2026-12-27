// For the Inbox, when the person says whether something was important (`inbox-recall.contract.ts`).

import { contribute, type FacetHost, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import type { Hub } from "./hub.ts";
import { Recalls } from "./inbox-recall.contract.ts";
import { whatsappPlugin } from "./plugin.ts";

/** `running`: the hub, once it is there; it throws before. Gives what to call when anything changed. */
export function serveRecall(host: FacetHost<PiRoamPrincipal>, running: () => Hub): () => void {
	const heard = new Set<() => void>();
	contribute(host, whatsappPlugin.id("recall"), (self) => {
		self.contribute(Recalls, {
			id: "whatsapp",
			one: async (person, conversation, until) => running().line(person).copy.recall(conversation, until),
			standing: async (person, kept) => running().keptOf(person, kept),
			watch: (told: () => void) => {
				heard.add(told);
				return () => void heard.delete(told);
			},
		});
	});
	return () => {
		for (const told of heard) told();
	};
}
