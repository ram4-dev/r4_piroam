// The bridge: a small server of one site, for the frame of one person's Pi. It has an origin of its own, so the page
// it brings reads neither Pi nor another site, and it only listens on this machine.
//
// - Nothing is brought without the cookie of a visit, and a visit starts with a one-time ticket that Pi hands to the
//   signed-in person who opens the site. Without it the address is of no use to anybody.
// - It asks one host, over HTTPS, at a public address, and follows it nowhere else.
// - No cookie crosses it, in either direction, nor any header that isn't listed here.
// - Of the answer it changes what keeps it out of a frame (`X-Frame-Options`, and `frame-ancestors`, which becomes the
//   page of Pi that framed it) and puts one script of its own before the page's (`keeper.ts`): what the site saves in
//   the browser is copied to Pi. The rest passes as it comes, one piece at a time: none is kept.
// - A visit ends when Pi says so (the panel closed, the access taken away): its cookie is worth nothing from then on,
//   and what was on its way is cut.

import { randomBytes } from "node:crypto";
import {
	createServer,
	type IncomingMessage,
	type OutgoingHttpHeaders,
	type Server,
	type ServerResponse,
} from "node:http";
import { request as ask } from "node:https";
import type { AddressInfo } from "node:net";
import { COPY_MAX } from "./contract.ts";
import { KEEP_PATH, KEEPER_PATH, withKeeper } from "./keeper.ts";
import { type Resolver, siteAgent } from "./network.ts";

export const ENTER = "/__pi-web/enter";
const TICKET_MS = 60_000;

export type BridgeLimits = {
	/** The most one answer may weigh, and one request's body. */
	readonly answer: number;
	readonly body: number;
	/** How long the site may stay quiet, and how long one answer may last. */
	readonly quiet: number;
	readonly whole: number;
	/** The most requests at once. */
	readonly atOnce: number;
	/** The most a copy of what the site saves may weigh. */
	readonly copy: number;
};
export const LIMITS: BridgeLimits = {
	answer: 64 * 1024 * 1024,
	body: 1024 * 1024,
	quiet: 20_000,
	whole: 180_000,
	atOnce: 48,
	copy: COPY_MAX,
};

/** What goes to the site of what the browser says, and what comes back of what the site says. */
const ASKED = [
	"accept",
	"accept-encoding",
	"accept-language",
	"cache-control",
	"content-type",
	"if-modified-since",
	"if-none-match",
	"if-range",
	"range",
	"user-agent",
];
const KEPT_OUT = new Set([
	"set-cookie",
	"set-cookie2",
	"x-frame-options",
	"content-security-policy",
	"content-security-policy-report-only",
	"strict-transport-security",
	"alt-svc",
	"report-to",
	"reporting-endpoints",
	"nel",
	"location",
	"refresh",
	"clear-site-data",
	"service-worker-allowed",
	"connection",
	"keep-alive",
	"proxy-authenticate",
	"trailer",
	"transfer-encoding",
	"upgrade",
	"server",
	"date",
	"www-authenticate",
]);

type Policy = [name: string, sources: string[]][];
const readPolicy = (text: string): Policy =>
	text
		.split(";")
		.map((each) => each.trim().split(/\s+/))
		.filter(([name = ""]) => name !== "" && !/^(frame-ancestors|report-uri|report-to|sandbox)$/i.test(name))
		.map(([name = "", ...sources]) => [name.toLowerCase(), sources]);

/**
 * Lets `source` in where `names` decides (the first there is), unless it already is. Only that address: nothing else
 * of the site's rule changes.
 */
function letIn(policy: Policy, names: readonly string[], source: string): void {
	const found = names.map((name) => policy.find(([each]) => each === name)).find((each) => each !== undefined);
	if (found === undefined) return;
	const [name, sources] = found;
	const words = sources.map((each) => each.toLowerCase());
	const isStrict = words.includes("'strict-dynamic'");
	if (!isStrict && words.some((each) => each === "'self'" || each === "*")) return;
	const next = [...sources.filter((each) => each.toLowerCase() !== "'none'"), source];
	if (name === "default-src") policy.push([names[names.length - 2]!, next]);
	else found[1] = next;
}

/** The bridge's own script and where it sends the copy, as the browser names them. */
export type Own = { readonly script: string; readonly keep: string; readonly nonce: string };
/**
 * The site's own policy, whole but for who may frame it and whom it tells; in a page (`own`), also for the bridge's
 * script and its one address, where the site's rules would leave them out.
 */
export function policyOf(said: string | undefined, framers: readonly string[], own?: Own): string {
	const theirs = (said ?? "").split(",").map((text) => {
		const policy = readPolicy(text);
		if (own !== undefined) {
			const names = ["script-src-elem", "script-src", "default-src"];
			// Under `strict-dynamic` an address counts for nothing; anywhere else a nonce could turn off what the site allows.
			const isStrict = policy.some(([name, all]) => names.includes(name) && /'strict-dynamic'/i.test(all.join(" ")));
			letIn(policy, names, isStrict ? `'nonce-${own.nonce}'` : own.script);
			letIn(policy, ["connect-src", "default-src"], own.keep);
		}
		return policy.map(([name, sources]) => [name, ...sources].join(" ")).join("; ");
	});
	return [...theirs.filter((policy) => policy !== ""), `frame-ancestors ${framers.join(" ")}`].join(", ");
}

export type Failure = "down" | "elsewhere" | "big";
type Visit = { readonly id: string; readonly framers: readonly string[]; readonly open: Set<ServerResponse> };
/** What Pi does for a visit: told that its page came, gives the script with the copy, and takes a new copy. */
export type Host = {
	entered(visit: string): void;
	/** Its page came, or why it didn't. */
	came(visit: string): void;
	failed(visit: string, why: Failure): void;
	script(visit: string): Promise<string>;
	/** The page can send a copy. */
	keeps(visit: string): void;
	/** The revision it is now; `undefined`: another one is newer. */
	keep(visit: string, body: string): Promise<number | undefined>;
	tooBig(visit: string): void;
};
export type BridgeOptions = {
	readonly host: string;
	readonly pi: Host;
	readonly limits?: Partial<BridgeLimits>;
	/** For tests: how the name is looked up, and the site itself. */
	readonly resolve?: Resolver;
	readonly ask?: typeof ask;
	readonly now?: () => number;
};

export class Bridge {
	readonly host: string;
	readonly #pi: Host;
	readonly #limits: BridgeLimits;
	readonly #ask: typeof ask;
	readonly #now: () => number;
	readonly #agent;
	readonly #server: Server;
	readonly #tickets = new Map<string, { readonly until: number; readonly visit: Visit }>();
	/** By the secret in the cookie. */
	readonly #visits = new Map<string, Visit>();
	/** Of this bridge alone: browsers keep one cookie of a name for a whole machine, whatever the port. */
	readonly #cookie = `__Host-pi-web-${randomBytes(6).toString("hex")}`;
	#open = 0;

	constructor({ host, pi, limits, resolve, ask: other, now }: BridgeOptions) {
		this.host = host;
		this.#pi = pi;
		this.#limits = { ...LIMITS, ...limits };
		this.#ask = other ?? ask;
		this.#now = now ?? Date.now;
		this.#agent = siteAgent(resolve);
		this.#server = createServer(
			{ requestTimeout: 30_000, headersTimeout: 15_000, maxHeaderSize: 32 * 1024 },
			(q, a) => this.#serve(q, a),
		);
	}

	async listen(port = 0): Promise<number> {
		await new Promise<void>((resolve, reject) => {
			this.#server.once("error", reject);
			this.#server.listen(port, "127.0.0.1", () => {
				this.#server.off("error", reject);
				resolve();
			});
		});
		this.#server.unref();
		return (this.#server.address() as AddressInfo).port;
	}

	close(): void {
		this.#tickets.clear();
		this.#visits.clear();
		this.#server.close();
		this.#server.closeAllConnections();
		this.#agent.destroy();
	}

	/** The path that starts `visit`, good once and for a minute, for a frame inside `framers` and nobody else. */
	ticket(visit: string, framers: readonly string[], to: string): string {
		// One ticket for each visit: a new one ends what came before it.
		this.end(visit);
		const ticket = randomBytes(32).toString("base64url");
		this.#tickets.set(ticket, {
			until: this.#now() + TICKET_MS,
			visit: { id: visit, framers, open: new Set() },
		});
		return `${ENTER}?${new URLSearchParams({ t: ticket, to })}`;
	}

	/** Ends `visit`: its ticket and its cookie open nothing more, and what it was bringing is cut. */
	end(visit: string): void {
		for (const [key, { visit: each }] of this.#tickets) if (each.id === visit) this.#tickets.delete(key);
		for (const [key, each] of this.#visits) {
			if (each.id !== visit) continue;
			this.#visits.delete(key);
			for (const answer of each.open) answer.destroy();
		}
	}

	#enter(url: URL, { headers }: IncomingMessage, answer: ServerResponse): unknown {
		const key = url.searchParams.get("t") ?? "";
		const ticket = this.#tickets.get(key);
		this.#tickets.delete(key);
		if (ticket === undefined || ticket.until <= this.#now()) return say(answer, 403, "pass", headers);
		const secret = randomBytes(32).toString("base64url");
		this.#visits.set(secret, ticket.visit);
		answer.writeHead(302, {
			location: inside(url.searchParams.get("to") ?? "/"),
			"set-cookie": `${this.#cookie}=${secret}; Path=/; Secure; HttpOnly; SameSite=None; Partitioned`,
			"cache-control": "no-store",
			"referrer-policy": "no-referrer",
		});
		answer.end();
		this.#pi.entered(ticket.visit.id);
	}

	#serve(asked: IncomingMessage, answer: ServerResponse): unknown {
		const { method = "GET", headers } = asked;
		// A name that isn't this machine's was pointed here by somebody else.
		if (!/^(\[::1\]|127\.0\.0\.1|([a-z0-9-]+\.)?localhost)(:\d+)?$/i.test(headers.host ?? ""))
			return say(answer, 421, "no");
		const path = asked.url ?? "/";
		if (!path.startsWith("/") || path.length > 8_192) return say(answer, 400, "no");
		const url = new URL(`https://${this.host}`);
		const cut = path.indexOf("?");
		url.pathname = cut < 0 ? path : path.slice(0, cut);
		url.search = cut < 0 ? "" : path.slice(cut);
		if (url.pathname === ENTER) return this.#enter(url, asked, answer);
		const secret = new RegExp(`(?:^|;\\s*)${this.#cookie}=([\\w-]+)`).exec(headers.cookie ?? "")?.[1] ?? "";
		const visit = this.#visits.get(secret);
		if (visit === undefined) return say(answer, 403, "pass");
		// Only the page itself asks here, and only in its frame.
		const from = headers["sec-fetch-site"];
		const frames = headers["sec-fetch-mode"] === "navigate" && headers["sec-fetch-dest"] === "iframe";
		if (from !== undefined && from !== "same-origin" && !frames) return say(answer, 403, "no");
		// One would go on serving the site from the browser after the visit ended.
		if (headers["sec-fetch-dest"] === "serviceworker") return say(answer, 403, "no");
		if (!["GET", "HEAD", "POST"].includes(method)) return say(answer, 405, "no");
		if (url.pathname === KEEPER_PATH) return void this.#script(visit, answer);
		if (url.pathname === KEEP_PATH) return void this.#keep(visit, asked, answer);
		if (Number(headers["content-length"] ?? 0) > this.#limits.body) return say(answer, 413, "big");
		if (this.#open >= this.#limits.atOnce) return say(answer, 503, "busy");
		this.#bring(url, asked, answer, visit, frames);
	}

	/** What a page of its own needs of the site's policy. */
	#own({ headers }: IncomingMessage): Own {
		const [host, proto] = [headers["x-forwarded-host"], headers["x-forwarded-proto"]].map(String);
		const isRelayed = /^[a-z0-9.-]+(:\d+)?$/i.test(host!) && /^https?$/.test(proto!) && headers["x-forwarded-host"];
		const origin = isRelayed ? `${proto}://${host}` : `http://${headers.host}`;
		return {
			...{ script: `${origin}${KEEPER_PATH}`, keep: `${origin}${KEEP_PATH}` },
			nonce: randomBytes(16).toString("base64url"),
		};
	}

	async #script(visit: Visit, answer: ServerResponse): Promise<void> {
		const script = await this.#pi.script(visit.id).catch(() => "");
		answer.writeHead(200, { "content-type": "text/javascript; charset=utf-8", "cache-control": "no-store" });
		answer.end(script);
	}

	async #keep(visit: Visit, asked: IncomingMessage, answer: ServerResponse): Promise<unknown> {
		if (asked.method === "GET") {
			this.#pi.keeps(visit.id);
			return say(answer, 200, "");
		}
		// Only a script of the page itself can say this type without being asked first by the browser.
		if (asked.method !== "POST" || asked.headers["content-type"] !== "application/json")
			return say(answer, 400, "no");
		const parts: Buffer[] = [];
		let size = 0;
		try {
			for await (const part of asked as AsyncIterable<Buffer>) {
				size += part.length;
				if (size <= this.#limits.copy) parts.push(part);
				else break;
			}
			if (size > this.#limits.copy) {
				this.#pi.tooBig(visit.id);
				return say(answer, 413, "big");
			}
			const rev = await this.#pi.keep(visit.id, Buffer.concat(parts).toString("utf8"));
			say(answer, rev === undefined ? 409 : 200, rev === undefined ? "" : String(rev));
		} catch {
			say(answer, 400, "no");
		}
	}

	#bring(url: URL, asked: IncomingMessage, answer: ServerResponse, visit: Visit, page: boolean): void {
		const { body, quiet, whole } = this.#limits;
		const headers: OutgoingHttpHeaders = {};
		for (const name of ASKED) if (asked.headers[name] !== undefined) headers[name] = asked.headers[name];
		if (page) {
			// The page itself comes whole and unpacked: the bridge writes in it.
			headers["accept-encoding"] = "identity";
			for (const name of ["if-none-match", "if-modified-since", "if-range", "range"]) delete headers[name];
		}
		if (asked.method === "POST") {
			headers.origin = url.origin;
			if (asked.headers["content-length"] !== undefined) headers["content-length"] = asked.headers["content-length"];
		}
		this.#open += 1;
		visit.open.add(answer);
		const ends = AbortSignal.timeout(whole);
		const sent = this.#ask(url, { method: asked.method ?? "GET", headers, agent: this.#agent, signal: ends });
		answer.once("close", () => {
			this.#open -= 1;
			visit.open.delete(answer);
			sent.destroy();
		});
		sent.setTimeout(quiet, () => sent.destroy(new Error("web: too quiet")));
		const refuse = (why: Failure) => {
			if (page) this.#pi.failed(visit.id, why);
			say(answer, 502, why, asked.headers);
		};
		sent.on("error", () => (answer.headersSent ? answer.destroy() : refuse("down")));
		sent.on("response", (came) => this.#pass(url, came, answer, visit, page ? this.#own(asked) : undefined, refuse));
		let size = 0;
		asked.on("data", (part: Buffer) => {
			size += part.length;
			if (size > body) asked.destroy();
		});
		asked.pipe(sent);
	}

	#pass(
		url: URL,
		came: IncomingMessage,
		answer: ServerResponse,
		{ id, framers }: Visit,
		own: Own | undefined,
		refuse: (why: Failure) => void,
	): void {
		const { answer: most } = this.#limits;
		const status = came.statusCode ?? 502;
		const headers: OutgoingHttpHeaders = {};
		for (const [name, value] of Object.entries(came.headers)) if (!KEPT_OUT.has(name)) headers[name] = value;
		const said = came.headers["content-security-policy"];
		if (came.headers.location !== undefined) {
			const next = URL.parse(came.headers.location, url.href);
			if (next === null || next.host !== this.host) {
				came.destroy();
				refuse("elsewhere");
				return;
			}
			headers.location = `${next.pathname}${next.search}${next.hash}`;
		}
		if (Number(came.headers["content-length"] ?? 0) > most) {
			came.destroy();
			refuse("big");
			return;
		}
		const type = came.headers["content-type"] ?? "";
		const written =
			own !== undefined &&
			/^text\/html\b/i.test(type) &&
			!/utf-?16/i.test(type) &&
			came.headers["content-encoding"] === undefined;
		if (written) {
			for (const name of ["content-length", "etag", "last-modified", "expires", "accept-ranges"])
				delete headers[name];
			headers["cache-control"] = "no-store";
		}
		headers["content-security-policy"] = policyOf([said ?? ""].flat().join(", "), framers, written ? own : undefined);
		answer.writeHead(status, headers);
		if (own !== undefined && headers.location === undefined) this.#pi.came(id);
		let size = 0;
		came.on("data", (part: Buffer) => {
			size += part.length;
			if (size > most) answer.destroy();
		});
		came.on("error", () => answer.destroy());
		came.on("aborted", () => answer.destroy());
		if (written)
			came.pipe(withKeeper(headers["content-security-policy"].includes(own.nonce) ? own.nonce : "")).pipe(answer);
		else came.pipe(answer);
	}
}

/** `to` as a path of the site, whatever it says. */
function inside(to: string): string {
	const url = URL.parse(to, "https://site.invalid");
	return url === null || url.origin !== "https://site.invalid" ? "/" : `${url.pathname}${url.search}${url.hash}`;
}

const WORDS: Record<string, readonly [en: string, es: string]> = {
	pass: ["Open it from Pi.", "Abrilo desde Pi."],
	no: ["Not here.", "Acá no."],
	busy: ["Too many at once.", "Demasiadas cosas a la vez."],
	down: ["The site doesn't answer.", "El sitio no contesta."],
	elsewhere: ["The site leads to another one. Open it outside of Pi.", "El sitio lleva a otro. Abrilo afuera de Pi."],
	big: ["Too big.", "Es demasiado grande."],
};
/** The bridge's own words (a key of `WORDS`, else as they are), in the reader's language. */
function say(
	answer: ServerResponse,
	status: number,
	what: string,
	headers: IncomingMessage["headers"] = {},
): ServerResponse {
	const [en, es] = WORDS[what] ?? [what, what];
	answer.writeHead(status, {
		"content-type": "text/plain; charset=utf-8",
		"cache-control": "no-store",
		"content-security-policy": "default-src 'none'",
		"x-content-type-options": "nosniff",
	});
	return answer.end(/^es\b/i.test(headers["accept-language"] ?? "") ? es : en);
}
