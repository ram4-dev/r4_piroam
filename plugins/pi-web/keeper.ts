// The one script the bridge adds to the page, before the page's own. A browser may forget what a site inside another one
// saved (Safari does as it closes), and the bridge's address changes each time, so what the site keeps in
// `localStorage` is copied to Pi and put back when it is opened again. It also passes on that the panel is hidden, as a
// browser does with a tab behind another: a game that rests then, rests here too. It touches nothing else.

import { Transform } from "node:stream";

export const KEEPER_PATH = "/__pi-web/keeper.js";
export const KEEP_PATH = "/__pi-web/keep";
/** What the panel tells the page: `{ "pi-web": "hidden" | "shown" | "flush" }`; the page answers under the same name. */
export const SAY = "pi-web";
/** How often it looks for something new to copy. */
const LOOK_MS = 2_000;

/** What a site saved, by key. */
export type Copy = Readonly<Record<string, string>>;

/**
 * `copy`: what to put back first; `undefined`: what is in the browser stays (another page of the same visit). `base`:
 * which one it is. What can't be kept is handed to the panel, whole, so that it isn't lost with the page.
 */
export function keeperScript(copy: Copy | undefined, base = 0): string {
	// `<` can't end the script, nor these two a line of it.
	const said = JSON.stringify(copy ?? null)
		.replaceAll("<", "\\u003c")
		.replaceAll("\u2028", "\\u2028")
		.replaceAll("\u2029", "\\u2029");
	return `(() => {
	document.currentScript?.remove();
	// A frame of the site inside its own page: that page has this already.
	try { if (parent !== window && parent.location.origin === location.origin) return; } catch {}
	const copy = ${said};
	let base = ${base};
	const path = ${JSON.stringify(KEEP_PATH)};
	const tell = (what) => parent.postMessage(what, "*");
	let store;
	try { store = localStorage; } catch {}
	const all = () => {
		const kept = {};
		for (const key of Object.keys(store).sort()) kept[key] = store.getItem(key);
		return JSON.stringify(kept);
	};
	let last;
	if (store && copy) {
		store.clear();
		for (const [key, value] of Object.entries(copy)) try { store.setItem(key, value); } catch {}
		last = all();
	}
	const send = async (leaving) => {
		if (!store) return;
		const now = all();
		if (now === last || (last === undefined && now === "{}")) return;
		let why = "failed";
		try {
			// What is sent while leaving may weigh little.
			const keepalive = leaving && now.length < 60000;
			const answer = await fetch(path, { method: "POST", keepalive, headers: { "content-type": "application/json" }, body: now });
			if (answer.ok) {
				base = Number(await answer.text());
				last = now;
				return tell({ "pi-web": "kept" });
			}
			if (answer.status === 409 || answer.status === 413) last = now;
			if (answer.status === 413) return;
			why = answer.status === 409 ? "newer" : answer.status === 403 ? "refused" : "failed";
		} catch {}
		tell({ "pi-web": "lost", why, text: now, base });
	};
	let line = Promise.resolve();
	let waits = false;
	const keep = (leaving) => {
		if (leaving) return void send(true);
		if (waits) return line;
		waits = true;
		return (line = line.then(() => { waits = false; return send(false); }));
	};
	setInterval(() => void keep(false), ${LOOK_MS});
	addEventListener("pagehide", () => keep(true));
	addEventListener("visibilitychange", () => { if (document.hidden) void keep(false); });
	// Whether it can be kept at all, asked before anything is played: the site's own rules may not let it.
	const ready = () => { if (store) fetch(path).catch(() => {}); };
	if (document.readyState === "loading") addEventListener("DOMContentLoaded", ready);
	else ready();
	addEventListener("keydown", (event) => { if (event.key === "Escape") tell({ "pi-web": "escape" }); }, true);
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
		// It is about to go: what isn't in Pi yet goes first.
		if (said === "flush") return void keep(false).then(() => tell({ "pi-web": "flushed" }));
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
