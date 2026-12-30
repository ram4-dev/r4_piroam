import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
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

/** A PATH where `/etc/machine-id` reads as a machine of its own, for whoever tells one from another by it. */
function apart(folder: string, machine: string): string {
	const at = join(folder, machine);
	mkdirSync(at, { recursive: true });
	const id = machine.replaceAll("-", "");
	writeFileSync(
		join(at, "cat"),
		`#!/bin/sh\n[ "$*" != /etc/machine-id ] || { echo ${id}; exit; }\nexec /usr/bin/cat "$@"\n`,
		{
			mode: 0o755,
		},
	);
	return `${at}:${process.env.PATH}`;
}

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
				const own = now?.apart === undefined ? now?.path : apart(now.apart, machine);
				const path = own === undefined ? [] : ["/usr/bin/env", `PATH=${own}`];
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
