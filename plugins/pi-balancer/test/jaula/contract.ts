// The Jaula's cage as its own `contract.ts` has it, but for what these tests don't use: more than who reads it copies.
import { arr, int, obj, plugin, type Static, str, viewer } from "@earendil-works/pi-roam/v1";
import { Machine, MachineId } from "@earendil-works/pi-roam/v1/environments";

const jaula = plugin("ram4.jaula");
export const messages = jaula.messages({ en: { see: "See" } });
const CageNow = obj({ on: str(), machine: MachineId, folder: str(), closed: arr(int()) });
export type CageNow = Static<typeof CageNow>;
export const TestCage = jaula.thing("cage", {
	implements: Machine,
	version: 1,
	state: { now: CageNow },
	methods: {},
	ticks: { see: { label: messages.message("see"), for: "people", gives: ["now"], atLeast: viewer } },
	input: obj({}),
});
export const HOSTS = jaula.id("hosts");
export const ENVS = jaula.id("envs");

/** What the test's process and the plugin's server, in it, share: the machine each cage is on, by id; and its home. */
export const cages = globalThis as { testCages?: { home: string; on: Map<string, string> } };
