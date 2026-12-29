// A site a person opens in Pi: a thing like any other, that only an owner adds. For people only: no agent gets a tick,
// so none adds one, opens one or reads what is in it.
import {
	admin,
	arr,
	bool,
	type IdOf,
	int,
	method,
	nul,
	obj,
	oneOf,
	Server,
	type Static,
	str,
	union,
	viewer,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { webPlugin } from "./plugin.ts";

/** The most a copy of what a site saves may weigh. */
export const COPY_MAX = 4 * 1024 * 1024;
/** The most that is taken to open a site with, that a browser keeps for one: what doesn't fit in a copy. */
export const START_MAX = 16 * 1024 * 1024;
/** Small: over a slow way, each part that gets there says that it moves. */
export const HAND_MAX = 60_000;
/** An emoji may be made of many. */
export const ICON_MAX = 32;
const Icon = str({ max: ICON_MAX, pattern: "^[^\\u0000-\\u001f\\u007f<>]*$" });

/** `way`: it lets itself be framed, it comes through the bridge, or it only opens outside of Pi. */
export const Site = obj({
	address: str(),
	/** One or two letters or an emoji; `""`: the globe. */
	icon: str(),
	way: oneOf("direct", "bridge", "outside"),
	/** When the site was last asked how it can be seen. */
	checkedAt: int(),
});
export type Site = Static<typeof Site>;

const Mine = obj({
	pinned: bool(),
	/** The copy of what the site saved for this person; `null`: none. */
	copy: union([nul(), obj({ at: int(), size: int() })]),
});

export const SiteView = webPlugin.view("site");
export const SiteKind = webPlugin.thing("site", {
	version: 1,
	// And an owner's only, checked as it is made: what is added runs in the browser of whoever opens it.
	make: { atLeast: admin, for: "people" },
	input: obj({ address: str({ min: 1, max: 2_000 }), icon: Icon }),
	state: { site: Site, mine: Mine },
	methods: {
		/** Asks the site again how it can be seen, if a day went by. */
		check: method(),
		pin: method(obj({ on: bool() })),
		/** Deletes the caller's own copy. */
		forget: method(),
		setIcon: method(obj({ icon: Icon })),
	},
	ticks: {
		read: {
			label: messages.message("tickRead"),
			for: "people",
			gives: ["site", "mine", "check", "pin", "forget"],
			atLeast: viewer,
		},
		edit: { label: messages.message("tickEdit"), for: "people", gives: ["read", "setIcon"], atLeast: admin },
	},
});
export type SiteId = IdOf<typeof SiteKind>;
export const SiteId = str<SiteId>();

/**
 * A site open in one panel of one person: what keeps the bridge open. It ends as the panel closes (`closed`), as the
 * person loses the site, and a minute after their browser went away.
 */
export const Visit = webPlugin.remote("visit", {
	version: 1,
	params: { workspace: WorkspaceId, site: SiteId, visit: str({ pattern: "^[0-9a-f]{32}$" }) },
	hostAddress: () => Server(),
	admission: obj({}),
	state: {
		/** Which opening is going on; `0`: none, as after Pi started again. */
		run: int(),
		/** The page came through. */
		entered: bool(),
		/** The site answered with its page; or why it didn't. */
		came: bool(),
		failed: oneOf("", "down", "elsewhere", "big"),
		/** The page asked for the script that has the copy. */
		asked: bool(),
		/** The person, to tell what is theirs in a browser that others use too. */
		person: str(),
	},
	methods: {
		/**
		 * The address for the frame, good once. `framers`: the pages around it. `local`: the browser is on Pi's machine.
		 * `start`: the name of what was handed over with `hand`, to open with in the place of Pi's copy; `""`: that one.
		 */
		open: method(
			obj({ framers: arr(str({ max: 300 })), local: bool(), start: str({ max: 100 }), base: int({ min: 0 }) }),
			obj({ url: str(), run: int() }),
		),
		/** A part of a text, packed (gzip, in base 64): a page's link takes no more at once. `at`: how much went before. */
		hand: method(obj({ name: str({ max: 100 }), at: int({ min: 0 }), part: str({ max: HAND_MAX }) })),
		/**
		 * What was handed over as `name` (`""`: nothing, it wouldn't fit), for Pi's copy: number `seq` that opening `by` saved, from revision `base` on.
		 * `newer`: Pi's isn't the one it started from, and stays as it is; `gone`: the person deleted it. `big`: it doesn't fit.
		 */
		keep: method(
			obj({
				name: str({ max: 100 }),
				by: str({ pattern: "^[0-9a-f]{32}$" }),
				seq: int({ min: 1 }),
				base: int({ min: -1 }),
			}),
			obj({ kind: oneOf("kept", "newer", "gone", "big"), rev: int(), at: int() }),
		),
		closed: method(),
	},
});

/** The sites the reader pinned to the bar, the first pinned first. */
export const Pins = webPlugin.remote("pins", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { pins: arr(obj({ workspace: WorkspaceId, site: SiteId })) },
});
