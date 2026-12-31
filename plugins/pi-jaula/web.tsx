import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { LockIcon, requestForm, thingPage } from "@earendil-works/pi-roam/v1/web";
import { composerPart } from "@earendil-works/pi-roam/v1/web/transcript";
import { CageSettings } from "./cage-page.tsx";
import { Cage, Jaula, Opening } from "./contract.ts";
import { messages } from "./messages.ts";
import { OpeningForm, OpeningLine } from "./opening.tsx";
import { OutPart } from "./out.tsx";
import { jaulaPlugin } from "./plugin.ts";
import { JaulaSettings } from "./settings.tsx";

export default defineFacet((_host, self) => {
	thingPage(self, Jaula, {
		title: messages.message("title"),
		icon: LockIcon,
		views: [],
		configuration: true,
		settings: { component: JaulaSettings },
	});
	thingPage(self, Cage, {
		title: messages.message("cageTitle"),
		icon: LockIcon,
		views: [],
		configuration: true,
		settings: { component: CageSettings },
	});
	requestForm(self, Opening, OpeningForm, { icon: LockIcon, description: OpeningLine });
	composerPart(self, { slot: "below", part: jaulaPlugin.id("out"), component: OutPart });
	self.contribute(Translations, messages.translations);
});
