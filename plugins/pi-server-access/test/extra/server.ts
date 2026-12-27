import { defineFacet } from "@earendil-works/pi-roam/v1";
import { thingServer } from "@earendil-works/pi-roam/v1/server";
import { Thing } from "./contract.ts";

type Self = { writable(value: boolean): unknown; derive(of: unknown[], fn: (all: boolean[]) => boolean): unknown };
export default defineFacet((host) => {
	const implement = ({ self }: { self: Self }) => {
		const here = self.writable(true);
		return { here: () => self.derive([here], ([value]) => value!) };
	};
	thingServer(host, Thing as never, { implement } as never);
});
