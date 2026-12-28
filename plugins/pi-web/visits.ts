// The visits going on, and the bridge each goes through: one for each panel, with an address of its own, open while the
// panel is. Two of the same site in one browser would share its cookies and what it saves, and undo each other.
import { randomBytes } from "node:crypto";
import { Bridge, type BridgeOptions, type Failure } from "./bridge.ts";
import { type Copy, keeperScript } from "./keeper.ts";

export type Forwarding = { readonly forward: string; readonly url: string };
export type Outside = Pick<BridgeOptions, "resolve" | "ask" | "limits">;
export type World = {
	/** Opens this machine's `port` to the internet; what comes in without a ticket gets nothing from the bridge. */
	readonly forward: (port: number, person: string) => Promise<Forwarding>;
	readonly unforward: (forward: string) => Promise<void>;
	readonly copy: (site: string, person: string) => Promise<{ readonly rev: number; readonly text: string }>;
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
	/** What the site opens with in the place of Pi's copy: what this browser has, that didn't fit there. */
	readonly start: Start | undefined;
	entered: boolean;
	came: boolean;
	failed: "" | Failure;
	/** The page asked for the script that has the copy. Whether it got it, only the page can say. */
	asked: boolean;
};
export type Start = { readonly text: string; readonly rev: number };
export type Shown = Pick<Going, "run" | "entered" | "came" | "failed" | "asked">;
const FRESH = { entered: false, came: false, failed: "", asked: false } as const;
export const NOTHING_OPEN: Shown = { run: 0, ...FRESH };
export type Asked = {
	readonly visit: string;
	readonly site: string;
	readonly person: string;
	readonly address: string;
	readonly framers: readonly string[];
	readonly local: boolean;
	readonly start?: Start | undefined;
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
		const { run, entered, came, failed, asked } = going;
		return { run, entered, came, failed, asked };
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
		start,
	}: Asked): Promise<{ readonly url: string; readonly run: number }> {
		if (this.#stopped) throw new Error("web: stopping");
		const before = this.#going.get(visit);
		if (before !== undefined && (before.person !== person || before.site !== site))
			throw new Error("web: this visit is another's");
		// Each opening has an address of its own: what a page of the one before left in the browser is not there.
		if (before !== undefined) this.end(visit);
		const url = new URL(address);
		const door = this.#door(url.hostname);
		const going: Going = { ...{ id: visit, site, person, door, start, run: ++this.#runs }, ...FRESH };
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
				script: (visit) => this.#script(visit),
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
		if (going === undefined) return "";
		this.#mark(visit, { asked: true });
		const { rev, text } = going.start ?? (await this.#world.copy(going.site, going.person));
		return keeperScript(text === "" ? {} : copyOf(text), rev, going.run);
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
export function copyOf(text: string): Copy {
	const copy: unknown = JSON.parse(text);
	if (typeof copy !== "object" || copy === null || Array.isArray(copy)) throw new Error("web: not a copy");
	if (!Object.values(copy).every((value) => typeof value === "string")) throw new Error("web: not a copy");
	return copy as Copy;
}
