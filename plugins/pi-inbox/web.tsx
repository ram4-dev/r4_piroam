import { contribute, defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { thingPage, workspacePage } from "@earendil-works/pi-roam/v1/web";
import { CodingRailSections } from "@earendil-works/pi-roam/v1/web/coding";
import { entryRenderer } from "@earendil-works/pi-roam/v1/web/transcript";
import { AskerRegistry } from "./asker.web.ts";
import { Board } from "./board.tsx";
import { AskerChat, ErrandBody } from "./chat.tsx";
import { DeskKind, DeskView } from "./contract.ts";
import { EnginePlace } from "./engine.ts";
import { ErrandEntry } from "./errand-contract.ts";
import { feedbackMessages } from "./feedback.messages.ts";
import { messages } from "./messages.ts";
import { inboxPlugin } from "./plugin.ts";
import { DeskIcon, EngineIcon, RAIL_SECTION } from "./rail.tsx";
import { inboxRoute } from "./route.ts";

export default defineFacet((host, self) => {
	thingPage(self, DeskKind, {
		title: messages.message("inbox"),
		icon: DeskIcon,
		views: [
			{
				id: DeskView,
				title: messages.message("inbox"),
				area: "main",
				component: Board,
				route: inboxRoute,
				read: [],
			},
		],
	});
	workspacePage(self, EnginePlace, { title: messages.message("sort"), icon: EngineIcon });
	entryRenderer(self, ErrandEntry, ErrandBody);
	host.serve(AskerRegistry, { compose: (table) => table[0]?.value });
	self.contribute(AskerRegistry, { title: messages.message("ask"), Chat: AskerChat });
	self.contribute(CodingRailSections, [RAIL_SECTION]);
	self.contribute(Translations, messages.translations);
	contribute(host, inboxPlugin.id("feedback-words"), (words) =>
		words.contribute(Translations, feedbackMessages.translations),
	);
});
