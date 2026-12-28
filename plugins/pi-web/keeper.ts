// The one script the bridge adds to the page, before the page's own. The bridge's address changes each time, so the site
// finds nothing of what it saved: this puts it back, and hands each change to the panel, which keeps it (`DESIGN.md`). It
// also passes on that the panel is hidden, as a browser does with a tab behind another: a game that rests then, rests
// here too. It touches nothing else, and sends nothing over the network.

import { Transform } from "node:stream";

export const KEEPER_PATH = "/__pi-web/keeper.js";
/** What the panel and the page tell each other goes under this name: here, `"hidden"`, `"shown"` or `"flush"`. */
export const SAY = "pi-web";
/** How often it looks for something new to copy. */
const LOOK_MS = 500;

/** What a site saved, by key. */
export type Copy = Readonly<Record<string, string>>;

/** `copy`: what the site finds, revision `rev` of Pi's (or what starts from it); `run`: of this opening. */
export function keeperScript(copy: Copy, rev: number, run: number): string {
	// `<` can't end the script, nor these two a line of it.
	const said = JSON.stringify(copy)
		.replaceAll("<", "\\u003c")
		.replaceAll("\u2028", "\\u2028")
		.replaceAll("\u2029", "\\u2029");
	return `(() => {
	document.currentScript?.remove();
	// A frame of the site inside its own page: that page has this already.
	try { if (parent !== window && parent.location.origin === location.origin) return; } catch {}
	const tell = (what, more) => parent.postMessage({ "pi-web": what, ...more }, "*");
	let store, visit;
	try { store = localStorage; visit = sessionStorage; } catch { return tell("none"); }
	const all = () => {
		const kept = {};
		for (const key of Object.keys(store).sort()) kept[key] = store.getItem(key);
		return JSON.stringify(kept);
	};
	const MARK = "__pi-web";
	let last;
	if (visit.getItem(MARK) === "${run}") {
		// Another page of the same opening: what is here is the newest there is.
		tell("again");
	} else if (store.length > 0) {
		// The page before this one never got the copy, and the site went on without it. Nothing of either is given up here.
		last = all();
		tell("stray", { text: last });
	} else {
		const copy = ${said};
		for (const [key, value] of Object.entries(copy)) store.setItem(key, value);
		last = all();
		tell("got", { rev: ${rev} });
	}
	visit.setItem(MARK, "${run}");
	const look = () => {
		const now = all();
		if (now === last) return;
		last = now;
		tell("saved", { text: now });
	};
	setInterval(look, ${LOOK_MS});
	addEventListener("pagehide", look);
	addEventListener("visibilitychange", look);
	addEventListener("keydown", (event) => { if (event.key === "Escape") tell("escape"); }, true);
	let behind = false;
	const of = (name) => Object.getOwnPropertyDescriptor(Document.prototype, name).get;
	const hidden = of("hidden");
	const state = of("visibilityState");
	Object.defineProperty(document, "hidden", { configurable: true, get: () => behind || hidden.call(document) });
	Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (behind ? "hidden" : state.call(document)) });
	addEventListener("message", (event) => {
		const said = event.data?.[${JSON.stringify(SAY)}];
		if (event.source !== parent || typeof said !== "string") return;
		event.stopImmediatePropagation();
		// It is about to go: what the panel doesn't have yet goes first.
		if (said === "flush") { look(); return tell("flushed"); }
		const next = said === "hidden";
		if (next === behind) return;
		behind = next;
		document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
	});
})();
`;
}

const tagOf = (nonce: string) =>
	Buffer.from(`<script${nonce === "" ? "" : ` nonce="${nonce}"`} src="${KEEPER_PATH}"></script>`);
/** Where a script goes first without changing how the page is read: after its doctype. */
const DOCTYPE = /^(?:\xef\xbb\xbf)?(?:\s|<!--[\s\S]*?-->)*<!doctype\s[^>]*>/i;
const HEAD = 4_096;

/** The page with the script in it, as it passes. */
export function withKeeper(nonce = ""): Transform {
	let head: Buffer | undefined = Buffer.alloc(0);
	const written = (start: Buffer): Buffer => {
		const at = DOCTYPE.exec(start.toString("latin1"))?.[0].length ?? 0;
		return Buffer.concat([start.subarray(0, at), tagOf(nonce), start.subarray(at)]);
	};
	return new Transform({
		transform(part: Buffer, _encoding, done) {
			if (head === undefined) return done(null, part);
			head = Buffer.concat([head, part]);
			if (head.length < HEAD) return done();
			const start = written(head);
			head = undefined;
			done(null, start);
		},
		flush(done) {
			done(null, head === undefined ? undefined : written(head));
		},
	});
}
