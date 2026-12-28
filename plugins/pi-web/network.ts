// Who the bridge may speak to. The person names the site and the site's name says where it lives, so every connection
// looks the name up itself and goes to the address it checked: a private one, this machine or a cloud's metadata is
// refused, also when a later answer of the DNS changes. The same rule as the Feed's (`pi-feed/network.ts`).

import { type LookupAddress, lookup } from "node:dns";
import { Agent } from "node:https";
import { BlockList, isIP } from "node:net";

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

type Answer = (error: Error | null, address: string | LookupAddress[], family?: number) => void;
export type Resolver = (host: string, done: (error: Error | null, all: LookupAddress[]) => void) => void;
const byDns: Resolver = (host, done) => lookup(host, { all: true }, (error, all) => done(error, all ?? []));

/** A `lookup` for a socket that only answers public addresses: one private among them refuses the name whole. */
export function publicLookup(resolve: Resolver = byDns) {
	return (host: string, options: { readonly all?: boolean }, done: Answer): void =>
		resolve(host, (error, all) => {
			if (error !== null) return done(error, "");
			if (all.length === 0 || !all.every(({ address }) => isPublic(address)))
				return done(new Error("web: not a public address"), "");
			// The first is IPv4 where there is one: many servers have no way out by IPv6.
			const sorted = all.toSorted((a, b) => a.family - b.family);
			if (options.all === true) done(null, sorted);
			else done(null, sorted[0]!.address, sorted[0]!.family);
		});
}

/** The connections of one site: verified TLS, a few kept open, none to a private address. */
export const siteAgent = (resolve?: Resolver): Agent =>
	new Agent({
		keepAlive: true,
		maxSockets: 12,
		maxFreeSockets: 6,
		timeout: 30_000,
		lookup: publicLookup(resolve) as never,
	});

const NAME = /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/;
/** A name of the public DNS: no address, no `localhost`. */
export const isHostName = (name: string): boolean =>
	NAME.test(name) && !/\.(local|localhost|internal|lan|home|arpa|onion|test|invalid|example)$/.test(name);

/** What the person typed as an address that may be opened: HTTPS, a public name, no port, user or password. */
export function siteUrl(text: string): URL | undefined {
	const typed = text.trim();
	const url = URL.parse(/^[a-z][a-z0-9+.-]*:/i.test(typed) ? typed : `https://${typed}`);
	if (url === null) return undefined;
	if (url.protocol === "http:") url.protocol = "https:";
	const plain = url.protocol === "https:" && url.username === "" && url.password === "" && url.port === "";
	return plain && isHostName(url.hostname) ? url : undefined;
}

/**
 * Every address the bridge may be given, as a source of a page's policy. What carries it (Radius) makes a new name
 * each time, all of them right below one domain; a domain of one word (`https://*.com`) is never let in whole.
 */
export function siblingsOf(address: string): string {
	const url = new URL(address);
	const above = url.hostname.split(".").slice(1);
	return above.length < 2
		? url.origin
		: `${url.protocol}//*.${above.join(".")}${url.port === "" ? "" : `:${url.port}`}`;
}
