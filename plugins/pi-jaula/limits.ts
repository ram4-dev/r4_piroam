import type { Context } from "@earendil-works/pi-roam/v1";

/** Shorter in the tests. */
export const HOUR_MS = Number(process.env.RAM4_JAULA_HOUR_MS ?? 60 * 60 * 1000);

/** One thing at a time about each `K`; the others go on. */
export class Lines<K> {
	readonly #last = new Map<K, Promise<unknown>>();

	in<T>(key: K, work: () => Promise<T>): Promise<T> {
		const turn = (this.#last.get(key) ?? Promise.resolve()).then(work, work);
		const quiet = turn.catch(() => undefined);
		this.#last.set(key, quiet);
		void quiet.then(() => {
			if (this.#last.get(key) === quiet) this.#last.delete(key);
		});
		return turn;
	}
}

/** Resolves in `ms`, or once `context` ends. It keeps no process from ending. */
export const soon = (ms: number, context?: Context) =>
	new Promise<void>((resolve) => {
		if (context?.abortSignal?.aborted === true) return resolve();
		const timer = setTimeout(resolve, ms);
		timer.unref();
		context?.abortSignal?.addEventListener(
			"abort",
			() => {
				clearTimeout(timer);
				resolve();
			},
			{ once: true },
		);
	});
