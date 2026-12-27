// The one way out. What it asks for is named by the person or by a stranger's post, and none may lead Pi into the
// network it stands in: the name is resolved here, every address it has must be public, and the connection goes to the
// address that was checked, so a second answer from the DNS changes nothing. HTTPS only, always verified; no cookie, no
// sign-in, and no more than `max` bytes.

import { lookup } from "node:dns/promises";
import { request } from "node:https";
import { BlockList, isIP } from "node:net";
import { brotliDecompressSync, gunzipSync, inflateSync } from "node:zlib";
import { lets, type Rule, rulesIn } from "./robots.ts";
import { now, world } from "./world.ts";

const PRIVATE = new BlockList();
for (const [net, bits] of [
	["0.0.0.0", 8],
	["10.0.0.0", 8],
	["100.64.0.0", 10],
	["127.0.0.0", 8],
	["169.254.0.0", 16],
	["172.16.0.0", 12],
	["192.0.0.0", 24],
	["192.0.2.0", 24],
	["192.88.99.0", 24],
	["192.168.0.0", 16],
	["198.18.0.0", 15],
	["198.51.100.0", 24],
	["203.0.113.0", 24],
	["224.0.0.0", 3],
] as const)
	PRIVATE.addSubnet(net, bits, "ipv4");
/** Of IPv6 only global unicast is public, and not what carries an IPv4 inside or is for documents. */
const GLOBAL = new BlockList();
GLOBAL.addSubnet("2000::", 3, "ipv6");
const NOT_GLOBAL = new BlockList();
for (const [net, bits] of [
	["2001::", 23],
	["2001:db8::", 32],
	["2002::", 16],
	["3fff::", 20],
] as const)
	NOT_GLOBAL.addSubnet(net, bits, "ipv6");

export function isPublic(address: string): boolean {
	const family = isIP(address);
	if (family === 4) return !PRIVATE.check(address, "ipv4");
	return family === 6 && GLOBAL.check(address, "ipv6") && !NOT_GLOBAL.check(address, "ipv6");
}

const NAME = /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/;
/** A name of the public DNS: no address, no `localhost`, no port or path. */
export const isHostName = (name: string): boolean =>
	NAME.test(name) && !/\.(local|localhost|internal|lan|home|arpa|onion|test|invalid|example)$/.test(name);

/** `text` as an address that may be asked, or shown as a link. */
export function publicUrl(text: string, base?: string): URL | undefined {
	// Nothing said is no address, and not the one it was said in.
	if (text.trim() === "") return undefined;
	try {
		const url = new URL(text, base);
		if (url.protocol === "http:") url.protocol = "https:";
		const plain = url.protocol === "https:" && url.username === "" && url.password === "" && url.port === "";
		return plain && isHostName(url.hostname) ? url : undefined;
	} catch {
		return undefined;
	}
}

/** They let nobody read them free and without an account, or say so in their terms: nothing is asked of them, not even
 * what a post links to or where a short address leads. */
const REFUSED =
	/(^|\.)(x\.com|twitter\.com|t\.co|twimg\.com|reddit\.com|redd\.it|redditmedia\.com|facebook\.com|fbcdn\.net|fb\.com|instagram\.com|cdninstagram\.com|threads\.(net|com)|linkedin\.com|lnkd\.in|licdn\.com|tiktok\.com)$/;
export const isRefused = (host: string): boolean => REFUSED.test(host.toLowerCase());

export type Limits = {
	readonly max: number;
	readonly timeout: number;
	readonly accept?: string;
	/** A page opened on our own account, and not one the person asked for: only if its robots.txt lets us. */
	readonly robots?: boolean;
};
export type Answered = {
	readonly status: number;
	readonly type: string;
	readonly charset: string;
	readonly body: Buffer;
	readonly url: URL;
};
const HOPS = 4;
const AGENT = "pi-feed/0.2 (+https://github.com/ram4-dev/rstack-pi-roam-plugins)";

const MINUTE = 60_000;
/** Until when each site asked to be left alone; kept by who holds the disk, so that a restart doesn't forget. */
const waits = new Map<string, number>();
let keepWait: ((host: string, until: number) => void) | undefined;
export function rememberWaits(kept: Iterable<readonly [string, number]>, keep: typeof keepWait): void {
	for (const [host, until] of kept) waits.set(host, Math.max(until, waits.get(host) ?? 0));
	keepWait = keep;
}
export const forgetWaits = (): void => {
	waits.clear();
	robots.clear();
	keepWait = undefined;
};
/** Too much was asked of it: how long it says, or a while when it doesn't. */
function waitOf({ status, retry = "", reset = "" }: Step, host: string, at: number): number | undefined {
	// GitHub says 403 when the hour's requests ran out.
	const spent = status === 403 && (reset !== "" || retry !== "");
	// Its second limit, of many requests in little time, may say nothing more than that; it asks for a minute at least.
	if (status === 403 && !spent && host === "api.github.com") return at + MINUTE;
	if (status !== 429 && status !== 503 && !spent) return undefined;
	if (status === 503 && retry === "") return undefined;
	const said = /^\d+$/.test(retry)
		? at + Number(retry) * 1_000
		: Date.parse(retry) || (/^\d+$/.test(reset) ? Number(reset) * 1_000 : at + 15 * MINUTE);
	return Math.min(Math.max(said, at + MINUTE), at + 7 * 24 * 60 * MINUTE);
}

const robots = new Map<string, { readonly at: number; readonly rules: Promise<readonly Rule[] | undefined> }>();
/** `undefined`: it couldn't be read, and then nothing is opened there. */
async function robotsOf(host: string): Promise<readonly Rule[] | undefined> {
	try {
		const { body } = await get(`https://${host}/robots.txt`, { max: 500_000, timeout: 8_000, accept: "text/plain" });
		return rulesIn(body.toString("utf8"));
	} catch (error) {
		// It has none.
		return error instanceof Refusal && error.status >= 400 && error.status < 500 && error.status !== 429
			? []
			: undefined;
	}
}
async function letIn(url: URL): Promise<boolean> {
	const { hostname: host } = url;
	const at = now();
	let known = robots.get(host);
	if (known === undefined || at - known.at > 24 * 60 * MINUTE) {
		known = { at, rules: robotsOf(host) };
		if (robots.size > 500) robots.clear();
		robots.set(host, known);
	}
	const rules = await known.rules;
	// Not known today doesn't mean not tomorrow, nor in an hour.
	if (rules === undefined) robots.delete(host);
	return rules !== undefined && lets(rules, `${url.pathname}${url.search}`);
}

class Refusal extends Error {
	readonly status: number;
	constructor(status: number) {
		super(`feed: answered ${status}`);
		this.status = status;
	}
}
/** Asks for `address` and follows where it leads, each step checked as the first; fails with no words of the site's. */
export async function get(address: string, limits: Limits, signal?: AbortSignal): Promise<Answered> {
	let url = publicUrl(address);
	const ends = AbortSignal.any([AbortSignal.timeout(limits.timeout), ...(signal === undefined ? [] : [signal])]);
	for (let hop = 0; hop <= HOPS; hop += 1) {
		if (url === undefined) throw new Error("feed: not a public address");
		const { hostname: host } = url;
		if (isRefused(host)) throw new Error("feed: a site that isn't read");
		if ((waits.get(host) ?? 0) > now()) throw new Error("feed: the site asked to wait");
		if (limits.robots === true && !(await letIn(url))) throw new Error("feed: its robots.txt says no");
		const step = await (world().ask ?? ask)(url, limits, ends);
		const { status, type, charset = "", body, location } = step;
		const until = waitOf(step, host, now());
		if (until !== undefined) {
			waits.set(host, until);
			keepWait?.(host, until);
			throw new Refusal(status);
		}
		if (status >= 300 && status < 400 && location !== undefined) {
			url = publicUrl(location, url.href);
			continue;
		}
		if (status !== 200) throw new Refusal(status);
		return { status, type, charset, body, url };
	}
	throw new Error("feed: sent around too long");
}
/** The text of a page or a feed, in the letters it says it is written in. */
export function textOf(body: Buffer, charset: string): string {
	const head = body.toString("latin1", 0, 1_024);
	const said =
		charset ||
		(/^\s*<\?xml[^>]*\sencoding\s*=\s*["']([\w-]+)/i.exec(head) ??
			/<meta[^<>]*\scharset\s*=\s*["']?([\w-]+)/i.exec(head))?.[1] ||
		"utf-8";
	try {
		return new TextDecoder(said).decode(body);
	} catch {
		return body.toString("utf8");
	}
}
export async function getJson(address: string, signal?: AbortSignal): Promise<unknown> {
	const limits = { max: 8 * 1024 * 1024, timeout: 12_000, accept: "application/json" };
	return JSON.parse((await get(address, limits, signal)).body.toString("utf8"));
}
export async function getText(
	address: string,
	signal?: AbortSignal,
	{ max = 2 * 1024 * 1024, robots = false }: { readonly max?: number; readonly robots?: boolean } = {},
) {
	const limits = { max, robots, timeout: 12_000, accept: "text/html,application/xml,*/*" };
	const { body, charset, url } = await get(address, limits, signal);
	return { text: textOf(body, charset), url };
}

export type Step = {
	readonly status: number;
	readonly type: string;
	readonly body: Buffer;
	readonly location?: string | undefined;
	readonly charset?: string;
	/** `Retry-After`, and when GitHub's hour starts again once it ran out (in seconds). */
	readonly retry?: string | undefined;
	readonly reset?: string | undefined;
};
/** What takes as long as a name server likes, within the time there is. */
function within<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
	return new Promise((resolve, reject) => {
		const end = () => reject(signal.reason as Error);
		if (signal.aborted) return end();
		signal.addEventListener("abort", end, { once: true });
		work.then(resolve, reject).finally(() => signal.removeEventListener("abort", end));
	});
}
async function ask(url: URL, { max, accept = "*/*" }: Limits, signal: AbortSignal): Promise<Step> {
	const all = await within((world().lookup ?? lookup)(url.hostname, { all: true }), signal);
	if (all.length === 0 || !all.every(({ address }) => isPublic(address))) throw new Error("feed: not public");
	const { address } = all.find(({ family }) => family === 4) ?? all[0]!;
	return new Promise((resolve, reject) => {
		const sent = request(
			{
				...{ host: address, port: 443, servername: url.hostname, path: `${url.pathname}${url.search}` },
				headers: { host: url.host, accept, "accept-encoding": "gzip, br", "user-agent": AGENT },
				...{ agent: false, signal },
			},
			(answer) => {
				const parts: Buffer[] = [];
				let size = 0;
				if (Number(answer.headers["content-length"] ?? 0) > max) answer.destroy(new Error("feed: too big"));
				answer.on("data", (part: Buffer) => {
					size += part.length;
					if (size > max) answer.destroy(new Error("feed: too big"));
					else parts.push(part);
				});
				answer.on("error", reject);
				answer.on("end", () => {
					try {
						const { headers } = answer;
						resolve({
							retry: headers["retry-after"],
							reset:
								headers["x-ratelimit-remaining"] === "0"
									? String(headers["x-ratelimit-reset"] ?? "")
									: undefined,
							charset: /charset\s*=\s*"?([\w-]+)/i.exec(headers["content-type"] ?? "")?.[1] ?? "",
							status: answer.statusCode ?? 0,
							type: (answer.headers["content-type"] ?? "").split(";")[0]!.trim().toLowerCase(),
							location: answer.headers.location,
							body: opened(Buffer.concat(parts), answer.headers["content-encoding"], max),
						});
					} catch (error) {
						reject(error as Error);
					}
				});
			},
		);
		sent.on("error", reject);
		sent.end();
	});
}
/** What was packed, never more than `max` once out. */
function opened(body: Buffer, how: string | undefined, max: number): Buffer {
	const to = { maxOutputLength: max };
	if (how === "gzip" || how === "x-gzip") return gunzipSync(body, to);
	if (how === "br") return brotliDecompressSync(body, to);
	return how === "deflate" ? inflateSync(body, to) : body;
}
