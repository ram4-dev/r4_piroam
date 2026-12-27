// For the Inbox, when the person says whether something was important (`inbox-recall.contract.ts`).

import { contribute, type FacetHost, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import type { Hub } from "./hub.ts";
import { Recalls } from "./inbox-recall.contract.ts";
import { mailPlugin } from "./plugin.ts";
import { threadOf } from "./route.ts";

/** `running`: the hub, once it is there; it throws before. */
export function serveRecall(host: FacetHost<PiRoamPrincipal>, running: () => Hub): void {
	contribute(host, mailPlugin.id("recall"), (self) => {
		self.contribute(Recalls, {
			id: "mail",
			one: async (person, conversation, until) => {
				const of = threadOf(conversation);
				return of === undefined ? undefined : running().recall(person, of.account, of.thread, until);
			},
			out: async (person) => ({ conversations: [], who: running().silenced(person) }),
		});
	});
}
