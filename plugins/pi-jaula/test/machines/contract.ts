import { obj, plugin } from "@earendil-works/pi-roam/v1";
import { Machine } from "@earendil-works/pi-roam/v1/environments";

const boxes = plugin("ram4.jaula-boxes");
export const Box = boxes.thing("box", { implements: Machine, version: 1, input: obj({}), ticks: {} });
export const CONNECTOR = boxes.id("connector");
export const ENVS = boxes.id("envs");
/** What a test sets, in this process: a machine that is away, or without pi-env. */
export const boxesNow = globalThis as {
	jaulaBoxes?: { away: boolean; noTerminals: boolean; path?: string; apart?: string };
};
