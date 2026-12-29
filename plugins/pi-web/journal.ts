// The journal of `copy.ts` in this browser: a database of Pi's own page, that no site reads. An opening that goes on
// holds a lock with its name, so that what is left by one that ended is told from what another tab is at.
import type { Entry, Journal } from "./copy.ts";

const NAME = "ram4.web";
const ENTRIES = "entries";
const LOCK = "ram4.web:";

const done = <T>(request: IDBRequest<T>) =>
	new Promise<T>((resolve, reject) => {
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error);
	});
let opened: Promise<IDBDatabase> | undefined;
function database(): Promise<IDBDatabase> {
	opened ??= (async () => {
		const request = indexedDB.open(NAME, 1);
		request.onupgradeneeded = () =>
			request.result.createObjectStore(ENTRIES, { keyPath: ["whose", "by"] }).createIndex("whose", "whose");
		return done(request);
	})();
	// It may be let another time.
	opened.catch(() => {
		opened = undefined;
	});
	return opened;
}
/** `work` in one transaction, that is on the disk once this ends. */
async function within<T>(mode: IDBTransactionMode, work: (entries: IDBObjectStore) => Promise<T>): Promise<T> {
	const transaction = (await database()).transaction(ENTRIES, mode, { durability: "strict" });
	const ended = new Promise<void>((resolve, reject) => {
		transaction.oncomplete = () => resolve();
		transaction.onabort = () => reject(transaction.error);
	});
	const result = await work(transaction.objectStore(ENTRIES));
	await ended;
	return result;
}

/** `whose`: the person and the site. */
export const journalOf = (whose: string): Journal => ({
	all: () => within("readonly", (entries) => done<Entry[]>(entries.index("whose").getAll(whose))),
	put: (entry) =>
		within("readwrite", async (entries) => {
			await done(entries.put({ whose, ...entry }));
		}),
	drop: ({ by, seq }) =>
		within("readwrite", async (entries) => {
			const now = await done<Entry | undefined>(entries.get([whose, by]));
			if (now?.seq === seq) await done(entries.delete([whose, by]));
		}),
	live: async () => {
		const { held = [] } = (await navigator.locks?.query()) ?? {};
		return new Set(
			held.map(({ name = "" }) => name).flatMap((name) => (name.startsWith(LOCK) ? [name.slice(LOCK.length)] : [])),
		);
	},
});

/** Says that opening `by` goes on, until it is told that it ended or its page is gone. */
export async function goesOn(by: string): Promise<() => void> {
	if (navigator.locks === undefined) return () => undefined;
	return new Promise((begun) => {
		void navigator.locks.request(`${LOCK}${by}`, () => new Promise<void>((end) => begun(() => end())));
	});
}
