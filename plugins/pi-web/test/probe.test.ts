// How a site is found to be seen, by what it answers.
import assert from "node:assert/strict";
import type { ServerResponse } from "node:http";
import { it } from "node:test";
import { framable, probe, signsIn } from "../probe.ts";
import { DENIES, HOST, site } from "./site.ts";

it("by itself, through the bridge, or only outside", async () => {
	const says =
		(status: number, headers: Record<string, string>, body = "<p>hello") =>
		(_asked: unknown, answer: ServerResponse) =>
			void answer.writeHead(status, headers).end(body);
	const there = await site({
		"/open": says(200, {}),
		"/sign-in": says(200, DENIES, '<form><input name="a"><input name="b" type="password"></form>'),
		"/locked": says(401, DENIES),
		"/www": says(301, { location: `https://www.${HOST}/play/` }),
		"/private": says(302, { location: "https://127.0.0.1/" }),
		"/broken": says(500, {}),
	});
	try {
		const way = (path: string, host = HOST) => probe(`https://${host}${path}`, { ask: there.ask });
		const found = (way: string, address: string) => ({ kind: "found", way, address });
		assert.deepEqual(await way("/open"), found("direct", `https://${HOST}/open`));
		assert.deepEqual(await way("/play/"), found("bridge", `https://${HOST}/play/`));
		assert.deepEqual(await way("/sign-in"), found("outside", `https://${HOST}/sign-in`));
		assert.deepEqual(await way("/locked"), found("outside", `https://${HOST}/locked`));
		assert.deepEqual(await way("/play/", "mail.google.com"), found("outside", "https://mail.google.com/play/"));
		assert.deepEqual(await way("/www"), found("bridge", `https://www.${HOST}/play/`), "the same site");
		assert.deepEqual(await way("/away"), { kind: "elsewhere", host: "other.example.org" });
		assert.deepEqual(await way("/private"), { kind: "failed", status: 302 });
		assert.deepEqual(await way("/broken"), { kind: "failed", status: 500 });
		assert.deepEqual(
			await probe(`https://${HOST}/`, {
				resolve: (_host, done) => done(null, [{ address: "10.0.0.1", family: 4 }]),
			}),
			{ kind: "failed", status: 0 },
		);
	} finally {
		there.close();
	}
});

it("who may frame it, and where one signs in", () => {
	assert.equal(framable({ "content-security-policy": "frame-ancestors *", "x-frame-options": "DENY" }), true);
	assert.equal(framable({ "content-security-policy": "default-src 'self';frame-ancestors https://a.com" }), false);
	assert.equal(framable({ "x-frame-options": "DENY" }), false);
	for (const host of ["accounts.google.com", "www.paypal.com", "homebanking.example.com", "www.banco-x.com.ar"])
		assert.equal(signsIn(host), true, host);
	for (const host of ["example.com", "banksy.art", "www.chess.com"]) assert.equal(signsIn(host), false, host);
});
