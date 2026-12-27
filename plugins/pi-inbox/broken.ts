// What failed to be drawn here, on this page: what agents ask, and then Pi's own button for them is back in the bar; or
// the whole section, and then Mail's and WhatsApp's entries are too.
import { useSyncExternalStore } from "react";

let broken = false;
let section = false;
const heard = new Set<() => void>();
export function requestsBroke(): void {
	broken = true;
	for (const each of heard) each();
}
const follow = (tell: () => void) => {
	heard.add(tell);
	return () => void heard.delete(tell);
};
/** The section couldn't be drawn; or it is drawn, and all is in it again. */
export function sectionBroke(is: boolean): void {
	if (section === is) return;
	section = is;
	for (const each of heard) each();
}
export const useSectionBroke = (): boolean => useSyncExternalStore(follow, () => section);
export const useRequestsBroke = (): boolean => useSyncExternalStore(follow, () => broken);
