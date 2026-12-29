// What Radius is to the bridge, on this machine: `globalThis.webCarrier` says where a port is reached.
import { contribute, defineFacet, plugin } from "@earendil-works/pi-roam/v1";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import type { Forward, ForwardId } from "@earendil-works/pi-roam/v1/ports";
import { type ForwardCarrier, ForwardCarriers } from "@earendil-works/pi-roam/v1/server/ports";

export type Carrier = { readonly open: Map<string, Forward>; address: (port: number) => string; ready: boolean };
const shared = globalThis as unknown as { webCarrier?: Carrier };
const mine = plugin("ram4.web-test-carrier");
let last = 0;

export default defineFacet((host) => {
	contribute(host, mine.id("carrier"), (self) => {
		const carrier = (): Carrier => shared.webCarrier!;
		const now = () => ({
			status: { kind: carrier().ready ? ("ready" as const) : ("none" as const) },
			forwards: [...carrier().open.values()],
		});
		const all: ForwardCarrier = {
			kind: ThisDevice.name,
			follow: async () => ({ value: now(), detach: () => {} }),
			read: async () => now(),
			open: async (_machine, { port, name = "", public: isPublic = false, opened }) => {
				last += 1;
				const forward = `test${last}` as ForwardId;
				const made = {
					forward,
					port,
					name,
					public: isPublic,
					opened,
					url: null,
					publicUrl: carrier().address(port),
				};
				carrier().open.set(forward, made);
				return made;
			},
			setPublic: async (_machine, { forward }) => carrier().open.get(forward)!,
			close: async (_machine, forward) => void carrier().open.delete(forward),
		};
		self.contribute(ForwardCarriers, [all]);
	});
});
