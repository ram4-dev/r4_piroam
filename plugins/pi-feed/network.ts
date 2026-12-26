// The one way out. What it asks for is named by the person or by a stranger's post, and none may lead Pi into the
// network it stands in: the name is resolved here, every address it has must be public, and the connection goes to the
// address that was checked, so a second answer from the DNS changes nothing. HTTPS only, always verified; no cookie, no
// sign-in, and no more than `max` bytes.

import { lookup } from "node:dns/promises";
import { request } from "node:https";
import { BlockList, isIP } from "node:net";
import { brotliDecompressSync, gunzipSync, inflateSync } from "node:zlib";
import { world } from "./world.ts";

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
	try {
		const url = new URL(text, base);
		if (url.protocol === "http:") url.protocol = "https:";
		const plain = url.protocol === "https:" && url.username === "" && url.password === "" && url.port === "";
		return plain && isHostName(url.hostname) ? url : undefined;
	} catch {
		return undefined;
	}
}

export type Limits = { readonly max: number; readonly timeout: number; readonly accept?: string };
export type Answered = { readonly status: number; readonly type: string; readonly body: Buffer; readonly url: URL };
const HOPS = 4;
const AGENT = "pi-feed/0.1 (+https://github.com/ram4-dev/rstack-pi-roam-plugins)";

/** Asks for `address` and follows where it leads, each step checked as the first; fails with no words of the site's. */
export async function get(address: string, limits: Limits, signal?: AbortSignal): Promise<Answered> {
	let url = publicUrl(address);
	const ends = AbortSignal.any([AbortSignal.timeout(limits.timeout), ...(signal === undefined ? [] : [signal])]);
	for (let hop = 0; hop <= HOPS; hop += 1) {
		if (url === undefined) throw new Error("feed: not a public address");
		const { status, type, body, location } = await (world().ask ?? ask)(url, limits, ends);
		if (status >= 300 && status < 400 && location !== undefined) {
			url = publicUrl(location, url.href);
			continue;
		}
		if (status !== 200) throw new Error(`feed: answered ${status}`);
		return { status, type, body, url };
	}
	throw new Error("feed: sent around too long");
}
export async function getJson(address: string, signal?: AbortSignal): Promise<unknown> {
	const limits = { max: 8 * 1024 * 1024, timeout: 12_000, accept: "application/json" };
	return JSON.parse((await get(address, limits, signal)).body.toString("utf8"));
}
export async function getText(address: string, signal?: AbortSignal, max = 2 * 1024 * 1024) {
	const { body, url } = await get(address, { max, timeout: 12_000, accept: "text/html,application/xml,*/*" }, signal);
	return { text: body.toString("utf8"), url };
}

export type Step = {
	readonly status: number;
	readonly type: string;
	readonly body: Buffer;
	readonly location?: string | undefined;
};
async function ask(url: URL, { max, accept = "*/*" }: Limits, signal: AbortSignal): Promise<Step> {
	const all = await lookup(url.hostname, { all: true });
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
						resolve({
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
