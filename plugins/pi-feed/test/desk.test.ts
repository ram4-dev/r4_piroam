// What must hold when things go wrong: a disk that can't be written, a Pi that dies half way, a model that fails, and
// sites that ask to be left alone. The desk itself, on a real database, without a Pi around it.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, it } from "node:test";
import type { PersonId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import type { Asked } from "../ask.ts";
import type { Settings } from "../contract.ts";
import { Desk, FIRST } from "../desk.ts";
import { guess, type Said } from "../model.ts";
import { forgetWaits, get, getText } from "../network.ts";
import { lets, rulesIn } from "../robots.ts";
import type { KeptHelpers, KeptMark, KeptSettings } from "../store.ts";
import { FeedError, Silent } from "../trouble.ts";
import { setWorld, type World, world } from "../world.ts";
import { blue, outside, png } from "./world.ts";

const ANA = "ana" as PersonId;
let folder: string;
let out: ReturnType<typeof outside>;
const loud: unknown[] = [];
const unheard = (error: unknown) => void loud.push(error);
beforeEach(() => {
	folder = mkdtempSync(join(tmpdir(), "feed-desk-"));
	out = outside();
	process.on("unhandledRejection", unheard);
	out.state.posts["ana.bsky.social"] = [blue("uno", "Uno"), blue("dos", "Dos", { minutes: 20 })];
});
afterEach(async () => {
	await new Promise((resolve) => setTimeout(resolve, 20));
	process.off("unhandledRejection", unheard);
	forgetWaits();
	out.close();
	rmSync(folder, { recursive: true, force: true });
	assert.deepEqual(loud.splice(0), [], "what nobody hears takes Pi's server down");
});
const change = (part: Partial<World>) => setWorld({ ...world(), ...part });

const MODEL = { provider: "p", model: "m", thinking: "off" } as never;
async function desk(part: Partial<Settings> = {}, ask?: (asked: Asked, signal: AbortSignal) => Promise<Said>) {
	const kept: KeptSettings[] = [];
	const marks: KeptMark[] = [];
	const helpers: KeptHelpers[] = [];
	const make = () =>
		new Desk({
			cacheDir: folder,
			keep: {
				settings: async () => kept,
				change: async (row) => void kept.splice(0, 1, row),
				marks: async () => marks,
				mark: async (row) => void marks.push(row),
				unmark: async () => undefined,
				helpers: async () => helpers,
				keepHelpers: async (row) => void helpers.splice(0, 1, row),
			},
			ask: async (_row, asked, signal) => (ask === undefined ? { text: "[]", tokens: 10 } : ask(asked, signal)),
			changed: () => undefined,
			chose: async () => undefined,
			held: async () => false,
		});
	const one = make();
	const value: Settings = { ...FIRST, on: false, sources: ["@ana.bsky.social"], ...part };
	await one.change(ANA, "w" as WorkspaceId, value);
	const done = async (of = one) => {
		for (let tries = 0; of.mine(ANA).working; tries += 1) {
			assert.ok(tries < 800, "it ends");
			await new Promise((resolve) => setTimeout(resolve, 10));
		}
		return of.mine(ANA);
	};
	return { one, make, done, value };
}
const other = () => new DatabaseSync(join(folder, "ram4.feed", "posts.db"));

it("asks for nothing when what it does can't be written down, and Pi goes on", { timeout: 60_000 }, async () => {
	let asked = 0;
	const { one, done } = await desk({ model: MODEL, on: true, times: ["00:00"] }, async () => {
		asked += 1;
		return { text: "[]", tokens: 10 };
	});
	await done();
	const [requests, questions] = [out.state.asked.length, asked];
	assert.ok(requests > 0 && questions > 0);

	// Somebody holds the database: every write fails, as with a full disk.
	const holds = other();
	holds.exec("BEGIN IMMEDIATE");
	one.refresh(ANA);
	const stuck = await done();
	assert.equal(stuck.trouble, "disk");
	assert.deepEqual([out.state.asked.length, asked], [requests, questions], "nothing was asked for");
	assert.equal((await one.suggest(ANA)).trouble, "disk");
	assert.equal(asked, questions);
	// Its hour comes, minute after minute: it isn't tried each time.
	const day = Date.now() + 86_400_000;
	change({ now: () => day });
	one.due();
	await done();
	for (let minute = 0; minute < 5; minute += 1) one.due();
	assert.equal(one.mine(ANA).working, false);
	holds.exec("ROLLBACK");
	holds.close();
	assert.equal(one.refresh(ANA), true);
	assert.equal((await done()).trouble, null);

	// It is full for hours: it goes on being told, and goes when the disk is well, with nobody asking for it.
	let clock = day + 3_600_000;
	change({ now: () => clock, free: () => 1_000_000 });
	one.refresh(ANA);
	assert.equal((await done()).trouble, "disk");
	const quiet = out.state.asked.length;
	for (let round = 0; round < 4; round += 1) {
		clock += 11 * 60_000;
		one.due();
		await new Promise((resolve) => setTimeout(resolve, 20));
		assert.equal(one.mine(ANA).trouble, "disk", `${round}`);
	}
	assert.equal(out.state.asked.length, quiet);
	change({ free: () => 1e12 });
	clock += 11 * 60_000;
	one.due();
	await new Promise((resolve) => setTimeout(resolve, 50));
	assert.equal(one.mine(ANA).trouble, null);
	change({ free: undefined });

	// And with a disk that is about to be full.
	change({ free: () => 1_000_000 });
	const before = out.state.asked.length;
	one.refresh(ANA);
	assert.equal((await done()).trouble, "disk");
	assert.equal(out.state.asked.length, before);
	await one.stop();
});

it("stops when the disk fills up half way, without asking the model again", { timeout: 60_000 }, async () => {
	let holds: DatabaseSync | undefined;
	let asked = 0;
	const { one, done } = await desk({ model: MODEL }, async () => {
		asked += 1;
		holds = other();
		holds.exec("BEGIN IMMEDIATE");
		return { text: "[]", tokens: 10 };
	});
	one.refresh(ANA);
	assert.equal((await done()).trouble, "disk");
	assert.equal(asked, 1);
	holds!.exec("ROLLBACK");
	holds!.close();
	await one.stop();
});

it("counts the tokens before asking, also when Pi dies, the model fails or many ask at once", async () => {
	const waiting: (() => void)[] = [];
	let fails = false;
	const heard: number[] = [];
	const { one, make, done, value } = await desk(
		{ model: MODEL, tokens: 20_000, projects: [{ name: "Karaoke", about: "Voices" }] },
		(asked) => {
			heard.push(guess(asked.system + asked.text));
			if (fails) return Promise.reject(new FeedError("model"));
			return new Promise<Said>((_resolve, reject) => waiting.push(() => reject(new FeedError("model"))));
		},
	);
	// Ten presses of «Suggest»: one question, and it is counted while it is still asked.
	const presses = Array.from({ length: 10 }, () => one.suggest(ANA));
	await new Promise((resolve) => setTimeout(resolve, 20));
	assert.equal(heard.length, 1);
	const taken = (await one.about(ANA)).used;
	assert.ok(taken >= heard[0]! + 1_000, `${taken} of ${heard[0]}`);

	// Another Pi starts on what this one, killed there, had written.
	const next = make();
	await next.start();
	assert.equal((await next.about(ANA)).used, taken);
	await next.stop();

	// The model fails: it may have been charged.
	waiting.shift()!();
	for (const each of await Promise.all(presses)) assert.equal(each.trouble, "model");
	assert.equal((await one.about(ANA)).used, taken);

	// It goes on failing until there is no room for one more, and then it isn't asked.
	for (let tries = 0; tries < 40; tries += 1) {
		const said = one.suggest(ANA);
		await new Promise((resolve) => setTimeout(resolve, 5));
		waiting.shift()?.();
		if ((await said).trouble === "tokens") break;
	}
	const { used } = await one.about(ANA);
	assert.ok(used <= value.tokens && used > value.tokens * 0.8, String(used));
	assert.equal((await one.suggest(ANA)).trouble, "tokens");
	fails = true;
	one.refresh(ANA);
	await done();
	const after = (await one.about(ANA)).used;
	assert.ok(after >= used && after <= value.tokens, String(after));
	await one.stop();
});

it("gives back what was never asked, and settles what it took", async () => {
	let answer: () => Promise<Said> = async () => ({ text: "[]", tokens: 123 });
	const { one } = await desk({ model: MODEL }, () => answer());
	await one.suggest(ANA);
	assert.equal((await one.about(ANA)).used, 123);
	answer = async () => {
		throw new FeedError("noModel");
	};
	assert.equal((await one.suggest(ANA)).trouble, "noModel");
	assert.equal((await one.about(ANA)).used, 123);
	await one.stop();
});

it("leaves a site alone for as long as it says, also when asked to look and after a restart", async () => {
	let at = Date.now();
	change({ now: () => at });
	const feed = "https://api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed";
	out.state.also[feed] = () => ({ status: 429, type: "", body: Buffer.alloc(0), retry: "600" });
	const { one, make, done } = await desk();
	const asked = () => out.state.asked.filter((each) => each.startsWith(feed)).length;
	one.refresh(ANA);
	assert.equal((await done()).trouble, "sources");
	assert.equal(asked(), 1);
	delete out.state.also[feed];
	one.refresh(ANA);
	await done();
	assert.equal((await one.check("@ana.bsky.social")).found, -1);
	assert.equal(asked(), 1, "not by «Look now», nor by «Check»");
	await one.stop();

	forgetWaits();
	const next = make();
	await next.start();
	next.refresh(ANA);
	await done(next);
	assert.equal(asked(), 1, "nor after a restart");
	at += 601_000;
	next.refresh(ANA);
	assert.equal((await done(next)).trouble, null);
	assert.equal(asked(), 2);
	await next.stop();

	// A date, GitHub's own way, and a 429 that says nothing.
	const until = async (step: object, before: number, after: number, host = "site.com") => {
		forgetWaits();
		let requests = 0;
		change({
			ask: async () => {
				requests += 1;
				return requests === 1
					? { status: 429, type: "", body: Buffer.alloc(0), ...step }
					: { status: 200, type: "", body: Buffer.from("x") };
			},
		});
		const limits = { max: 10, timeout: 1_000 };
		const from = at;
		await assert.rejects(get(`https://${host}/a`, limits));
		at = from + before;
		await assert.rejects(get(`https://${host}/b`, limits), /asked to wait/);
		await get("https://another.com/", limits);
		at = from + after;
		await get(`https://${host}/b`, limits);
		assert.equal(requests, 3);
	};
	at = Math.ceil(at / 1_000) * 1_000;
	await until({ retry: new Date(at + 3_600_000).toUTCString() }, 3_500_000, 3_700_000);
	await until({ status: 403, reset: String(at / 1_000 + 1_800) }, 1_700_000, 1_900_000);
	await until({}, 800_000, 1_000_000);
	// GitHub's second limit, that comes with nothing; of another site a 403 is only a no.
	await until({ status: 403 }, 55_000, 65_000, "api.github.com");
	forgetWaits();
	change({ ask: async () => ({ status: 403, type: "", body: Buffer.alloc(0) }) });
	for (let tries = 0; tries < 2; tries += 1) await assert.rejects(getText("https://site.com/"), /answered 403/);
	// The site keeps no hold over a year.
	await until({ retry: "99999999999" }, 6 * 86_400_000, 8 * 86_400_000);
});

it("opens no page of the sites that aren't read, nor where a robots.txt says no", async () => {
	const rss = (link: string) =>
		`<rss><channel><title>B</title><item><title>Post ${link}</title><link>${link}</link><pubDate>${new Date().toUTCString()}</pubDate></item></channel></rss>`;
	const step = (body: string, more: object = {}) => ({
		status: 200,
		type: "text/html",
		body: Buffer.from(body),
		...more,
	});
	const page = '<meta property="og:image" content="https://cdn.site.com/a.png">';
	const { also } = out.state;
	also["https://blog.com/feed.xml"] = () =>
		step(
			`<rss><channel><title>B</title>${[
				"https://www.reddit.com/r/a",
				"https://open.com/yes",
				"https://open.com/no/x",
				"https://short.com/x",
				"https://down.com/a",
			]
				.map((link) => /<item>[\s\S]*<\/item>/.exec(rss(link))![0])
				.join("")}</channel></rss>`,
		);
	also["https://open.com/robots.txt"] = () => step("User-agent: *\nDisallow: /no/\n");
	also["https://open.com/"] = () => step(page);
	also["https://down.com/robots.txt"] = () => ({ status: 500, type: "", body: Buffer.alloc(0) });
	// A short address that leads to one of them.
	also["https://short.com/x"] = () => step("", { status: 302, location: "https://x.com/somebody" });
	const { one, done } = await desk({ sources: ["https://blog.com/feed.xml"] });
	one.refresh(ANA);
	await done();
	const { asked } = out.state;
	assert.equal(asked.filter((each) => each.startsWith("https://blog.com/feed")).length, 1);
	assert.ok(asked.includes("https://open.com/yes"));
	assert.ok(asked.includes("https://cdn.site.com/a.png"));
	assert.ok(asked.includes("https://short.com/x"));
	for (const bad of ["https://open.com/no/x", "https://down.com/a"]) assert.ok(!asked.includes(bad), bad);
	assert.deepEqual(
		asked.filter((each) => /reddit|x\.com\/some/.test(each)),
		[],
	);
	assert.equal((await one.order(ANA, { tab: "you", name: "" })).length, 5, "the posts are there all the same");
	for (const site of [
		"reddit.com",
		"old.reddit.com",
		"x.com",
		"t.co",
		"www.linkedin.com",
		"m.facebook.com",
		"lnkd.in",
	])
		await assert.rejects(getText(`https://${site}/a`), /isn't read/, site);
	await one.stop();

	const rules = rulesIn(
		"User-agent: a\nUser-agent: *\nDisallow: /\nAllow: /p/*.html$\n\nUser-agent: Pi-Feed\nDisallow: /x # y\nAllow: /x/y",
	);
	assert.deepEqual([lets(rules, "/a"), lets(rules, "/x/a"), lets(rules, "/x/y/z")], [true, false, true]);
	const all = rulesIn("User-agent: a\nUser-agent: *\nDisallow: /\nAllow: /p/*.html$");
	assert.deepEqual([lets(all, "/p/a.html"), lets(all, "/p/a.html?x"), lets(all, "/")], [true, false, false]);
	const slow = rulesIn(`User-agent: *\nDisallow: /${"*a".repeat(20_000)}b`);
	const from = performance.now();
	lets(slow, `/${"a".repeat(100_000)}`);
	assert.ok(performance.now() - from < 1_000);
});

it("keeps within the disk it may take while it looks, and one source down is told", { timeout: 60_000 }, async () => {
	const MB = 1024 * 1024;
	out.state.also["https://cdn.bsky.app/img/big"] = () => {
		const body = Buffer.alloc(3 * MB, out.state.asked.length % 250);
		png(2, 2, [1, 2, 3]).copy(body);
		return { status: 200, type: "image/png", body };
	};
	const files = join(folder, "ram4.feed");
	let most = 0;
	const size = () =>
		(readdirSync(files, { recursive: true }) as string[])
			.filter((name) => /\.(png|new)$/.test(name))
			.reduce((sum, name) => sum + (statSync(join(files, name), { throwIfNoEntry: false })?.size ?? 0), 0);
	const { one, done } = await desk({ disk: 20, each: 40, sources: ["@ana.bsky.social", "https://gone.com/feed.xml"] });
	for (let round = 0; round < 3; round += 1) {
		out.state.posts["ana.bsky.social"] = Array.from({ length: 15 }, (_, n) =>
			blue(`g${round}-${n}`, `Big ${round} ${n}`, {
				embed: { images: [{ thumb: `https://cdn.bsky.app/img/big${round}-${n}.jpg`, alt: "" }] },
			}),
		);
		const watch = setInterval(() => {
			most = Math.max(most, size());
		}, 2);
		one.refresh(ANA);
		const { trouble, failed } = await done();
		clearInterval(watch);
		assert.deepEqual([trouble, failed], [null, ["gone.com"]]);
		// Settings open at any moment, and take nothing that is still coming.
		await one.about(ANA);
	}
	assert.ok(most > 10 * MB && most <= 20 * MB, `${most / MB} MB at the most`);
	const ids = await one.order(ANA, { tab: "you", name: "" });
	const posts = await one.posts(ANA, ids);
	assert.ok(posts.some(({ pictures, text }) => pictures.length > 0 && text.startsWith("Big 2")));
	for (const { pictures } of posts)
		for (const { media } of pictures) assert.ok(statSync(one.file(ANA, media)!).size > 0);
	await one.stop();
});

const BY = { session: "s", name: "Principal", run: "" };
const PLACE = "w" as WorkspaceId;
it("counts the last 24 hours, whatever zone or model is chosen, by an agent or by the person", async () => {
	let at = Date.UTC(2026, 11, 27, 12);
	change({ now: () => at });
	const { one, value } = await desk({ model: MODEL, tokens: 20_000, zone: "UTC" }, async () => ({
		text: "[]",
		tokens: 6_500,
	}));
	for (let tries = 0; tries < 3; tries += 1) assert.equal((await one.suggest(ANA)).trouble, null);
	const { used } = await one.about(ANA);
	assert.equal(used, 19_500);
	const full = async (what: string) => {
		assert.equal((await one.suggest(ANA)).trouble, "tokens", what);
		assert.equal((await one.about(ANA)).used, used, what);
	};
	await full("in its own zone");
	// Where it is another day: fourteen hours ahead, and eleven behind.
	for (const zone of ["Pacific/Kiritimati", "Pacific/Pago_Pago", "UTC"]) {
		await one.setPlan(ANA, PLACE, BY, { zone });
		await full(`an agent chose ${zone}`);
		await one.save(ANA, PLACE, { ...value, zone });
		await full(`the person chose ${zone}`);
	}
	at += 23 * 3_600_000;
	await full("the next day by the clock");
	at += 2 * 3_600_000;
	assert.equal((await one.suggest(ANA)).trouble, null, "24 hours later");
	await one.stop();
});

it("lets no agent look again in five minutes, by any way there is", async () => {
	let at = Date.UTC(2026, 11, 27, 12);
	change({ now: () => at });
	const { one, done } = await desk({ on: true, times: ["03:00"] });
	await done();
	const looks = () => out.state.asked.filter((each) => each.includes("getAuthorFeed")).length;
	assert.equal(looks(), 1);
	at += 60_000;
	assert.equal(one.lookNow(ANA), false);
	// Without sources and with them again, it would look as the first time.
	for (let tries = 0; tries < 3; tries += 1) {
		await one.setPlan(ANA, PLACE, BY, { sources: [] });
		await one.setPlan(ANA, PLACE, BY, { sources: ["@ana.bsky.social"] });
		await done();
	}
	assert.equal(looks(), 1, "emptied and filled again");
	// And its hour is always the minute that comes, or that of another zone.
	const clock = (zone: string) =>
		new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", minute: "2-digit" }).format(at);
	await one.looked(ANA);
	for (let minute = 0; minute < 14; minute += 1) {
		at += 60_000;
		const zone = minute % 2 === 0 ? "UTC" : "Asia/Tokyo";
		await one.setPlan(ANA, PLACE, BY, { times: [clock(zone)], zone });
		one.due();
		await done();
	}
	assert.ok(looks() <= 4, `${looks()} looks in 15 minutes`);
	// The person's own hand waits for nobody.
	const before = looks();
	one.refresh(ANA);
	await done();
	assert.equal(looks(), before + 1);
	await one.stop();
});

it("takes back only what the agent did, as one for each of its turns", async () => {
	const K = { name: "Karaoke", about: "Voices" };
	const { one, value } = await desk({ on: false, projects: [K], each: 15, sources: ["@a.dev", "@b.dev"] });
	const now = () => one.settings(ANA);
	const turn = { ...BY, run: "1" };
	await one.setPlan(ANA, PLACE, turn, { sources: ["@b.dev", "@c.dev"], each: 20 });
	await one.setPlan(ANA, PLACE, turn, {
		sources: ["@b.dev", "@c.dev", "@d.dev"],
		projects: [
			{ ...K, about: "Songs" },
			{ name: "Agent", about: "" },
		],
	});
	const { last } = one.helpers(ANA);
	assert.deepEqual(last!.what, ["projects", "sources", "each"], "one change");
	// Since then the person followed one, wrote a project of theirs and chose how many.
	await one.follow(ANA, "bluesky:mine.dev", true);
	await one.save(ANA, PLACE, { ...now(), each: 30, projects: [...now().projects, { name: "Mine", about: "x" }] });
	assert.deepEqual(one.helpers(ANA).last!.what, ["projects", "sources"], "how many is the person's by now");
	assert.equal(await one.undoHelper(ANA, one.helpers(ANA).last!.id), true);
	assert.deepEqual(new Set(now().sources), new Set(["@a.dev", "@b.dev", "@mine.dev"]));
	assert.deepEqual(now().projects, [K, { name: "Mine", about: "x" }]);
	assert.equal(now().each, 30);
	assert.equal(one.helpers(ANA).last, null);

	// Another turn is another change; and one that ends where it began is none.
	await one.save(ANA, PLACE, value);
	await one.setPlan(ANA, PLACE, { ...BY, run: "2" }, { each: 21 });
	await one.setPlan(ANA, PLACE, { ...BY, run: "3" }, { each: 22 });
	await one.undoHelper(ANA, one.helpers(ANA).last!.id);
	assert.equal(now().each, 21);
	await one.undoHelper(ANA, one.helpers(ANA).last!.id);
	assert.deepEqual(now(), value);
	await one.setPlan(ANA, PLACE, { ...BY, run: "4" }, { each: 21 });
	await one.setPlan(ANA, PLACE, { ...BY, run: "4" }, { each: 15 });
	assert.equal(one.helpers(ANA).last, null);
	await one.stop();
});

it("goes on with the model chosen meanwhile, and holds nothing against the one before", async () => {
	const OTHER = { provider: "p", model: "other", thinking: "off" } as never;
	let calls = 0;
	const { one, done, value } = await desk({ model: MODEL }, async () => {
		calls += 1;
		if (calls === 1) {
			await one.save(ANA, PLACE, { ...value, model: OTHER });
			throw new Silent();
		}
		return { text: "[]", tokens: 10 };
	});
	one.refresh(ANA);
	assert.equal((await done()).trouble, null);
	assert.ok(calls > 1);
	await one.save(ANA, PLACE, value);
	const before = calls;
	assert.equal((await one.suggest(ANA)).trouble, null, "it doesn't rest");
	assert.equal(calls, before + 1);
	await one.stop();
});

it("opens what 0.1 kept, and says of the last look what an agent may know", async () => {
	const { one, make, done } = await desk({ model: MODEL });
	assert.equal(one.plan(ANA).last, null);
	one.refresh(ANA);
	await done();
	const { last, tokensUsed } = one.plan(ANA);
	assert.deepEqual([last!.posts, last!.noAnswer, last!.trouble], [2, [], null]);
	assert.ok(last!.tokens > 0 && last!.tokens === tokensUsed);
	assert.ok(!JSON.stringify(one.plan(ANA)).includes("Uno"), "no post");
	await one.stop();

	const old = other();
	old.exec(`ALTER TABLE states DROP COLUMN brought; ALTER TABLE states DROP COLUMN spent; DROP TABLE spent;
		ALTER TABLE states ADD COLUMN day TEXT; ALTER TABLE states ADD COLUMN tokens INTEGER;
		UPDATE states SET day = '2026-12-27', tokens = ${tokensUsed}; PRAGMA user_version = 2`);
	old.close();
	const next = make();
	await next.start();
	assert.equal((await next.order(ANA, { tab: "you", name: "" })).length, 2, "the posts are still there");
	assert.equal((await next.about(ANA)).used, tokensUsed);
	assert.equal(next.plan(ANA).last!.posts, 0);
	await next.stop();
});

it("doesn't look by itself when it was told not to, not even the first time", async () => {
	const { one } = await desk({ on: false });
	assert.equal(one.mine(ANA).working, false);
	assert.equal(out.state.asked.length, 0);
	await one.stop();
});

it("gives up on a name server that doesn't answer, within its time", async () => {
	change({ ask: undefined, lookup: () => new Promise(() => undefined) } as never);
	const from = performance.now();
	await assert.rejects(get("https://site.com/", { max: 10, timeout: 200 }));
	assert.ok(performance.now() - from < 2_000);
});
