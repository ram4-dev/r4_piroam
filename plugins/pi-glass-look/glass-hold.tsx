import { usePreference } from "@earendil-works/pi-roam/v1/web/preferences";
import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from "react";
import { GlassAmount } from "./amount.ts";
import { type Step, watchFrames } from "./budget.ts";
import { canBend, placeGlass } from "./place-glass.ts";
import { preview } from "./preview.ts";

/** Who asked the system for less transparency or more contrast has none, whatever the setting says. */
const FIRM = "(prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)";
/** How much the pieces let through (`tokens.module.css`). */
const THROUGH = "--glass-through";
/** There the lens gives light too (`pieces.module.css`). */
const STRONG = "data-glass-strong";
/** The lens is drawn for one transparency: a moving slider draws it when it rests. */
const RESTS = 150;

/** Puts the glass on the page while the plugin is on, and leaves the page as it was. */
export function GlassHold() {
	const [{ through: saved, eases }] = usePreference(GlassAmount);
	const moving = useSyncExternalStore(preview.listen, preview.now);
	const firm = useFirm();
	const [step, setStep] = useState<Step>("lens");
	const through = moving ?? saved;
	const solid = firm || through === 0;
	useEffect(() => {
		if (!eases || solid) {
			setStep("lens");
			return;
		}
		return watchFrames(canBend(), setStep);
	}, [eases, solid]);
	useLayoutEffect(() => {
		const root = document.documentElement;
		if (solid) return;
		root.style.setProperty(THROUGH, String(through / 100));
		root.toggleAttribute(STRONG, through > 40);
		return () => {
			root.removeAttribute(STRONG);
			root.style.removeProperty(THROUGH);
			if (root.getAttribute("style") === "") root.removeAttribute("style");
		};
	}, [through, solid]);
	const drawn = useRested(canBend() ? through : 0);
	const worn = solid ? "solid" : step;
	// biome-ignore lint/correctness/useExhaustiveDependencies: the lens is drawn again for another transparency.
	useEffect(() => placeGlass(worn), [worn, drawn]);
	return null;
}

/** `value` once it has stayed the same for a moment. */
function useRested(value: number): number {
	const [rested, setRested] = useState(value);
	useEffect(() => {
		const rest = setTimeout(() => setRested(value), RESTS);
		return () => clearTimeout(rest);
	}, [value]);
	return rested;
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
