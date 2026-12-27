import { obj, plugin } from "@earendil-works/pi-roam/v1";

export const Hidden = plugin("ram4.test-own-place").workspace("den", {
	leaf: false,
	input: obj({}),
	showsThings: false,
});
