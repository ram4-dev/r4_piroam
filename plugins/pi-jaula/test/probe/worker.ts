// A program, a request and the uploads folder, as the harnesses, mcp.json's servers and image tools ask Pi for them.
import { contribute, defineFacet, obj, plugin, str } from "@earendil-works/pi-roam/v1";
import { defineExtension, defineTool, WorkerRuntime } from "@earendil-works/pi-roam/v1/worker";
import { MachineFetches, MachineProcesses, MachineUploads } from "@earendil-works/pi-roam/v1/worker/environments";
import { HarnessPlugins } from "@earendil-works/pi-roam/v1/worker/harness";

const probe = plugin("ram4.jaula-probe");

export default defineFacet((host) => {
	contribute(host, probe.id("tools"), (self) => {
		const [processes, fetches, uploads] = [
			self.registry(MachineProcesses),
			self.registry(MachineFetches),
			self.registry(MachineUploads),
		];
		void self.registry(WorkerRuntime);
		self.contribute(HarnessPlugins, [
			defineExtension({
				name: probe.id("tools"),
				tools: [
					defineTool({
						name: "probe",
						description: "Reaches the machine as plugins do.",
						parameters: obj({ way: str(), what: str() }),
						execute: async ({ way, what }, api, context) => {
							const env = api.env!;
							let said = "";
							const text = new TextDecoder();
							const hear = (bytes: Uint8Array) => {
								said += text.decode(bytes);
							};
							if (way === "process") {
								const argv = ["/bin/sh", "-c", what];
								const program = await processes.value.start(
									env,
									{ argv, onStdout: hear, onStderr: hear },
									context,
								);
								said += ` → ${await program.exited}`;
							} else if (way === "fetch") {
								said = await fetches.value
									.fetch(
										env,
										context,
									)(what)
									.then(
										async (answer) => `${answer.status} ${await answer.text()}`,
										(error) => `NO ${error}`,
									);
							} else said = await uploads.value.folder(env, context);
							return { output: [{ type: "text", text: said }] };
						},
					}),
				],
			}),
		]);
	});
});
