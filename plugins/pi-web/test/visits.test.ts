// The visits and their bridges: what opens, what closes with what, and whose copy stays.
import assert from "node:assert/strict";
import { request } from "node:http";
import { it } from "node:test";
import { copyOf, type Outside, type Start, Visits } from "../visits.ts";
import { site } from "./site.ts";

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
/** As a browser asks: `fetch` keeps those headers for itself. */
const get = (url: string, headers: Record<string, string>) =>
	new Promise<number>((resolve, reject) => {
		request(url, { headers }, (answer) => {
			answer
				.resume()
				.on("end", () => resolve(answer.statusCode ?? 0))
				.on("error", reject);
		})
			.on("error", reject)
			.end();
	});
function world(outside: Outside = {}) {
	const forwards = new Set<string>();
	const copies = new Map<string, { rev: number; text: string }>();
	let id = 0;
	const key = (site: string, person: string) => `${site} ${person}`;
	const visits = new Visits({
		outside,
		forward: async (port) => {
			const forward = `f${++id}`;
			forwards.add(forward);
			return { forward, url: `http://127.0.0.1:${port}` };
		},
		unforward: async (forward) => void forwards.delete(forward),
		copy: async (site, person) => copies.get(key(site, person)) ?? { rev: 0, text: "" },
		changed: () => {},
		failed: (error) => assert.fail(String(error)),
	});
	const open = (visit: string, person = "ana", local = false, start?: Start) =>
		visits.open({
			start,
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
	assert.match(await other.script(), /const copy/, "the other panel of the same person");
	await assert.rejects(fetch(one.url));
	await settled();
	assert.equal(forwards.size, 2);
	await visits.stop();
	assert.equal(forwards.size, 0);
	await assert.rejects(fetch(his.url));
	await assert.rejects(open("4"));
});

it("one on this machine never goes out", async () => {
	const { visits, forwards, open } = world();
	assert.match((await open("1", "ana", true)).url, /^http:\/\/s[0-9a-f]{12}\.localhost:\d+\//);
	assert.equal(forwards.size, 0);
	await visits.stop();
});

it("what the bridge of an opening says is of that one: cut for the next, it is no failure of the next", async () => {
	const slow = await site({
		"/play/": (_asked, answer) => void setTimeout(() => answer.writeHead(200).end("hi"), 300),
	});
	const { visits, open } = world({ ask: slow.ask });
	const enter = async (url: string) => {
		const { headers } = await fetch(url, { redirect: "manual" });
		const cookie = headers.get("set-cookie")!.split(";")[0]!;
		const frame = {
			cookie,
			"sec-fetch-site": "cross-site",
			"sec-fetch-mode": "navigate",
			"sec-fetch-dest": "iframe",
		};
		return get(new URL("/play/", url).href, frame);
	};
	const first = enter((await open("1")).url).catch(() => "cut");
	await pause(120);
	const { url, run } = await open("1");
	assert.equal(await first, "cut");
	const second = enter(url);
	await pause(120);
	assert.deepEqual([visits.shown("1", "ana").run, visits.shown("1", "ana").failed], [run, ""]);
	assert.equal(await second, 200);
	assert.equal(visits.shown("1", "ana").came, true);
	await visits.stop();
	slow.close();
});

it("each opening has an address of its own, and the script with the copy, or with what it is told to start from", async () => {
	const { visits, copies, open } = world();
	const first = await open("1");
	const page = await browser(first.url);
	assert.equal(visits.shown("1", "ana").asked, false);
	assert.match(await page.script(), /const copy = \{\};/);
	assert.equal(visits.shown("1", "ana").asked, true);
	copies.set("s ana", { rev: 7, text: JSON.stringify({ game: "</script>1" }) });
	const second = await open("1");
	assert.notEqual(new URL(first.url).origin, new URL(second.url).origin);
	await assert.rejects(fetch(first.url));
	const script = await (await browser(second.url)).script();
	assert.match(script, /const copy = \{"game":"\\u003c\/script>1"\}/);
	assert.match(script, /tell\("got", \{ rev: 7 \}\)/);
	const third = await open("2", "ana", false, { text: '{"game":"huge"}', rev: 5 });
	const start = await (await browser(third.url)).script();
	assert.match(start, /"game":"huge"/);
	assert.match(start, /rev: 5/);
	await visits.stop();
	for (const bad of ["[1]", '{"a":1}', "null", "x"]) assert.throws(() => copyOf(bad));
});
