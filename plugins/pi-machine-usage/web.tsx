import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { pageHold } from "@earendil-works/pi-roam/v1/web";
import { MachinesBar } from "./bar.tsx";
import { messages } from "./messages.ts";

export default defineFacet((_host, self) => {
	pageHold(self, MachinesBar);
	self.contribute(Translations, messages.translations);
});
