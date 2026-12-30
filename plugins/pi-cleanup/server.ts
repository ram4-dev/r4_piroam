import { contribute, defineFacet, invalid, reportError } from "@earendil-works/pi-roam/v1";
import { admitOwner, ServerRuntime, serveSelections, thingServer } from "@earendil-works/pi-roam/v1/server";
import { MachineConnections } from "@earendil-works/pi-roam/v1/server/environments";
import { DeskKind, Folders } from "./contract.ts";
import { askGithub } from "./github.ts";
import { AllDefaults, Keeper, LiveSessions } from "./keeper.ts";
import { over } from "./limits.ts";
import { cleanupPlugin } from "./plugin.ts";
import { serveStore } from "./store.ts";

export default defineFacet((host) => {
	serveStore(host);
	serveSelections(host, [LiveSessions, AllDefaults]);
	let ours: Keeper | undefined;
	const keeper = (): Keeper => {
		if (ours === undefined) throw invalid("args", "cleanup: still starting");
		return ours;
	};

	contribute(host, cleanupPlugin.id("keeper"), (self) => {
		const runtime = self.registry(ServerRuntime);
		const machines = self.registry(MachineConnections);
		const mine = new Keeper({ runtime: () => runtime.value, machines: () => machines.value, ask: askGithub });
		ours = mine;
		self.on(machines, () => mine.poke());
		self.onLive((ctx) => {
			// Its own: Pi's start waits for nobody's folder.
			void runtime.value.host
				.root((root) => mine.run(root), ctx)
				.catch((error) => {
					if (!over(ctx)) reportError("cleanup: the sessions' folders are not followed", error, ctx);
				});
			return Promise.resolve();
		});
	});

	thingServer(host, DeskKind, {
		implement: ({ self }) => {
			const here = self.writable(true);
			return { here: () => self.derive([here], ([value]) => value) };
		},
	});

	host.serve(
		Folders,
		(_params, _principal, _admitted, self) => {
			const view = self.writable(keeper().view);
			self.onLive((ctx) => {
				const stop = keeper().listen(() => view.set(keeper().view));
				view.set(keeper().view);
				// Whoever opens it sees it worked out by what Pi knows then.
				keeper().poke();
				ctx.abortSignal?.addEventListener("abort", stop, { once: true });
				return Promise.resolve();
			});
			return {
				view: self.derive([view], ([value]) => value),
				again: async () => {
					keeper().again();
					return null;
				},
			};
		},
		{ admit: admitOwner },
	);
});
