import { contribute, defineFacet, type FolderPath } from "@earendil-works/pi-roam/v1";
import {
	Connection,
	connectionFetch,
	piEnvDaemons,
	RemoteExecutionEnv,
	remoteUploadsDir,
	thingServer,
} from "@earendil-works/pi-roam/v1/server";
import {
	keptTerminals,
	MachineHosts,
	machineGone,
	machineStatus,
} from "@earendil-works/pi-roam/v1/server/environments";
import { Box, boxesNow, CONNECTOR } from "./contract.ts";

export default defineFacet((host) => {
	thingServer(host, Box, {
		implement: ({ thing, self }) => ({ status: machineStatus(self, thing) }),
		deleted: (machine, ctx) => machineGone(machine, ctx),
	});
	contribute(host, CONNECTOR, (self) => {
		self.contribute(MachineHosts, {
			kind: Box.name,
			connect: async (machine, context) => {
				const now = boxesNow.jaulaBoxes;
				if (now?.away === true) throw new Error("connection refused");
				const path = now?.path === undefined ? [] : ["/usr/bin/env", `PATH=${now.path}`];
				const connection = new Connection({ command: [...path, piEnvDaemons().local!] });
				const info = await connection.info(context.abortSignal);
				const http = connectionFetch(connection);
				return {
					host: {
						env: new RemoteExecutionEnv({ connection, id: `box:${machine}`, cwd: "/" }),
						home: info.home as FolderPath,
						hidden: [],
						platform: "posix",
						uploads: remoteUploadsDir(info),
						...(now?.noTerminals === true ? {} : { terminals: keptTerminals(connection) }),
						fetch: http.fetch,
					},
					close: () => {
						http.close();
						void connection.close();
					},
				};
			},
		});
	});
});
