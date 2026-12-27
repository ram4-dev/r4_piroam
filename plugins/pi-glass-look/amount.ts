import { bool, int, obj } from "@earendil-works/pi-roam/v1";
import { glassPlugin } from "./plugin.ts";

/** `through`: how much the glass lets through, from 0, firm, to 100. `eases`: it goes firm while a chat scrolls slowly. */
export type Glass = { readonly through: number; readonly eases: boolean };
const FIRST: Glass = { through: 15, eases: true };

/** What the first version had, a choice of three, as this one says it. */
export function fromChoice(old: unknown): Glass {
	if (old === "solid") return { ...FIRST, through: 0 };
	return { ...FIRST, eases: old !== "full" };
}

/** The person's glass, on all of their pages. */
export const GlassAmount = glassPlugin.preference<Glass>("amount", {
	version: 2,
	schema: obj({ through: int({ min: 0, max: 100 }), eases: bool() }),
	default: FIRST,
	migrate: fromChoice,
});
