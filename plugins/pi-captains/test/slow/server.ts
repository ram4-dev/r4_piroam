import { contribute, defineFacet, obj, plugin, str } from "@earendil-works/pi-roam/v1";
import { FileSystemSyncRemote, NodeExecutionEnv } from "@earendil-works/pi-roam/v1/server";

/** What the server's own data waits for before it is taken, if anything. */
const shared = globalThis as { captainsTestSlow?: () => Promise<void> };

export default defineFacet((host) => {
	contribute(host, plugin("ram4.captains-test-slow").id("target"), (self) => {
		// The registry of Pi's own backup, by its name: it isn't in Pi's API.
		self.contribute(plugin("pi.backup").registry<unknown, unknown>("targets", { version: 1 }), {
			type: "slow",
			label: "slow",
			settings: obj({ path: str() }),
			samePlace: () => true,
			open: async (settings: { path: string }) => {
				const env = new NodeExecutionEnv({ cwd: settings.path });
				const remote = new FileSystemSyncRemote(env as never, settings.path);
				const put = remote.putBatch.bind(remote);
				remote.putBatch = async (...asked) => {
					if (String(asked[0]).startsWith("server-")) await shared.captainsTestSlow?.();
					return put(...asked);
				};
				const target = { remote, device: "test-device", deleteSession: async () => {}, close: async () => {} };
				return { kind: "open", settings, target };
			},
		});
	});
});
