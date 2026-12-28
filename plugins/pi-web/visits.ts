// The visits going on, and the bridge each goes through: one for each panel, with an address of its own, open while the
// panel is. Two of the same site in one browser would share its cookies and what it saves, and undo each other.
import { randomBytes } from "node:crypto";
import { Bridge, type BridgeOptions, type Failure } from "./bridge.ts";
import { type Copy, keeperScript } from "./keeper.ts";

export type Forwarding = { readonly forward: string; readonly url: string };
export type Kept = { readonly kind: "kept" | "newer"; readonly rev: number; readonly at: number };
export type Outside = Pick<BridgeOptions, "resolve" | "ask" | "limits">;
export type World = {
	/** Opens this machine's `port` to the internet; what comes in without a ticket gets nothing from the bridge. */
	readonly forward: (port: number, person: string) => Promise<Forwarding>;
	readonly unforward: (forward: string) => Promise<void>;
	readonly copy: (site: string, person: string) => Promise<{ readonly rev: number; readonly text: string }>;
	/** `base` -1: over whatever there is. */
	readonly keep: (site: string, person: string, text: string, base: number) => Promise<Kept>;
	readonly changed: () => void;
	readonly failed: (error: unknown) => void;
	readonly outside?: Outside;
};
type Door = {
	readonly name: string;
	readonly bridge: Bridge;
	readonly port: Promise<number>;
	forward?: Promise<Forwarding>;
};
type Going = {
	readonly id: string;
	readonly site: string;
	readonly person: string;
	readonly door: Door;
	readonly run: number;
	/** What the copy was when this panel got it. */
	base: number;
	/** It got the copy. From then on what is in its browser is the newest. */
	given: boolean;
	/** What it has, that wasn't kept over another device's. */
	waiting: string | undefined;
	entered: boolean;
	came: boolean;
	failed: "" | Failure;
	keeps: boolean;
	newer: number;
	tooBig: boolean;
	/** One copy after another. */
	line: Promise<unknown>;
};
export type Shown = Pick<Going, "run" | "entered" | "came" | "failed" | "keeps" | "newer" | "tooBig">;
const FRESH = { entered: false, came: false, failed: "", keeps: false, newer: 0, tooBig: false } as const;
export const NOTHING_OPEN: Shown = { run: 0, ...FRESH };
export type Asked = {
	readonly visit: string;
	readonly site: string;
	readonly person: string;
	readonly address: string;
	readonly framers: readonly string[];
	readonly local: boolean;
};

export class Visits {
	readonly #world: World;
	readonly #going = new Map<string, Going>();
	readonly #closing = new Set<Promise<unknown>>();
	#stopped = false;
	/** Never one of a server before this one, nor 0. */
	#runs = Date.now();

	constructor(world: World) {
		this.#world = world;
	}

	shown(visit: string, person: string): Shown {
		const going = this.#going.get(visit);
		if (going === undefined || going.person !== person) return NOTHING_OPEN;
		const { run, entered, came, failed, keeps, newer, tooBig } = going;
		return { run, entered, came, failed, keeps, newer, tooBig };
	}
	ids(): readonly string[] {
		return [...this.#going.keys()];
	}

	async open({
		visit,
		site,
		person,
		address,
		framers,
		local,
	}: Asked): Promise<{ readonly url: string; readonly run: number }> {
		if (this.#stopped) throw new Error("web: stopping");
		const before = this.#going.get(visit);
		if (before !== undefined && (before.person !== person || before.site !== site))
			throw new Error("web: this visit is another's");
		const url = new URL(address);
		const door = before?.door ?? this.#door(url.hostname);
		const going: Going = {
			...{ id: visit, site, person, door, run: ++this.#runs, base: 0, given: false, waiting: undefined },
			...{ ...FRESH, line: before?.line ?? Promise.resolve() },
		};
		this.#going.set(visit, going);
		try {
			const port = await door.port;
			if (!local) door.forward ??= this.#world.forward(port, person);
			const origin = local ? `http://${door.name}.localhost:${port}` : (await door.forward!).url;
			// It ended while this was on its way.
			if (this.#going.get(visit) !== going) throw new Error("web: closed");
			this.#world.changed();
			const path = door.bridge.ticket(visit, framers, `${url.pathname}${url.search}${url.hash}`);
			return { url: `${origin}${path}`, run: going.run };
		} catch (error) {
			if (this.#going.get(visit) === going) this.end(visit);
			throw error;
		}
	}

	#door(host: string): Door {
		const bridge = new Bridge({
			...this.#world.outside,
			host,
			pi: {
				entered: (visit) => this.#mark(visit, { entered: true }),
				came: (visit) => this.#mark(visit, { came: true, failed: "" }),
				// Once a page is there, another one that doesn't come is told in its own place.
				failed: (visit, why) => {
					if (this.#going.get(visit)?.came === false) this.#mark(visit, { failed: why });
				},
				keeps: (visit) => this.#mark(visit, { keeps: true }),
				tooBig: (visit) => this.#mark(visit, { tooBig: true }),
				script: (visit) => this.#script(visit),
				keep: (visit, body) => this.#keep(visit, body),
			},
		});
		return { bridge, port: bridge.listen(), name: `s${randomBytes(6).toString("hex")}` };
	}
	#mark(visit: string, what: Partial<Shown>): void {
		const going = this.#going.get(visit);
		if (going === undefined) return;
		Object.assign(going, what);
		this.#world.changed();
	}

	async #script(visit: string): Promise<string> {
		const going = this.#going.get(visit);
		if (going === undefined || going.given) return keeperScript(undefined, going?.base);
		const { rev, text } = await this.#world.copy(going.site, going.person);
		going.base = rev;
		going.given = true;
		return keeperScript(rev === 0 ? undefined : copyOf(text), rev);
	}
	#keep(visit: string, body: string): Promise<number | undefined> {
		copyOf(body);
		const going = this.#going.get(visit);
		if (going === undefined) throw new Error("web: closed");
		const work = going.line.then(async () => {
			// Until the person says which stays, only the newest of this panel waits.
			if (going.waiting !== undefined) {
				going.waiting = body;
				return undefined;
			}
			const kept = await this.#world.keep(going.site, going.person, body, going.base);
			if (kept.kind === "kept") {
				going.base = kept.rev;
				if (going.tooBig) this.#mark(visit, { tooBig: false });
				return kept.rev;
			}
			going.waiting = body;
			this.#mark(visit, { newer: kept.at });
			return undefined;
		});
		going.line = work.catch(this.#world.failed);
		return work;
	}
	/** The person says this panel's stays. */
	async keepThis(visit: string, person: string): Promise<void> {
		const going = this.#going.get(visit);
		if (going === undefined || going.person !== person) return;
		const work = going.line.then(async () => {
			if (going.waiting === undefined) return;
			const kept = await this.#world.keep(going.site, going.person, going.waiting, -1);
			going.base = kept.rev;
			going.waiting = undefined;
			this.#mark(visit, { newer: 0 });
		});
		going.line = work.catch(this.#world.failed);
		await work;
	}

	/**
	 * What a panel still had when its bridge stopped taking copies: kept over the one it knew (`base`; -1: over any).
	 * Answers when the newer one there is was saved, 0 if this one stays.
	 */
	async rescue(site: string, person: string, text: string, base: number): Promise<number> {
		copyOf(text);
		const kept = await this.#world.keep(site, person, text, base);
		return kept.kind === "kept" ? 0 : kept.at;
	}

	/** Ends a visit at once: its bridge closes, and its address with it. */
	end(visit: string, person?: string): void {
		const going = this.#going.get(visit);
		if (going === undefined || (person !== undefined && going.person !== person)) return;
		this.#going.delete(visit);
		const { door } = going;
		door.bridge.end(visit);
		door.bridge.close();
		const { forward } = door;
		if (forward === undefined) return;
		const closing = forward
			.then(
				(open) => this.#world.unforward(open.forward),
				() => undefined,
			)
			.catch((error) => {
				// With the whole of Pi stopping nobody is left to close it: nobody listens there, and the next start does.
				if (!this.#stopped) this.#world.failed(error);
			});
		this.#closing.add(closing);
		void closing.finally(() => this.#closing.delete(closing));
	}
	async stop(): Promise<void> {
		this.#stopped = true;
		for (const visit of this.ids()) this.end(visit);
		await Promise.all(this.#closing);
	}
}

/** What the page sent, or was kept, as what it must be: words by key. */
function copyOf(text: string): Copy {
	const copy: unknown = JSON.parse(text);
	if (typeof copy !== "object" || copy === null || Array.isArray(copy)) throw new Error("web: not a copy");
	if (!Object.values(copy).every((value) => typeof value === "string")) throw new Error("web: not a copy");
	return copy as Copy;
}
