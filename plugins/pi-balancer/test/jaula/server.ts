import { contribute, defineFacet } from "@earendil-works/pi-roam/v1";
import { NodeExecutionEnv, thingServer } from "@earendil-works/pi-roam/v1/server";
import { MachineHosts, machineGone, machineStatus } from "@earendil-works/pi-roam/v1/server/environments";
import { type CageNow, cages, HOSTS, TestCage } from "./contract.ts";

export default defineFacet((host) => {
	thingServer(host, TestCage, {
		implement: ({ thing, self }) => {
			const now = self.writable<CageNow>({
				...{ on: "", machine: cages.testCages!.on.get(thing) as CageNow["machine"], folder: "", closed: [] },
			});
			return { status: machineStatus(self, thing), now: () => self.derive([now], ([value]) => value) };
		},
		deleted: (cage, ctx) => machineGone(cage, ctx),
	});
	contribute(host, HOSTS, (self) => {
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
