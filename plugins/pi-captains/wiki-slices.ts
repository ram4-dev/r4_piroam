// Work on all the pages on the server's own thread, which every session of this Pi waits for: done a little at a time.

/** The longest it goes on without letting others have the thread. */
export const SLICE_MS = 10;

const others = () => new Promise<void>((go) => setImmediate(go));

/** Runs `work`, which yields where it can be left, and lets others go on in between. */
export async function inSlices<T>(work: Generator<undefined, T>): Promise<T> {
	for (let began = performance.now(); ; ) {
		const { done, value } = work.next();
		if (done) return value;
		if (performance.now() - began < SLICE_MS) continue;
		await others();
		began = performance.now();
	}
}
