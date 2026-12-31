import { contribute, defineFacet } from "@earendil-works/pi-roam/v1";
import {
	Connection,
	connectionFetch,
	openProcess,
	piEnvDaemons,
	RemoteExecutionEnv,
	remoteUploadsDir,
} from "@earendil-works/pi-roam/v1/worker";
import { MachineEnvs } from "@earendil-works/pi-roam/v1/worker/environments";
import { thingHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { Box, ENVS } from "./contract.ts";

export default defineFacet((host, self) => {
	thingHarness(self, Box);
	contribute(host, ENVS, (part) => {
		const opened = part.open(
			async () => new Connection({ command: [piEnvDaemons().local!] }),
			(connection) => void connection.close(),
		);
		part.contribute(MachineEnvs, [
			{
				kind: Box.name,
				env: async (machine, _workspace, { folder }) =>
					new RemoteExecutionEnv({ connection: opened.value, id: `box:${machine}`, cwd: folder }),
				process: (_machine, _workspace, { folder }, options) =>
					openProcess(opened.value, { ...options, cwd: folder }),
				fetch: (_machine, _workspace, input, init) => connectionFetch(opened.value).fetch(input, init),
				uploads: async () => remoteUploadsDir(await opened.value.info()),
			},
		]);
	});
});
