// The bridge: a small server of one site, for the frame of one person's Pi. It has an origin of its own, so the page
// it brings reads neither Pi nor another site, and it only listens on this machine.
//
// - Nothing is brought without the cookie of a visit, and a visit starts with a one-time ticket that Pi hands to the
//   signed-in person who opens the site. Without it the address is of no use to anybody.
// - It asks one host, over HTTPS, at a public address, and follows it nowhere else.
// - No cookie crosses it, in either direction, nor any header that isn't listed here.
// - Of the answer it changes only what keeps it out of a frame: `X-Frame-Options` and `frame-ancestors`, which
//   becomes the page of Pi that framed it. The bytes pass as they come, one piece at a time: none is kept.

import { randomBytes } from "node:crypto";
import { createServer, type IncomingMessage, type OutgoingHttpHeaders, type Server, type ServerResponse } from "node:http";
import { request as ask } from "node:https";
import type { AddressInfo } from "node:net";
import { type Resolver, siteAgent } from "./network.ts";

export const ENTER = "/__pi-web/enter";
const COOKIE = "__Host-pi-web";
const TICKET_MS = 60_000;
const VISIT_MS = 24 * 60 * 60_000;
const VISITS = 50;

export type BridgeLimits = {
	/** The most one answer may weigh, and one request's body. */
	readonly answer: number;
	readonly body: number;
	/** How long the site may stay quiet, and how long one answer may last. */
	readonly quiet: number;
	readonly whole: number;
	/** The most requests at once. */
	readonly atOnce: number;
};
export const LIMITS: BridgeLimits = {
	answer: 64 * 1024 * 1024,
	body: 1024 * 1024,
	quiet: 20_000,
	whole: 180_000,
	atOnce: 48,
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

/** The site's own policy, whole but for who may frame it and whom it tells. */
export function policyOf(said: string | undefined, framers: readonly string[]): string {
	const ours = `frame-ancestors ${framers.join(" ")}`;
	const theirs = (said ?? "")
		.split(",")
		.map((policy) =>
			policy
				.split(";")
				.map((each) => each.trim())
				.filter((each) => each !== "" && !/^(frame-ancestors|report-uri|report-to|sandbox)(\s|$)/i.test(each))
				.join("; "),
		)
		.filter((policy) => policy !== "");
	return [...theirs, ours].join(", ");
}

type Pass = { readonly until: number; readonly framers: readonly string[] };
export type BridgeOptions = {
	readonly host: string;
	readonly port?: number;
	readonly limits?: Partial<BridgeLimits>;
	/** For tests: how the name is looked up, and the site itself. */
	readonly resolve?: Resolver;
	readonly ask?: typeof ask;
	readonly now?: () => number;
};

export class Bridge {
	readonly host: string;
	readonly #limits: BridgeLimits;
	readonly #ask: typeof ask;
	readonly #now: () => number;
	readonly #agent;
	readonly #server: Server;
	readonly #tickets = new Map<string, Pass>();
	readonly #visits = new Map<string, Pass>();
	#open = 0;

	constructor({ host, limits, resolve, ask: other, now }: BridgeOptions) {
		this.host = host;
		this.#limits = { ...LIMITS, ...limits };
		this.#ask = other ?? ask;
		this.#now = now ?? Date.now;
		this.#agent = siteAgent(resolve);
		this.#server = createServer({ requestTimeout: 30_000, headersTimeout: 15_000, maxHeaderSize: 32 * 1024 }, (q, a) =>
			this.#serve(q, a),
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

	/** The path that starts a visit, good once and for a minute, for a frame inside `framers` and nobody else. */
	ticket(framers: readonly string[], to: string): string {
		this.#sweep();
		const ticket = randomBytes(32).toString("base64url");
		this.#tickets.set(ticket, { until: this.#now() + TICKET_MS, framers });
		return `${ENTER}?${new URLSearchParams({ t: ticket, to })}`;
	}

	#sweep(): void {
		for (const kept of [this.#tickets, this.#visits]) {
			for (const [key, { until }] of kept) if (until <= this.#now()) kept.delete(key);
			while (kept.size >= VISITS) kept.delete(kept.keys().next().value!);
		}
	}

	#enter(url: URL, answer: ServerResponse): void {
		const ticket = url.searchParams.get("t") ?? "";
		const pass = this.#tickets.get(ticket);
		this.#tickets.delete(ticket);
		if (pass === undefined || pass.until <= this.#now()) return say(answer, 403, "Open it again from Pi.");
		const visit = randomBytes(32).toString("base64url");
		this.#sweep();
		this.#visits.set(visit, { until: this.#now() + VISIT_MS, framers: pass.framers });
		answer.writeHead(302, {
			location: inside(url.searchParams.get("to") ?? "/"),
			"set-cookie": `${COOKIE}=${visit}; Path=/; Secure; HttpOnly; SameSite=None; Partitioned`,
			"cache-control": "no-store",
			"referrer-policy": "no-referrer",
		});
		answer.end();
	}

	#serve(asked: IncomingMessage, answer: ServerResponse): void {
		const { method = "GET", headers } = asked;
		// A name that isn't this machine's was pointed here by somebody else.
		if (!/^(\[::1\]|127\.0\.0\.1|([a-z0-9-]+\.)?localhost)(:\d+)?$/i.test(headers.host ?? ""))
			return say(answer, 421, "Not here.");
		const path = asked.url ?? "/";
		if (!path.startsWith("/") || path.length > 8_192) return say(answer, 400, "Not an address.");
		const url = new URL(`https://${this.host}`);
		const cut = path.indexOf("?");
		url.pathname = cut < 0 ? path : path.slice(0, cut);
		url.search = cut < 0 ? "" : path.slice(cut);
		if (url.pathname === ENTER) return this.#enter(url, answer);
		const visit = new RegExp(`(?:^|;\\s*)${COOKIE}=([\\w-]+)`).exec(headers.cookie ?? "")?.[1] ?? "";
		const pass = this.#visits.get(visit);
		if (pass === undefined || pass.until <= this.#now()) return say(answer, 403, "Open it from Pi.");
		// Only the page itself asks here, and only in its frame.
		const from = headers["sec-fetch-site"];
		const frames = headers["sec-fetch-mode"] === "navigate" && headers["sec-fetch-dest"] === "iframe";
		if (from !== undefined && from !== "same-origin" && !frames) return say(answer, 403, "Not from there.");
		if (!["GET", "HEAD", "POST"].includes(method)) return say(answer, 405, "Not that.");
		if (Number(headers["content-length"] ?? 0) > this.#limits.body) return say(answer, 413, "Too much.");
		if (this.#open >= this.#limits.atOnce) return say(answer, 503, "Too many at once.");
		this.#bring(url, asked, answer, pass);
	}

	#bring(url: URL, asked: IncomingMessage, answer: ServerResponse, pass: Pass): void {
		const { answer: most, body, quiet, whole } = this.#limits;
		const headers: OutgoingHttpHeaders = {};
		for (const name of ASKED) if (asked.headers[name] !== undefined) headers[name] = asked.headers[name];
		if (asked.method === "POST") {
			headers.origin = url.origin;
			if (asked.headers["content-length"] !== undefined) headers["content-length"] = asked.headers["content-length"];
		}
		this.#open += 1;
		const ends = AbortSignal.timeout(whole);
		const sent = this.#ask(url, { method: asked.method ?? "GET", headers, agent: this.#agent, signal: ends });
		answer.once("close", () => {
			this.#open -= 1;
			sent.destroy();
		});
		sent.setTimeout(quiet, () => sent.destroy(new Error("web: too quiet")));
		sent.on("error", () => (answer.headersSent ? answer.destroy() : say(answer, 502, "The site doesn't answer.")));
		sent.on("response", (came) => this.#pass(url, came, answer, pass, most));
		let size = 0;
		asked.on("data", (part: Buffer) => {
			size += part.length;
			if (size > body) asked.destroy();
		});
		asked.pipe(sent);
	}

	#pass(url: URL, came: IncomingMessage, answer: ServerResponse, { framers }: Pass, most: number): void {
		const status = came.statusCode ?? 502;
		const headers: OutgoingHttpHeaders = {};
		for (const [name, value] of Object.entries(came.headers)) if (!KEPT_OUT.has(name)) headers[name] = value;
		const said = came.headers["content-security-policy"];
		headers["content-security-policy"] = policyOf(said, framers);
		if (came.headers.location !== undefined) {
			const next = URL.parse(came.headers.location, url.href);
			if (next === null || next.host !== this.host) {
				came.destroy();
				return say(answer, 502, "The site leads to another one. Open it outside of Pi.");
			}
			headers.location = `${next.pathname}${next.search}${next.hash}`;
		}
		if (Number(came.headers["content-length"] ?? 0) > most) {
			came.destroy();
			return say(answer, 502, "Too big.");
		}
		answer.writeHead(status, headers);
		let size = 0;
		came.on("data", (part: Buffer) => {
			size += part.length;
			if (size > most) answer.destroy();
		});
		came.on("error", () => answer.destroy());
		came.on("aborted", () => answer.destroy());
		came.pipe(answer);
	}
}

/** `to` as a path of the site, whatever it says. */
function inside(to: string): string {
	const url = URL.parse(to, "https://site.invalid");
	return url === null || url.origin !== "https://site.invalid" ? "/" : `${url.pathname}${url.search}${url.hash}`;
}

function say(answer: ServerResponse, status: number, text: string): void {
	answer.writeHead(status, {
		"content-type": "text/plain; charset=utf-8",
		"cache-control": "no-store",
		"content-security-policy": "default-src 'none'",
		"x-content-type-options": "nosniff",
	});
	answer.end(text);
}
