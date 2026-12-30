// The Jaula plugin (`ram4.jaula`) shuts a session in: the session then works on a machine of its own kind, its cage, that
// is on one of Pi's. What is needed of its contract, copied from its `contract.ts` (`Cage`): bound by name and version.
// Without that plugin no session has one. Balancer and Machine usage have this same file (`test/cage.test.ts`).

import {
	type Ctx,
	idOf,
	obj,
	type PiRoamPrincipal,
	plugin,
	type SessionId,
	ThingsList,
	until,
	viewer,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { Machine, MachineId } from "@earendil-works/pi-roam/v1/environments";

const jaula = plugin("ram4.jaula");
export const Cage = jaula.thing("cage", {
	implements: Machine,
	version: 1,
	/** The machine it is on; `?` before it is known. */
	state: { now: obj({ machine: MachineId }) },
	methods: {},
	ticks: {
		see: {
			label: jaula.messages({ en: { see: "See it" } }).message("see"),
			for: "people",
			gives: ["now"],
			atLeast: viewer,
		},
	},
	input: obj({}),
});

/**
 * The machine of Pi's that `session` works on, when it says it is `machine`: another only for a cage. Asked as whoever
 * asks: one who may not see the session's machines is told the same `machine`.
 */
export async function machineUnder(
	session: SessionId,
	machine: MachineId,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<MachineId> {
	const { list } = await ctx.get(ThingsList, { workspace: session, kind: Cage.name, from: "here" });
	const { rows } = await until(list, () => true, ctx);
	const row = rows.find((each) => (each.thing as string) === machine);
	const thing = row === undefined ? undefined : idOf(Cage, row);
	if (thing === undefined) return machine;
	const seen = withTicks(await ctx.get(Cage.contract, { workspace: session, thing }), "see");
	if (seen === undefined) return machine;
	const { machine: under } = await until(seen.now, () => true, ctx);
	return under === "?" ? machine : under;
}
