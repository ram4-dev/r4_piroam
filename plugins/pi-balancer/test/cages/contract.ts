import { obj, plugin } from "@earendil-works/pi-roam/v1";
import { Machine } from "@earendil-works/pi-roam/v1/environments";

const testCages = plugin("ram4.test-cages");
export const TestCage = testCages.thing("cage", { implements: Machine, version: 1, input: obj({}), ticks: {} });
export const HOSTS = testCages.id("hosts");
export const ENVS = testCages.id("envs");

/** What the test's process and the plugin's server, in it, share: the machine each cage is on, by id; and its home. */
export const cages = globalThis as { testCages?: { home: string; on: Map<string, string> } };
