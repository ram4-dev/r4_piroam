import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { pageHold } from "@earendil-works/pi-roam/v1/web";
import { preferenceView } from "@earendil-works/pi-roam/v1/web/preferences";
import "./tokens.module.css";
import "./glass.module.css";
import "./controls.module.css";
import "./page.module.css";
import "./icons.module.css";
import { GlassAmount } from "./amount.ts";
import { GlassHold } from "./glass-hold.tsx";
import { GlassRows } from "./glass-rows.tsx";
import { messages } from "./messages.ts";

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	preferenceView(self, {
		preference: GlassAmount,
		title: messages.message("transparency"),
		group: messages.message("glass"),
		description: messages.message("transparencyLine"),
		component: GlassRows,
	});
	pageHold(self, GlassHold);
});
