// What tests put in place of the world: only code already inside the server's process can.

import type { Provider } from "@earendil-works/pi-roam/v1/server";
import type { Limits, Step } from "./network.ts";

export type World = {
	/** Answers in place of the network, once an address was found public. */
	readonly ask?: (url: URL, limits: Limits, signal: AbortSignal) => Promise<Step>;
	/** In place of the DNS, for the real way out. */
	readonly lookup?: (name: string, options: { readonly all: true }) => Promise<{ address: string; family: number }[]>;
	readonly provider?: Provider;
	/** How long the session's own waits for a model. */
	readonly engineWait?: number;
	/** How much of the disk is free, in bytes. */
	readonly free?: () => number;
	readonly now?: () => number;
	/** How often it looks at the clock, and how long after starting. */
	readonly pace?: { readonly first: number; readonly every: number };
	/** Hears what went wrong, whole: outside tests only the word for it is kept. */
	readonly heard?: (error: unknown) => void;
};
const TEST = Symbol.for("ram4.feed.test-world");
export const world = (): World => ((globalThis as Record<symbol, unknown>)[TEST] as World | undefined) ?? {};
export const setWorld = (to: World | undefined): void => {
	(globalThis as Record<symbol, unknown>)[TEST] = to;
};
export const now = (): number => world().now?.() ?? Date.now();
