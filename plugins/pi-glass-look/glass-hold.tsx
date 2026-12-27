import { usePreference } from "@earendil-works/pi-roam/v1/web/preferences";
import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from "react";
import { GlassAmount } from "./amount.ts";
import { type Step, watchFrames } from "./budget.ts";
import { placeGlass } from "./place-glass.ts";
import { preview } from "./preview.ts";

/** Who asked the system for less transparency or more contrast has none, whatever the setting says. */
const FIRM = "(prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)";
/** How much the pieces let through (`tokens.module.css`). */
const THROUGH = "--glass-through";

/** Puts the glass on the page while the plugin is on, and leaves the page as it was. */
export function GlassHold() {
	const [{ through: saved, eases }] = usePreference(GlassAmount);
	const moving = useSyncExternalStore(preview.listen, preview.now);
	const firm = useFirm();
	const [step, setStep] = useState<Step>("frost");
	const through = moving ?? saved;
	const solid = firm || through === 0;
	useEffect(() => {
		if (!eases || solid) {
			setStep("frost");
			return;
		}
		return watchFrames(setStep);
	}, [eases, solid]);
	useLayoutEffect(() => {
		const root = document.documentElement;
		if (solid) return;
		root.style.setProperty(THROUGH, String(through / 100));
		return () => {
			root.style.removeProperty(THROUGH);
			if (root.getAttribute("style") === "") root.removeAttribute("style");
		};
	}, [through, solid]);
	const worn = solid ? "solid" : step;
	useEffect(() => placeGlass(worn), [worn]);
	return null;
}

export function useFirm(): boolean {
	const [firm, setFirm] = useState(() => matchMedia(FIRM).matches);
	useEffect(() => {
		const asked = matchMedia(FIRM);
		const read = () => setFirm(asked.matches);
		read();
		asked.addEventListener("change", read);
		return () => asked.removeEventListener("change", read);
	}, []);
	return firm;
}
