import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { thingPage, workspacePage } from "@earendil-works/pi-roam/v1/web";
import { CodingRailSections } from "@earendil-works/pi-roam/v1/web/coding";
import { Board } from "./board.tsx";
import { DeskKind, DeskView } from "./contract.ts";
import { EnginePlace } from "./engine.ts";
import { EngineIcon, FeedIcon } from "./feed-icon.tsx";
import { messages } from "./messages.ts";
import { RAIL_SECTION } from "./rail.tsx";
import { feedRoute } from "./route.ts";

export default defineFacet((_host, self) => {
	thingPage(self, DeskKind, {
		title: messages.message("feed"),
		icon: FeedIcon,
		views: [
			{
				id: DeskView,
				title: messages.message("feed"),
				area: "main",
				component: Board,
				route: feedRoute,
				read: ["mine"],
			},
		],
	});
	workspacePage(self, EnginePlace, { title: messages.message("engine"), icon: EngineIcon });
	self.contribute(CodingRailSections, [RAIL_SECTION]);
	self.contribute(Translations, messages.translations);
});
