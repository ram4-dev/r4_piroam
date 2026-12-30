// What a plugin that shuts sessions in plugs into: with it, a session counts on the machine that it is on. Such a plugin
// copies this file: the registry's name and version bind them. With none, nothing changes.

import type { SessionId } from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { usagePlugin } from "./plugin.ts";

/** Each session shut in works on a machine of its own, that is on one of Pi's. */
export type Cage = {
	/** The machine of Pi's that `machine`, where `session` works, is on; `undefined`: it isn't one of this plugin's. */
	on(session: SessionId, machine: MachineId): MachineId | undefined;
};

/** Contributors: whoever shuts sessions in; consumer: the count of the sessions on a machine. */
export const Cages = usagePlugin.registry<Cage, readonly Cage[]>("cages", { version: 1 });
