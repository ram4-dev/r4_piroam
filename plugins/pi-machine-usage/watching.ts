// Whether someone can see the page: a page behind another tab measures nothing.
import { useSyncExternalStore } from "react";

const subscribe = (changed: () => void) => {
	document.addEventListener("visibilitychange", changed);
	return () => document.removeEventListener("visibilitychange", changed);
};
export const usePageVisible = () => useSyncExternalStore(subscribe, () => document.visibilityState === "visible");
