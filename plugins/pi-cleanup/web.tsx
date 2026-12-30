import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { thingPage } from "@earendil-works/pi-roam/v1/web";
import { Board } from "./board.tsx";
import { DeskKind, DeskView } from "./contract.ts";
import { DeskIcon } from "./icon.tsx";
import { messages } from "./messages.ts";

export default defineFacet((_host, self) => {
	thingPage(self, DeskKind, {
		title: messages.message("title"),
		icon: DeskIcon,
		views: [{ id: DeskView, title: messages.message("title"), area: "main", component: Board, read: [] }],
	});
	self.contribute(Translations, messages.translations);
});
