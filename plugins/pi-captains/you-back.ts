// What is behind the owner's chat, as each person has it on each device: the field live, the field still, or the color of
// each piece and nothing else.

import { oneOf, type Static } from "@earendil-works/pi-roam/v1";
import { plugin } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useState } from "react";
import { captainsPlugin } from "./plugin.ts";

const WAYS = oneOf("live", "still", "color");
export type Back = Static<typeof WAYS>;
export const BACKS: readonly Back[] = ["live", "still", "color"];
export const YouBack = plugin(captainsPlugin.name).pageSlot<Back>("you-back", {
	initial: "live",
	stored: { version: 1, schema: WAYS },
});

/** Whether the browser gives a canvas at all: some are told not to, and then what moves can't be offered. */
export function givesCanvas(): boolean {
	try {
		return document.createElement("canvas").getContext("2d") !== null;
	} catch {
		return false;
	}
}

type Battery = EventTarget & { readonly level: number; readonly charging: boolean };
const LOW = 0.2;
/** Whether the device runs on a battery with little left; where the browser doesn't tell, it isn't known and goes on. */
export function useLowBattery(): boolean {
	const [low, setLow] = useState(false);
	useEffect(() => {
		let over = false;
		let battery: Battery | undefined;
		const read = () => battery !== undefined && setLow(!battery.charging && battery.level <= LOW);
		const asked = (navigator as { getBattery?: () => Promise<Battery> }).getBattery?.();
		asked?.then(
			(found) => {
				if (over) return;
				battery = found;
				read();
				for (const change of ["levelchange", "chargingchange"]) found.addEventListener(change, read);
			},
			() => undefined,
		);
		return () => {
			over = true;
			for (const change of ["levelchange", "chargingchange"]) battery?.removeEventListener(change, read);
		};
	}, []);
	return low;
}
