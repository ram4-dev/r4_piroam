// Stands in for a balancer that counts who is shut in: hands the test what was contributed to its `cages`.
import { contribute, defineFacet, plugin, type SessionId } from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";

type Cage = { on(session: SessionId, machine: MachineId): MachineId | undefined };
const Cages = plugin("ram4.balancer").registry<Cage, readonly Cage[]>("cages", { version: 1 });
export const counted = globalThis as { jaulaCounted?: () => readonly Cage[] };

export default defineFacet((host) => {
	host.serve(Cages, { compose: (table) => table.map(({ value }) => value) });
	contribute(host, plugin("ram4.balancer").id("count"), (part) => {
		const cages = part.registry(Cages);
		counted.jaulaCounted = () => cages.value ?? [];
	});
});
