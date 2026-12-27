// For the Inbox, when the person says whether something was important (`inbox-recall.contract.ts`).

import { contribute, type FacetHost, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import type { Hub } from "./hub.ts";
import { Recalls } from "./inbox-recall.contract.ts";
import { mailPlugin } from "./plugin.ts";
import { threadOf } from "./route.ts";

/** `running`: the hub, once it is there; it throws before. Gives what to call when anything changed. */
export function serveRecall(host: FacetHost<PiRoamPrincipal>, running: () => Hub): () => void {
	const heard = new Set<() => void>();
	contribute(host, mailPlugin.id("recall"), (self) => {
		self.contribute(Recalls, {
			id: "mail",
			one: async (person, conversation, until) => {
				const of = threadOf(conversation);
				return of === undefined ? undefined : running().recall(person, of.account, of.thread, until);
			},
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
