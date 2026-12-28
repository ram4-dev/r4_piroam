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
/** How much of it a panel hands over at once, in characters. */
export const RESCUE_PART = 100_000;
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
		/** What the site saves can be copied: its page said so. */
		keeps: bool(),
		/** Another of their devices kept a newer one, at this time; `0`: no. */
		newer: int(),
		tooBig: bool(),
	},
	methods: {
		/** The address for the frame, good once. `framers`: the pages around it. `local`: the browser is on Pi's machine. */
		open: method(obj({ framers: arr(str({ max: 300 })), local: bool() }), obj({ url: str(), run: int() })),
		/** Which stays, of the two: this panel's. For the other one, it is opened again. */
		keepThis: method(),
		/**
		 * What the panel still had when its bridge stopped taking copies, over the one it knew (`base`; -1: over any).
		 * In parts (`at`: how much went before), as a page's link takes no more at once. The last one answers when a newer
		 * one there is was saved; `0`: this one stays.
		 */
		rescue: method(
			obj({
				part: str({ max: RESCUE_PART }),
				at: int({ min: 0, max: COPY_MAX }),
				last: bool(),
				base: int({ min: -1 }),
			}),
			obj({ newer: int() }),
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
