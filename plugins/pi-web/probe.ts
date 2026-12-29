// How a site can be seen inside Pi, asked of the site once as the person adds it: by itself, through the bridge, or only
// outside. Where one signs in with a password it never goes through the bridge.

import type { IncomingMessage } from "node:http";
import { request } from "node:https";
import { type Resolver, siteAgent, siteUrl } from "./network.ts";

export type Way = "direct" | "bridge" | "outside";
export type Found =
	| { readonly kind: "found"; readonly address: string; readonly way: Way }
	| { readonly kind: "elsewhere"; readonly host: string }
	| { readonly kind: "failed"; readonly status: number };

/** Where people sign in with what is worth stealing: known by name, whatever their page says. */
const SIGNS_IN = [
	/(^|\.)(google|gmail|youtube|live|outlook|office|microsoft|microsoftonline|icloud|apple|yahoo|proton|paypal|github|gitlab|facebook|instagram|whatsapp|linkedin|x|twitter|amazon|netflix|dropbox|slack|discord|binance|coinbase|stripe|wise|visa|mastercard)\.(com|me|net|co|es|com\.[a-z]{2})$/,
	/(^|\.)(mercadopago|mercadolibre)\./,
	/(^|\.)(afip|arca|anses)\.gob\.ar$/,
	/(^|[.-])(bank|banco|banking|homebanking|webmail|login|accounts?|auth|sso)([.-]|$)/,
];
export const signsIn = (host: string): boolean => SIGNS_IN.some((each) => each.test(host));

const READ = 256 * 1024;
const HOPS = 4;
const TIME_MS = 12_000;

/** Whether the site's own headers let any page frame it. */
export function framable(headers: IncomingMessage["headers"]): boolean {
	const said = String(headers["content-security-policy"] ?? "");
	const ancestors = [...said.matchAll(/(?:^|[;,])\s*frame-ancestors\s+([^;,]*)/gi)].map(([, who = ""]) => who.trim());
	// Where a policy says who may, `X-Frame-Options` counts for nothing.
	if (ancestors.length > 0)
		return ancestors.every((who) => who.split(/\s+/).some((each) => /^(\*|https:)$/.test(each)));
	return headers["x-frame-options"] === undefined;
}

const plain = (host: string): string => host.replace(/^www\./, "");

export type Outside = { readonly resolve?: Resolver; readonly ask?: typeof request };
export async function probe(address: string, { resolve, ask = request }: Outside = {}): Promise<Found> {
	const agent = siteAgent(resolve);
	const signal = AbortSignal.timeout(TIME_MS);
	const first = siteUrl(address);
	let url = first;
	try {
		for (let hop = 0; hop <= HOPS && url !== undefined; hop += 1) {
			const { status, headers, text } = await look(url, agent, signal, ask);
			if (status >= 300 && status < 400 && headers.location !== undefined) {
				const next = URL.parse(headers.location, url.href);
				const to = next === null ? undefined : siteUrl(next.href);
				if (to === undefined) return { kind: "failed", status };
				// `www.` or not is the same site; anything else is another one, and the person says whether they want it.
				if (plain(to.hostname) !== plain(first!.hostname)) return { kind: "elsewhere", host: to.hostname };
				url = to;
				continue;
			}
			const found = (way: Way): Found => ({ kind: "found", address: url!.href, way });
			if (status === 401 || signsIn(url.hostname)) return found("outside");
			if (status < 200 || status >= 300) return { kind: "failed", status };
			if (framable(headers)) return found("direct");
			return found(/<input\b[^>]*\btype\s*=\s*["']?password/i.test(text) ? "outside" : "bridge");
		}
	} catch {
		// Not there, not public, or too slow: the same to who asked.
	} finally {
		agent.destroy();
	}
	return { kind: "failed", status: 0 };
}

type Looked = { readonly status: number; readonly headers: IncomingMessage["headers"]; readonly text: string };
const look = (url: URL, agent: ReturnType<typeof siteAgent>, signal: AbortSignal, ask: typeof request) =>
	new Promise<Looked>((resolve, reject) => {
		const headers = {
			accept: "text/html,*/*;q=0.8",
			"accept-encoding": "identity",
			"user-agent": "Mozilla/5.0 (compatible; pi-web/0.1; +https://github.com/ram4-dev/rstack-pi-roam-plugins)",
		};
		const sent = ask(url, { agent, signal, headers }, (came) => {
			let text = "";
			const done = () => {
				resolve({ status: came.statusCode ?? 0, headers: came.headers, text });
				came.destroy();
			};
			came.setEncoding("latin1");
			came.on("data", (part: string) => {
				text += part;
				if (text.length >= READ) done();
			});
			came.on("end", done);
			came.on("error", reject);
		});
		sent.on("error", reject);
		sent.end();
	});
