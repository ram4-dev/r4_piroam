// The room the pictures and videos may take, kept while they come and not only at the end: a new one goes in when it
// fits, and to make it fit the oldest posts give theirs up. Nothing here waits, so two at once don't count the same room.

import { filesOf, type Post } from "./contract.ts";

type Holder = { readonly id: string; readonly post: Post };
export class Room {
	readonly #most: number;
	readonly #sizes: Map<string, number>;
	readonly #uses = new Map<string, number>();
	/** Those that can give up theirs, the first to go first. */
	readonly #old: Holder[];
	/** What this look's posts show: it stays. */
	readonly #held = new Set<string>();
	readonly #drop: (name: string) => void;
	#size = 0;
	/** The posts that gave up their room. */
	readonly gone = new Set<string>();

	constructor(most: number, sizes: ReadonlyMap<string, number>, old: readonly Holder[], drop: (name: string) => void) {
		this.#most = most;
		this.#sizes = new Map(sizes);
		this.#old = [...old];
		this.#drop = drop;
		for (const { post } of old)
			for (const name of filesOf(post)) this.#uses.set(name, (this.#uses.get(name) ?? 0) + 1);
		for (const [name, size] of sizes) {
			this.#size += size;
			// Of nobody: left by a look that was cut.
			if (!this.#uses.has(name)) this.#remove(name);
		}
	}
	/** It is here already, and somebody else needs it now. */
	has(name: string): boolean {
		if (!this.#sizes.has(name)) return false;
		this.#held.add(name);
		return true;
	}
	/** Takes the room for a new file; `false`: there is none, not even without all that is old. */
	take(name: string, size: number): boolean {
		if (size > this.#most) return false;
		while (this.#size + size > this.#most) if (!this.#next()) return false;
		this.#sizes.set(name, size);
		this.#held.add(name);
		this.#size += size;
		return true;
	}
	/** It couldn't be written after all. */
	give(name: string): void {
		this.#held.delete(name);
		this.#remove(name);
	}
	/** Of somebody whose time came, or when the limit was brought down. */
	fit(): void {
		while (this.#size > this.#most && this.#next()) {}
	}
	#next(): boolean {
		const oldest = this.#old.shift();
		if (oldest === undefined) return false;
		this.gone.add(oldest.id);
		for (const name of filesOf(oldest.post)) {
			const left = (this.#uses.get(name) ?? 1) - 1;
			this.#uses.set(name, left);
			if (left <= 0 && !this.#held.has(name)) this.#remove(name);
		}
		return true;
	}
	#remove(name: string): void {
		const size = this.#sizes.get(name);
		if (size === undefined) return;
		this.#sizes.delete(name);
		this.#size -= size;
		this.#drop(name);
	}
}
