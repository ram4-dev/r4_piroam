// The visits and their bridges: what opens, what closes with what, and whose copy stays.
import assert from "node:assert/strict";
import { it } from "node:test";
import { type Kept, Visits } from "../visits.ts";

function world() {
	const forwards = new Set<string>();
	const copies = new Map<string, { rev: number; at: number; text: string }>();
	let id = 0;
	const key = (site: string, person: string) => `${site} ${person}`;
	const visits = new Visits({
		forward: async (port) => {
			const forward = `f${++id}`;
			forwards.add(forward);
			return { forward, url: `http://127.0.0.1:${port}` };
		},
		unforward: async (forward) => void forwards.delete(forward),
		copy: async (site, person) => copies.get(key(site, person)) ?? { rev: 0, text: "" },
		keep: async (site, person, text, base): Promise<Kept> => {
			const now = copies.get(key(site, person)) ?? { rev: 0, at: 0, text: "" };
			if (base !== -1 && base !== now.rev) return { kind: "newer", rev: now.rev, at: now.at };
			const next = { rev: now.rev + 1, at: 1_000 + now.rev, text };
			copies.set(key(site, person), next);
			return { kind: "kept", ...next };
		},
		changed: () => {},
		failed: (error) => assert.fail(String(error)),
	});
	const open = (visit: string, person = "ana", local = false) =>
		visits.open({
			...{ visit, site: "s", person, address: "https://game.example.com/play/", local },
			framers: ["https://pi.example.org"],
		});
	return { visits, forwards, copies, open };
}
/** A browser in a visit: it enters and holds its cookie. */
async function browser(address: string) {
	const { origin } = new URL(address);
	const first = await fetch(address, { redirect: "manual" });
	const cookie = first.headers.get("set-cookie")?.split(";")[0] ?? "";
	return {
		cookie,
		script: async () => (await fetch(`${origin}/__pi-web/keeper.js`, { headers: { cookie } })).text(),
		keep: async (copy: object) =>
			(
				await fetch(`${origin}/__pi-web/keep`, {
					method: "POST",
					headers: { cookie, "content-type": "application/json" },
					body: JSON.stringify(copy),
				})
			).status,
	};
}
const settled = () => new Promise((resolve) => setTimeout(resolve, 20));

it("each panel has a bridge of its own, that closes with it and leaves the others alone", async () => {
	const { visits, forwards, open } = world();
	const [one, two, his] = [await open("1"), await open("2"), await open("3", "beto")];
	assert.equal(new Set([one, two, his].map(({ url }) => new URL(url).origin)).size, 3);
	assert.equal(forwards.size, 3);
	const mine = await browser(one.url);
	const other = await browser(two.url);
	assert.notEqual(mine.cookie.split("=")[0], other.cookie.split("=")[0], "nor do they share a cookie");
	visits.end("1", "beto");
	assert.equal(visits.shown("1", "ana").run, one.run, "nobody ends another's");
	await assert.rejects(open("1", "beto"));
	visits.end("1", "ana");
	assert.equal(await other.keep({ game: "goes on" }), 200, "the other panel of the same person");
	await assert.rejects(fetch(one.url));
	await settled();
	assert.equal(forwards.size, 2);
	await visits.stop();
	assert.equal(forwards.size, 0);
	await assert.rejects(fetch(his.url));
	await assert.rejects(open("4"));
});

it("what a panel still had when its bridge went is kept, over nothing newer unless told", async () => {
	const { visits, copies } = world();
	assert.equal(await visits.rescue("s", "ana", '{"game":"1"}', 0), 0);
	assert.equal(await visits.rescue("s", "ana", '{"game":"late"}', 0), 1_000);
	assert.equal(copies.get("s ana")?.text, '{"game":"1"}');
	assert.equal(await visits.rescue("s", "ana", '{"game":"late"}', -1), 0);
	assert.equal(copies.get("s ana")?.text, '{"game":"late"}');
	await assert.rejects(visits.rescue("s", "ana", "[1]", -1));
});

it("one on this machine never goes out", async () => {
	const { visits, forwards, open } = world();
	assert.match((await open("1", "ana", true)).url, /^http:\/\/s[0-9a-f]{12}\.localhost:\d+\//);
	assert.equal(forwards.size, 0);
	await visits.stop();
});

it("what one panel saved is there in the next", async () => {
	const { visits, open } = world();
	const first = await browser((await open("1")).url);
	assert.match(await first.script(), /const copy = null/, "nothing yet: what is in the browser stays");
	assert.equal(await first.keep({ game: "</script>1" }), 200);
	visits.end("1");
	const next = await browser((await open("2")).url);
	assert.match(await next.script(), /const copy = \{"game":"\\u003c\/script>1"\}/);
	assert.match(await next.script(), /const copy = null/, "another page of the visit keeps what it has");
	assert.equal(await next.keep([1]), 400);
	assert.equal(await next.keep({ game: 1 }), 400);
	await visits.stop();
});

it("a device behind doesn't step on a newer copy until the person says so", async () => {
	const { visits, copies, open } = world();
	const [home, work] = [await browser((await open("1")).url), await browser((await open("2")).url)];
	await home.script();
	await work.script();
	assert.equal(await home.keep({ game: "home" }), 200);
	assert.equal(await work.keep({ game: "work" }), 409);
	assert.equal(await work.keep({ game: "work, later" }), 409);
	assert.equal(copies.get("s ana")?.text, '{"game":"home"}');
	assert.equal(visits.shown("2", "ana").newer, 1_000);
	assert.equal(visits.shown("1", "ana").newer, 0);
	await visits.keepThis("2", "beto");
	assert.equal(copies.get("s ana")?.text, '{"game":"home"}', "not another's to say");
	await visits.keepThis("2", "ana");
	assert.equal(copies.get("s ana")?.text, '{"game":"work, later"}');
	assert.equal(visits.shown("2", "ana").newer, 0);
	assert.equal(await work.keep({ game: "work, again" }), 200);
	assert.equal(await home.keep({ game: "home, again" }), 409, "now it is the other one's turn to be asked");
	// The newer one: it is opened again.
	const again = await browser((await open("1")).url);
	assert.match(await again.script(), /work, again/);
	assert.equal(visits.shown("1", "ana").newer, 0);
	await visits.stop();
});
