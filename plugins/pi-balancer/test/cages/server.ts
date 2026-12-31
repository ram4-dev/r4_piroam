import { contribute, defineFacet, plugin } from "@earendil-works/pi-roam/v1";
import { NodeExecutionEnv, thingServer } from "@earendil-works/pi-roam/v1/server";
import { MachineHosts, machineGone, machineStatus } from "@earendil-works/pi-roam/v1/server/environments";
import { cages, HOSTS, TestCage } from "./contract.ts";

type Cage = { on(session: string, machine: string): string | undefined };
/** The registries of Balancer and Machine usage, as whoever plugs into them copies them. */
const [Balancer, Usage] = ["ram4.balancer", "ram4.machine-usage"].map((name) =>
	plugin(name).registry<Cage, readonly Cage[]>("cages", { version: 1 }),
);

export default defineFacet((host) => {
	thingServer(host, TestCage, {
		implement: ({ thing, self }) => ({ status: machineStatus(self, thing) }),
		deleted: (cage, ctx) => machineGone(cage, ctx),
	});
	contribute(host, HOSTS, (self) => {
		for (const registry of [Balancer!, Usage!])
			self.contribute(registry, {
				on: (_session, machine) => {
					const on = cages.testCages?.on.get(machine);
					if (on === "fails") throw new Error("this cage fails");
					return on;
				},
			});
		self.contribute(MachineHosts, {
			kind: TestCage.name,
			connect: async () => {
				const { home } = cages.testCages!;
				return {
					host: {
						env: new NodeExecutionEnv({ cwd: "/" }),
						home: home as never,
						hidden: [],
						platform: "posix",
						uploads: `${home}/uploads`,
						fetch: (input, init) => fetch(input, init),
					},
					close: () => {},
				};
			},
		});
	});
});
