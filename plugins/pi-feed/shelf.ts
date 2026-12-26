// The posts brought, each person's own, in Pi's cache folder, which no backup takes and which can always be made again.
// Opened when somebody first asks, and written once a look, all together: the disk it was made for turns.

import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Post } from "./contract.ts";

const VERSION = 1;
/** Of a post what its order, its tabs and its cleaning ask for; `post` without the person's marks. */
export type Kept = {
	readonly id: string;
	readonly added: number;
	/** 0: the best of those that came with it; under 1. */
	readonly place: number;
	/** The line it came by. */
	readonly via: string;
	readonly post: Post;
};
export type State = {
	/** When it last looked for posts, when the person last looked at them, and when they last wrote it down. */
	readonly last: number;
	readonly seen: number;
	readonly trouble: string;
	readonly day: string;
	readonly tokens: number;
};
const FIRST: State = { last: 0, seen: 0, trouble: "", day: "", tokens: 0 };

export class Shelf {
	readonly #folder: string;
	#open: DatabaseSync | undefined;
	constructor(folder: string) {
		this.#folder = folder;
	}
	get #db(): DatabaseSync {
		if (this.#open !== undefined) return this.#open;
		mkdirSync(this.#folder, { recursive: true, mode: 0o700 });
		const file = join(this.#folder, "posts.db");
		try {
			this.#open = opened(file);
		} catch {
			// Broken, or of another version: it is only a copy.
			for (const end of ["", "-wal", "-shm"]) rmSync(`${file}${end}`, { force: true });
			this.#open = opened(file);
		}
		return this.#open;
	}
	state(owner: string): State {
		const row = this.#db.prepare("SELECT last, seen, trouble, day, tokens FROM states WHERE owner = ?").get(owner);
		return row === undefined ? FIRST : (row as unknown as State);
	}
	setState(owner: string, part: Partial<State>): void {
		const { last, seen, trouble, day, tokens } = { ...this.state(owner), ...part };
		this.#db
			.prepare("INSERT OR REPLACE INTO states (owner, last, seen, trouble, day, tokens) VALUES (?, ?, ?, ?, ?, ?)")
			.run(owner, last, seen, trouble, day, tokens);
	}
	/** Those of `keys` that were offered before. */
	known(owner: string, keys: readonly string[]): Set<string> {
		const ask = this.#db.prepare("SELECT 1 FROM offered WHERE owner = ? AND key = ?");
		return new Set(keys.filter((key) => ask.get(owner, key) !== undefined));
	}
	all(owner: string): Kept[] {
		return this.#db
			.prepare("SELECT id, added, place, via, post FROM posts WHERE owner = ?")
			.all(owner)
			.map((row) => ({ ...(row as unknown as Kept), post: JSON.parse(String(row.post)) as Post }));
	}
	/** What a look brought, what it offered, and what goes to make room: one write. */
	keep(
		owner: string,
		{
			posts,
			offered,
			gone,
			at,
		}: { posts: readonly Kept[]; offered: readonly string[]; gone: readonly string[]; at: number },
		state: Partial<State>,
	): void {
		const db = this.#db;
		db.exec("BEGIN IMMEDIATE");
		try {
			const put = db.prepare(
				"INSERT OR REPLACE INTO posts (owner, id, added, place, via, post) VALUES (?, ?, ?, ?, ?, ?)",
			);
			for (const { id, added, place, via, post } of posts)
				put.run(owner, id, added, place, via, JSON.stringify(post));
			const offer = db.prepare("INSERT OR REPLACE INTO offered (owner, key, at) VALUES (?, ?, ?)");
			for (const key of offered) offer.run(owner, key, at);
			db.prepare("DELETE FROM offered WHERE owner = ? AND at < ?").run(owner, at - 60 * 86_400_000);
			const drop = db.prepare("DELETE FROM posts WHERE owner = ? AND id = ?");
			for (const id of gone) drop.run(owner, id);
			this.setState(owner, state);
			db.exec("COMMIT");
		} catch (error) {
			db.exec("ROLLBACK");
			throw error;
		}
	}
	close(): void {
		this.#open?.close();
		this.#open = undefined;
	}
}
function opened(file: string): DatabaseSync {
	const db = new DatabaseSync(file);
	db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 3000");
	const { user_version: version } = db.prepare("PRAGMA user_version").get() as { user_version: number };
	if (version !== 0 && version !== VERSION) {
		db.close();
		throw new Error("feed: of another version");
	}
	db.exec(`
		CREATE TABLE IF NOT EXISTS posts (owner TEXT, id TEXT, added INTEGER, place REAL, via TEXT, post TEXT, PRIMARY KEY (owner, id)) WITHOUT ROWID;
		CREATE TABLE IF NOT EXISTS offered (owner TEXT, key TEXT, at INTEGER, PRIMARY KEY (owner, key)) WITHOUT ROWID;
		CREATE TABLE IF NOT EXISTS states (owner TEXT PRIMARY KEY, last INTEGER, seen INTEGER, trouble TEXT, day TEXT, tokens INTEGER) WITHOUT ROWID;
		PRAGMA user_version = ${VERSION};
	`);
	return db;
}
