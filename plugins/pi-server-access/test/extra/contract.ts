// A plugin with a role for agents, which can be turned off.
import { bool, obj, plugin } from "@earendil-works/pi-roam/v1";

export const extra = plugin("test.extra");
const messages = extra.messages({ en: { more: "More", see: "See" }, es: { more: "Más", see: "Ver" } });
export const More = extra.role("more", { label: messages.message("more") });
export const Thing = extra.thing("thing", {
	version: 1,
	state: { here: bool() },
	methods: {},
	ticks: { see: { label: messages.message("see"), for: "agents", gives: ["here"], atLeast: [More] } },
	seed: { name: "Extra", input: {} },
	input: obj({}),
} as never);
