import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { PublicIcon, thingPage } from "@earendil-works/pi-roam/v1/web";
import { CodingRailRows, CodingRailSections } from "@earendil-works/pi-roam/v1/web/coding";
import { SiteKind, SiteView } from "./contract.ts";
import { messages } from "./messages.ts";
import { SITE_READ } from "./panel.tsx";
import { RAIL_SECTION, SITE_ROW } from "./rail.tsx";
import { SiteMake, SiteSettings } from "./settings.tsx";
import { SiteScreen } from "./site.tsx";

export default defineFacet((_host, self) => {
	thingPage(self, SiteKind, {
		title: messages.message("kindTitle"),
		icon: PublicIcon,
		make: { component: SiteMake },
		views: [
			{
				id: SiteView,
				title: messages.message("view"),
				area: "main",
				component: SiteScreen,
				read: SITE_READ,
				// A game goes on where it was when another tab of its pane is looked at; hidden, it rests.
				keepMounted: true,
			},
		],
		settings: { component: SiteSettings, read: SITE_READ },
	});
	self.contribute(CodingRailSections, [RAIL_SECTION]);
	self.contribute(CodingRailRows, [SITE_ROW]);
	self.contribute(Translations, messages.translations);
});
