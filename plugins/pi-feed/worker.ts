// What an agent gets to set up its person's feed: only the main one of a session that person made, or their collie's.
// The server says whose it is and asks again at each call (server.ts). No post comes this way.

import { defineFacet, type IdOf } from "@earendil-works/pi-roam/v1";
import { inputAuthor } from "@earendil-works/pi-roam/v1/harness";
import { hook, ToolTask } from "@earendil-works/pi-roam/v1/worker";
import { againWhen, thingHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { DeskKind } from "./contract.ts";
import { serveAsking } from "./engine.worker.ts";
import { ACTS, feedTools } from "./tools.ts";

/** So many entries back is who wrote last looked for. */
const BACK = 200;

export default defineFacet((host, self) => {
	serveAsking(host, self);
	thingHarness(self, DeskKind, (things) => {
		const held = things.at(-1);
		const whose = held?.ref.whose;
		if (held === undefined || whose === undefined) return {};
		const again = againWhen([whose], (person) => person);
		if (whose.value === "") return { again };
		const desk = held.thing as IdOf<typeof DeskKind>;
		return {
			again,
			description: "Your person's Feed, posts picked for their projects: set it up when they ask.",
			tools: feedTools(desk),
			hooks: [
				hook(ToolTask, {
					// In a session others write in too, only what its own person asked.
					beforeTool: async ({ name }, api, context) => {
						if (!ACTS.has(name)) return undefined;
						const page = await api.entries({ order: "descending" }, BACK, undefined, context);
						for (const entry of page.items) {
							const author = inputAuthor(entry);
							if (author?.kind !== "person") continue;
							return author.person === whose.value
								? undefined
								: { block: "Only the person this feed is of can ask for that." };
						}
						return undefined;
					},
				}),
			],
		};
	});
});
