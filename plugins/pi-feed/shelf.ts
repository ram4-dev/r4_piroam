// The posts brought, each person's own, in Pi's cache folder, which no backup takes and which can always be made again.
// Opened when somebody first asks, and written once a look, all together: the disk it was made for turns.

import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Post } from "./contract.ts";

const VERSION = 3;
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
	/** When it last began to, written before anything is asked: one that is cut isn't begun again and again. */
	readonly tried: number;
	readonly seen: number;
	readonly trouble: string;
	/** The sources that didn't answer, one a line. */
	readonly failed: string;
	/** What the last look brought, and what it took. */
	readonly brought: number;
	readonly spent: number;
};
export const FIRST: State = {
	last: 0,
	tried: 0,
	seen: 0,
	trouble: "",
	failed: "",
	brought: 0,
	spent: 0,
};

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
		} catch (error) {
			// Broken, or of another version: it is only a copy. A full disk or one that can't be written is neither.
			const { errcode, code } = error as { errcode?: number; code?: string };
			if (code !== "OTHER_VERSION" && errcode !== 11 && errcode !== 26) throw error;
			for (const end of ["", "-wal", "-shm"]) rmSync(`${file}${end}`, { force: true });
			this.#open = opened(file);
		}
		return this.#open;
	}
	state(owner: string): State {
		const row = this.#db
			.prepare("SELECT last, tried, seen, trouble, failed, brought, spent FROM states WHERE owner = ?")
			.get(owner);
		return row === undefined ? FIRST : (row as unknown as State);
	}
	setState(owner: string, part: Partial<State>): void {
		const { last, tried, seen, trouble, failed, brought, spent } = { ...this.state(owner), ...part };
		this.#db
			.prepare(
				"INSERT OR REPLACE INTO states (owner, last, tried, seen, trouble, failed, brought, spent) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
			)
			.run(owner, last, tried, seen, trouble, failed, brought, spent);
	}
	/** The tokens taken since `from`, by the real clock: no day, that a person's zone would begin again. */
	used(owner: string, from: number): number {
		const row = this.#db.prepare("SELECT SUM(tokens) AS sum FROM spent WHERE owner = ? AND at > ?").get(owner, from);
		return Number(row?.sum ?? 0);
	}
	/** Writes down some tokens as taken; what is older than `from` counts no more. Answers what to settle it by. */
	take(owner: string, at: number, tokens: number, from: number): number {
		this.#db.prepare("DELETE FROM spent WHERE at <= ?").run(from);
		const made = this.#db.prepare("INSERT INTO spent (owner, at, tokens) VALUES (?, ?, ?)").run(owner, at, tokens);
		return Number(made.lastInsertRowid);
	}
	settle(taken: number, tokens: number): void {
		this.#db.prepare("UPDATE spent SET tokens = ? WHERE id = ?").run(tokens, taken);
	}
	/** The sites that asked to be left alone, and until when. */
	waits(at: number): [string, number][] {
		this.#db.prepare("DELETE FROM waits WHERE until <= ?").run(at);
		return this.#db
			.prepare("SELECT host, until FROM waits")
			.all()
			.map(({ host, until }) => [String(host), Number(until)]);
	}
	wait(host: string, until: number): void {
		this.#db.prepare("INSERT OR REPLACE INTO waits (host, until) VALUES (?, ?)").run(host, until);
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
			if (db.isTransaction) db.exec("ROLLBACK");
			throw error;
		}
	}
	close(): void {
		this.#open?.close();
		this.#open = undefined;
	}
}
const SPENT = "(id INTEGER PRIMARY KEY, owner TEXT NOT NULL, at INTEGER NOT NULL, tokens INTEGER NOT NULL)";
function opened(file: string): DatabaseSync {
	const db = new DatabaseSync(file);
	db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 300");
	const { user_version: version } = db.prepare("PRAGMA user_version").get() as { user_version: number };
	// 0.1's: two counts are new, and what was taken in its day counts from the last time it looked.
	if (version === 2)
		db.exec(`BEGIN;
			CREATE TABLE spent ${SPENT};
			INSERT INTO spent (owner, at, tokens) SELECT owner, MAX(tried, last), tokens FROM states WHERE tokens > 0;
			ALTER TABLE states DROP COLUMN day;
			ALTER TABLE states DROP COLUMN tokens;
			ALTER TABLE states ADD COLUMN brought INTEGER NOT NULL DEFAULT 0;
			ALTER TABLE states ADD COLUMN spent INTEGER NOT NULL DEFAULT 0;
			PRAGMA user_version = ${VERSION};
			COMMIT`);
	else if (version !== 0 && version !== VERSION) {
		db.close();
		throw Object.assign(new Error("feed: of another version"), { code: "OTHER_VERSION" });
	}
	db.exec(`
		CREATE TABLE IF NOT EXISTS posts (owner TEXT, id TEXT, added INTEGER, place REAL, via TEXT, post TEXT, PRIMARY KEY (owner, id)) WITHOUT ROWID;
		CREATE TABLE IF NOT EXISTS offered (owner TEXT, key TEXT, at INTEGER, PRIMARY KEY (owner, key)) WITHOUT ROWID;
		CREATE TABLE IF NOT EXISTS states (owner TEXT PRIMARY KEY, last INTEGER, tried INTEGER, seen INTEGER, trouble TEXT, failed TEXT, brought INTEGER NOT NULL DEFAULT 0, spent INTEGER NOT NULL DEFAULT 0) WITHOUT ROWID;
		CREATE TABLE IF NOT EXISTS spent ${SPENT};
		CREATE TABLE IF NOT EXISTS waits (host TEXT PRIMARY KEY, until INTEGER) WITHOUT ROWID;
		PRAGMA user_version = ${VERSION};
	`);
	return db;
}
