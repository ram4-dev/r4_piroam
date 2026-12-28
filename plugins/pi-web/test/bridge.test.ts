// The bridge alone, against a site on this machine: who gets in, what crosses and what doesn't.
import assert from "node:assert/strict";
import type { LookupAddress } from "node:dns";
import { get as ask, type IncomingHttpHeaders, request } from "node:http";
import { request as secure } from "node:https";
import { after, before, it } from "node:test";
import { gunzipSync } from "node:zlib";
import { Bridge, type BridgeOptions, type Host, LIMITS, policyOf } from "../bridge.ts";
import { KEEP_PATH, KEEPER_PATH } from "../keeper.ts";
import { isPublic, publicLookup, siblingsOf, siteUrl } from "../network.ts";
import { GAME, HOST, PACKED, site } from "./site.ts";

let there: Awaited<ReturnType<typeof site>>;
before(async () => {
	there = await site({
		"/slow": (_asked, answer) => void answer.writeHead(200, { "content-type": "text/plain" }).write("a"),
		"/silent": () => {},
		"/big": (_asked, answer) => void answer.writeHead(200).end(Buffer.alloc(200_000)),
		"/said-big": (_asked, answer) => void answer.writeHead(200, { "content-length": "900000000" }).write("a"),
	});
});
after(() => there.close());

type Got = { readonly status: number; readonly headers: IncomingHttpHeaders; readonly body: Buffer };
type Ask = { readonly method?: string; readonly headers?: Record<string, string>; readonly body?: string };
const PI = "https://pi.example.org";
const FRAME = { "sec-fetch-site": "cross-site", "sec-fetch-mode": "navigate", "sec-fetch-dest": "iframe" };

async function opened(options: Partial<BridgeOptions> = {}) {
	const kept: string[] = [];
	const told: string[] = [];
	const pi: Host = {
		entered: (visit) => void told.push(`entered ${visit}`),
		tooBig: (visit) => void told.push(`tooBig ${visit}`),
		came: (visit) => void told.push(`came ${visit}`),
		failed: (visit, why) => void told.push(`${why} ${visit}`),
		keeps: (visit) => void told.push(`keeps ${visit}`),
		script: async (visit) => `/* ${visit} */`,
		keep: async (_visit, body) => {
			kept.push(body);
			return kept.length;
		},
	};
	const bridge = new Bridge({ host: HOST, pi, ask: there.ask, ...options });
	const port = await bridge.listen();
	const go = (path: string, { method = "GET", headers = {}, body }: Ask = {}) =>
		new Promise<Got>((resolve, reject) => {
			const sent = request({ host: "127.0.0.1", port, path, method, headers, agent: false }, (answer) => {
				const parts: Buffer[] = [];
				answer.on("data", (part: Buffer) => parts.push(part));
				answer.on("end", () =>
					resolve({ status: answer.statusCode ?? 0, headers: answer.headers, body: Buffer.concat(parts) }),
				);
				answer.on("error", reject);
			});
			sent.on("error", reject);
			sent.end(body);
		});
	const enter = async (visit = "v1") => {
		const { headers } = await go(bridge.ticket(visit, [PI], "/play/"));
		return String(headers["set-cookie"]).split(";")[0]!;
	};
	return { bridge, port, go, enter, kept, told };
}

it("nothing is brought without a visit, and a ticket opens one visit only", async () => {
	const { bridge, go, told } = await opened();
	try {
		const before = there.asked.length;
		assert.equal((await go("/play/", { headers: FRAME })).status, 403);
		assert.equal((await go("/play/", { headers: { ...FRAME, cookie: "__Host-pi-web=guess" } })).status, 403);
		assert.equal((await go(KEEPER_PATH)).status, 403, "nor the copy");
		const ticket = bridge.ticket("v1", [PI], "/play/?x=1");
		const first = await go(ticket);
		assert.equal(first.status, 302);
		assert.equal(first.headers.location, "/play/?x=1");
		assert.match(
			String(first.headers["set-cookie"]),
			/^__Host-pi-web-[0-9a-f]{12}=.{40,}; .*Secure; HttpOnly; SameSite=None; Partitioned$/,
		);
		assert.equal((await go(ticket)).status, 403, "used");
		assert.deepEqual(told, ["entered v1"]);
		assert.equal(there.asked.length, before, "the site never heard of any of this");
	} finally {
		bridge.close();
	}
});

it("a ticket ends in a minute, and leads nowhere else", async () => {
	let at = 0;
	const { bridge, go } = await opened({ now: () => at });
	try {
		const late = bridge.ticket("v1", [PI], "/play/");
		at = 60_001;
		assert.equal((await go(late)).status, 403);
		assert.equal((await go(bridge.ticket("v2", [PI], "//other.example.org/x"))).headers.location, "/");
		assert.equal((await go(bridge.ticket("v3", [PI], "https://other.example.org/"))).headers.location, "/");
	} finally {
		bridge.close();
	}
});

it("a visit that ends opens nothing more, and what was coming is cut", async () => {
	const { bridge, go, enter, port } = await opened();
	try {
		const [one, two] = [await enter("v1"), await enter("v2")];
		const cut = new Promise((resolve) => {
			ask({ host: "127.0.0.1", port, path: "/slow", headers: { cookie: one } }, (answer) => {
				answer.on("data", () => bridge.end("v1"));
				answer.on("error", () => resolve("cut"));
				answer.on("end", () => resolve("ended"));
			}).on("error", () => resolve("cut"));
		});
		assert.equal(await cut, "cut");
		assert.equal((await go("/game.js", { headers: { cookie: one } })).status, 403);
		assert.equal((await go("/game.js", { headers: { cookie: two } })).status, 200, "the other one goes on");
	} finally {
		bridge.close();
	}
});

it("the page comes with the script after its doctype, and only what kept it out of a frame changed", async () => {
	const { bridge, go, enter } = await opened();
	try {
		const cookie = await enter();
		const headers = {
			...FRAME,
			cookie: `${cookie}; pi=secret`,
			"if-none-match": '"page"',
			authorization: "Bearer pi",
		};
		const { status, headers: said, body } = await go("/play/", { headers });
		assert.equal(status, 200);
		assert.equal(body.toString(), GAME.replace("<!DOCTYPE html>", `$&<script src="${KEEPER_PATH}"></script>`));
		assert.equal(said["x-frame-options"], undefined);
		assert.equal(said["content-security-policy"], `default-src 'self', frame-ancestors ${PI}`);
		assert.equal(said["set-cookie"], undefined);
		assert.equal(said["cache-control"], "no-store");
		const asked = there.asked.at(-1)!;
		assert.equal(asked.headers.host, HOST);
		for (const name of ["cookie", "authorization", "referer", "origin", "if-none-match"])
			assert.equal(asked.headers[name], undefined, name);
	} finally {
		bridge.close();
	}
});

it("everything else passes byte by byte, with the site's own caching", async () => {
	const { bridge, go, enter } = await opened();
	try {
		const cookie = await enter();
		const script = await go("/game.js", { headers: { cookie, "sec-fetch-site": "same-origin" } });
		assert.deepEqual([script.headers.etag, script.headers["cache-control"]], ['"one"', "max-age=60"]);
		const packed = await go("/packed.js", { headers: { cookie, "accept-encoding": "gzip" } });
		assert.deepEqual(packed.body, PACKED);
		assert.equal(gunzipSync(packed.body).length, 5_000);
	} finally {
		bridge.close();
	}
});

it("another page, a service worker and another way of asking are refused", async () => {
	const { bridge, go, enter, port } = await opened();
	try {
		const cookie = await enter();
		const status = async (headers: Record<string, string>, method = "GET") =>
			(await go("/game.js", { method, headers: { cookie, ...headers } })).status;
		assert.equal(await status({ "sec-fetch-site": "cross-site" }), 403);
		assert.equal(await status({ "sec-fetch-site": "same-site" }), 403, "another site's bridge");
		assert.equal(await status({ ...FRAME, "sec-fetch-dest": "document" }), 403, "in a tab of its own");
		assert.equal(await status({ "sec-fetch-site": "same-origin", "sec-fetch-dest": "serviceworker" }), 403);
		assert.equal(await status({}, "DELETE"), 405);
		assert.equal(await status({ host: `evil.example.org:${port}` }), 421, "a name pointed here");
		assert.equal(await status({ "content-length": "2000000" }, "POST").catch(() => 413), 413);
	} finally {
		bridge.close();
	}
});

it("it follows the site inside itself and nowhere else", async () => {
	const { bridge, go, enter } = await opened();
	try {
		const cookie = await enter();
		assert.equal((await go("/inside", { headers: { cookie } })).headers.location, "/play/?a=1");
		const away = await go("/away", { headers: { cookie } });
		assert.deepEqual([away.status, away.headers.location], [502, undefined]);
		// Whatever is asked, it is asked of the site.
		await go("//other.example.org/x", { headers: { cookie } });
		assert.equal(there.asked.at(-1)?.headers.host, HOST);
	} finally {
		bridge.close();
	}
});

it("an answer too big is cut, said or not", async () => {
	const { bridge, go, enter } = await opened({ limits: { answer: 100_000 } });
	try {
		const cookie = await enter();
		assert.equal((await go("/said-big", { headers: { cookie } })).status, 502);
		await assert.rejects(go("/big", { headers: { cookie } }));
	} finally {
		bridge.close();
	}
});

it("one that takes longer than it may is cut, and so many at once are the most", async () => {
	const { bridge, go, enter, port } = await opened({ limits: { whole: 300, atOnce: 1 } });
	try {
		const cookie = await enter();
		const start = Date.now();
		const slow = new Promise<number>((resolve) => {
			const cut = () => resolve(Date.now() - start);
			ask({ host: "127.0.0.1", port, path: "/slow", headers: { cookie } }, (answer) => {
				answer.resume().on("error", cut).on("end", cut);
			}).on("error", cut);
		});
		await new Promise((resolve) => setTimeout(resolve, 60));
		assert.equal((await go("/game.js", { headers: { cookie } })).status, 503);
		const lasted = await slow;
		assert.ok(lasted >= 250 && lasted < 2_000, `cut after ${lasted} ms`);
		assert.equal((await go("/game.js", { headers: { cookie } })).status, 200, "and there is room again");
	} finally {
		bridge.close();
	}
	const { answer, body, quiet, whole, atOnce, copy } = LIMITS;
	assert.deepEqual(
		[answer, body, copy].map((each) => each / 1024 / 1024),
		[64, 1, 4],
	);
	assert.deepEqual([quiet, whole, atOnce], [20_000, 180_000, 48], "as the README says");
});

it("the page that doesn't come is told to Pi, in the reader's words", async () => {
	const { bridge, go, enter, told } = await opened({ limits: { quiet: 100 } });
	try {
		const headers = { ...FRAME, cookie: await enter(), "accept-language": "es-AR,es;q=0.9" };
		assert.match((await go("/silent", { headers })).body.toString(), /no contesta/);
		assert.match(
			(await go("/away", { headers: { ...headers, "accept-language": "fr" } })).body.toString(),
			/leads to/,
		);
		assert.equal((await go("/play/", { headers })).status, 200);
		assert.deepEqual(told, ["entered v1", "down v1", "elsewhere v1", "came v1"]);
	} finally {
		bridge.close();
	}
});

it("the site's rules let the bridge's script in, and nothing else", () => {
	const own = { script: "https://b.org/k.js", keep: "https://b.org/keep", nonce: "N" };
	const policy = (said: string) => policyOf(said, [PI], own).replace(`, frame-ancestors ${PI}`, "");
	const same = "default-src 'self'; script-src 'self' 'nonce-a'";
	assert.equal(policy(same), same);
	assert.equal(policy("script-src 'nonce-a'"), "script-src 'nonce-a' https://b.org/k.js");
	assert.equal(
		policy("script-src 'nonce-a' 'strict-dynamic' 'self'; connect-src 'none'"),
		"script-src 'nonce-a' 'strict-dynamic' 'self' 'nonce-N'; connect-src https://b.org/keep",
	);
	assert.equal(
		policy("script-src 'unsafe-inline' https://cdn.org"),
		"script-src 'unsafe-inline' https://cdn.org https://b.org/k.js",
		"a nonce would turn off the site's own scripts",
	);
	assert.equal(
		policy("default-src 'none'; script-src-elem https://a.org"),
		"default-src 'none'; script-src-elem https://a.org https://b.org/k.js; connect-src https://b.org/keep",
	);
	assert.equal(
		policyOf("script-src 'nonce-a'", [PI]),
		`script-src 'nonce-a', frame-ancestors ${PI}`,
		"only in a page",
	);
});

it("a site that turns out to live in a private address is never reached", async () => {
	for (const all of [
		[{ address: "127.0.0.1", family: 4 }],
		[{ address: "169.254.169.254", family: 4 }],
		[
			{ address: "93.184.215.14", family: 4 },
			{ address: "10.0.0.7", family: 4 },
		],
		[{ address: "::ffff:127.0.0.1", family: 6 }],
	]) {
		const { bridge, go, enter } = await opened({ ask: secure, resolve: (_host, done) => done(null, all) });
		try {
			assert.equal((await go("/play/", { headers: { cookie: await enter() } })).status, 502);
		} finally {
			bridge.close();
		}
	}
	// Refused before anything is connected, not because nobody answers there.
	const looked = (all: LookupAddress[]) =>
		new Promise<string>((resolve) =>
			publicLookup((_host, done) => done(null, all))("a.com", {}, (error, address) =>
				resolve(error === null ? String(address) : error.message),
			),
		);
	const open = { address: "93.184.215.14", family: 4 };
	assert.equal(await looked([open]), open.address);
	assert.match(await looked([open, { address: "10.0.0.7", family: 4 }]), /not a public address/);
	assert.match(await looked([]), /not a public address/);
	for (const address of ["0.0.0.0", "100.100.1.1", "192.168.1.1", "::1", "fd00::1", "fe80::1", "64:ff9b::a00:1"])
		assert.equal(isPublic(address), false, address);
	assert.equal(isPublic("93.184.215.14"), true);
});

it("a copy is taken from the page only, and up to its size", async () => {
	const { bridge, go, enter, kept, told } = await opened({ limits: { copy: 50 } });
	try {
		const cookie = await enter();
		const send = async (body: string, headers: Record<string, string> = {}) =>
			(
				await go(KEEP_PATH, {
					method: "POST",
					body,
					headers: { cookie, "sec-fetch-site": "same-origin", "content-type": "application/json", ...headers },
				})
			).status;
		assert.equal(await send('{"a":"1"}'), 200);
		assert.equal(await send('{"a":"2"}', { "content-type": "text/plain" }), 400);
		assert.equal(await send('{"a":"2"}', { "sec-fetch-site": "cross-site" }), 403);
		assert.equal(await send(`{"a":"${"x".repeat(100)}"}`), 413);
		assert.deepEqual(kept, ['{"a":"1"}']);
		assert.deepEqual(told, ["entered v1", "tooBig v1"]);
	} finally {
		bridge.close();
	}
});

it("the rules read what the site and the person write", () => {
	assert.equal(policyOf(undefined, [PI]), `frame-ancestors ${PI}`);
	assert.equal(
		policyOf("sandbox; script-src 'self', frame-ancestors 'none'", [PI]),
		`script-src 'self', frame-ancestors ${PI}`,
	);
	assert.equal(siblingsOf("https://pub--a--b.relay.example.org"), "https://*.relay.example.org");
	assert.equal(siblingsOf("https://bridge.com"), "https://bridge.com", "never a whole ending");
	assert.equal(siteUrl("example.com/a?b#c")?.href, "https://example.com/a?b#c");
	assert.equal(siteUrl("http://example.com")?.href, "https://example.com/");
	for (const bad of [
		"",
		"localhost",
		"https://127.0.0.1",
		"https://a.local",
		"https://me:x@example.com",
		"https://example.com:8443",
		"javascript:alert(1)",
		"file:///etc/passwd",
		"https://[::1]/",
		"https://2130706433/",
	])
		assert.equal(siteUrl(bad), undefined, bad);
});
