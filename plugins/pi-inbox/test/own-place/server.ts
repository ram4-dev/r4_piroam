import { defineFacet } from "@earendil-works/pi-roam/v1";
import { workspaceServer } from "@earendil-works/pi-roam/v1/server";
import { Hidden } from "./contract.ts";

export default defineFacet((host) => {
	workspaceServer(host, Hidden, { making: async () => ({ private: true }) });
});
