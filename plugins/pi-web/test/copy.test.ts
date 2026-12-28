// `DESIGN.md`, case by case, without a page: a Pi that may be far, silent or gone, and browsers that outlive their tabs.
import assert from "node:assert/strict";
import { it } from "node:test";
import { type Answer, Copies, type Entry, type Journal, verdict } from "../copy.ts";
import { type Moved, Sender } from "../sender.ts";

const PATIENCE = 30;
const BIG = 100;
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const until = async (is: () => boolean, what: string) => {
	for (let n = 0; n < 400 && !is(); n += 1) await pause(5);
	assert.ok(is(), what);
};

const until2 = async (is: () => Promise<boolean>, what: string) => {
	const end = Date.now() + 15_000;
	while (!(await is())) assert.ok(Date.now() < end, what);
};

type Row = Entry & { readonly rev: number };
function pi() {
	const world = {
		row: undefined as Row | undefined,
		/** `silent`: what is sent gets there and nothing comes back. `cut`: it doesn't get there. `lost`: only the answer. */
		way: "open" as "open" | "silent" | "cut" | "lost",
		slow: 0,
		sent: 0,
		/** Saved from anywhere else. */
		other: (text: string) => {
			world.row = { by: "other", seq: 1, base: 0, text, at: 5, rev: (world.row?.rev ?? 0) + 1 };
		},
		/** Deleted from another tab: its number is a new one. */
		forget: () => {
			world.row = { by: "", seq: 0, base: 0, text: "", at: 6, rev: (world.row?.rev ?? 0) + 1 };
		},
		/** In how many parts it goes, each as slow as `slow` says. */
		parts: 1,
		/** All that was ever kept. */
		had: new Set<string>(),
		/** The way of one panel: Pi's server puts together one thing at a time for each. */
		link: () => {
			let handed: Entry | undefined;
			return async (entry: Entry, moved: Moved): Promise<Answer> => {
				world.sent += 1;
				handed = entry;
				for (let part = 0; part < world.parts; part += 1) {
					await pause(world.slow);
					if (handed !== entry) throw new Error("a part is missing");
					moved();
				}
				return world.keep(entry);
			};
		},
		keep: async (entry: Entry): Promise<Answer> => {
			const { way } = world;
			if (way === "cut") throw new Error("cut");
			if (way === "silent") return new Promise(() => {});
			const { row } = world;
			const [rev, at] = [row?.rev ?? 0, row?.at ?? 0];
			const said = row?.text === entry.text ? "had" : verdict(row, entry);
			if (said === "newer") return { kind: row?.text === "" ? "gone" : "newer", rev, at };
			if (entry.text.length > BIG) return { kind: "big", rev, at };
			if (said === "write") {
				world.row = { ...entry, rev: rev + 1 };
				world.had.add(entry.text);
			}
			if (way === "lost") return new Promise(() => {});
			return { kind: "kept", rev: world.row!.rev, at: world.row!.at };
		},
	};
	return world;
}
/** One browser: its journal stays when its tabs go. */
function browser() {
	const entries = new Map<string, Entry>();
	const live = new Set<string>();
	let isFull = false;
	const journal: Journal = {
		all: async () => [...entries.values()],
		put: async (entry) => {
			if (isFull) throw new Error("no room");
			entries.set(entry.by, entry);
		},
		drop: async ({ by, seq }) => {
			if (entries.get(by)?.seq === seq) entries.delete(by);
		},
		live: async () => new Set(live),
	};
	return {
		entries,
		live,
		journal,
		fill: () => {
			isFull = true;
		},
	};
}
let names = 0;
/** A tab of `from` with the site: `text` is what the page finds as it opens; `undefined`: it wasn't opened. */
function tab(world: ReturnType<typeof pi>, from: ReturnType<typeof browser>) {
	let copies: Copies;
	let round = 0;
	const [keep, sender] = [world.link(), new Sender(PATIENCE * 6)];
	const begin = () => {
		const by = `opening-${++names}`;
		from.live.add(by);
		return new Copies({ by, journal: from.journal, keep, sender, changed: () => {}, patience: PATIENCE });
	};
	copies = begin();
	const mine = {
		text: undefined as string | undefined,
		get state() {
			return copies.state;
		},
		save: (text: string) => {
			mine.text = text;
			return copies.saved(text);
		},
		/** Opened, or opened again: asked for once more meanwhile, only the last one goes on. `isPast`: with what Pi has. */
		open: async (isPast = false) => {
			round += 1;
			const own = round;
			const ready = isPast ? { kind: "open" as const, start: undefined } : await copies.settle();
			if (ready.kind === "wait" || own !== round) return false;
			mine.close();
			copies = begin();
			if (ready.start !== undefined) await copies.adopt(ready.start);
			mine.text = ready.start?.text ?? world.row?.text ?? "";
			copies.got(ready.start?.base ?? world.row?.rev ?? 0);
			return true;
		},
		choose: (isMine: boolean) => copies.choose(isMine),
		stray: (text: string) => copies.stray(text),
		/** Its page goes: a reload, the panel or the whole browser closed. */
		close: () => {
			copies.end();
			from.live.delete(copies.by);
		},
	};
	return mine;
}
/** A tab opened anew in `from`, that found something to open with. */
async function opened(world: ReturnType<typeof pi>, from: ReturnType<typeof browser>) {
	const one = tab(world, from);
	assert.equal(await one.open(), true);
	return one;
}

it("what is saved gets to Pi, and leaves nothing behind", async () => {
	const [world, here] = [pi(), browser()];
	const one = await opened(world, here);
	for (const text of ["1", "2", "3"]) await one.save(text);
	await until(() => world.row?.text === "3" && here.entries.size === 0, "kept");
	assert.deepEqual(one.state, { isLate: false, isBig: false, isLoose: false, question: undefined });
	one.close();
	assert.equal((await opened(world, here)).text, "3");
});

it("a silent way: it is told, nothing older is opened, and it goes by itself once there is a way", async () => {
	const [world, here] = [pi(), browser()];
	const one = await opened(world, here);
	await one.save("level 1");
	await until(() => world.row?.text === "level 1", "level 1");
	world.way = "silent";
	await one.save("level 2");
	await one.save("level 3");
	await until(() => one.state.isLate, "told");
	assert.equal(here.entries.size, 1);
	let isOpen = false;
	const again = one.open().then((is) => {
		isOpen = is;
	});
	await pause(PATIENCE * 3);
	assert.equal(isOpen, false, "it waits for Pi");
	assert.equal(one.text, "level 3");
	world.way = "open";
	await again;
	assert.equal(one.text, "level 3");
	assert.equal(world.row?.text, "level 3");
	assert.equal(one.state.isLate, false);
});

it("a way that is cut: the same, and it isn't asked without rest", async () => {
	const [world, here] = [pi(), browser()];
	const one = await opened(world, here);
	world.way = "cut";
	await one.save("1");
	await until(() => one.state.isLate, "told");
	assert.ok(world.sent <= 2, `${world.sent} times`);
	world.way = "open";
	await until(() => world.row?.text === "1", "kept");
});

it("a slow way is waited for: told, and not sent over and over", async () => {
	const [world, here] = [pi(), browser()];
	const one = await opened(world, here);
	world.slow = PATIENCE * 3;
	await one.save("1");
	await until(() => one.state.isLate, "told");
	await until(() => world.row?.text === "1" && !one.state.isLate, "kept");
	assert.equal(world.sent, 1);
});

for (const [name, how] of [
	["a reload", "same"],
	["the panel or the browser closed", "later"],
	["Pi started again", "restart"],
] as const)
	it(`${name}, with something not confirmed: it is there after`, async () => {
		const [world, here] = [pi(), browser()];
		const one = await opened(world, here);
		await one.save("1");
		await until(() => world.row?.text === "1", "1");
		world.way = "cut";
		await one.save("2");
		if (how !== "restart") one.close();
		if (how === "later") await pause(PATIENCE);
		world.way = "open";
		const next = how === "restart" ? one : tab(world, here);
		assert.equal(await next.open(), true);
		assert.equal(next.text, "2");
		assert.equal(world.row?.text, "2");
		assert.equal(here.entries.size, 0);
	});

it("two devices, or two tabs: the second is asked, and what it goes on saving waits too", async () => {
	for (const elsewhere of [true, false]) {
		const [world, here] = [pi(), browser()];
		const one = await opened(world, here);
		const two = await opened(world, elsewhere ? browser() : here);
		await two.save("theirs");
		await until(() => world.row?.text === "theirs", "theirs");
		await one.save("mine");
		await until(() => one.state.question?.kind === "newer", "asked");
		await one.save("mine, later");
		assert.equal(world.row?.text, "theirs");
		assert.equal(two.state.question, undefined);
		await one.choose(true);
		await until(() => world.row?.text === "mine, later", "chosen");
		await two.save("theirs, later");
		await until(() => two.state.question?.kind === "newer", "its turn");
		await two.choose(false);
		assert.equal(await two.open(), true);
		assert.equal(two.text, "mine, later");
	}
});

it("a reload with the question asked asks it again; the one given up is only that one", async () => {
	const [world, here] = [pi(), browser()];
	const one = await opened(world, here);
	world.other("theirs");
	await one.save("mine");
	await until(() => one.state.question !== undefined, "asked");
	one.close();
	const next = tab(world, here);
	assert.equal(await next.open(), false);
	assert.equal(next.text, undefined, "nothing is opened under the question");
	assert.equal(next.state.question?.kind, "newer");
	next.close();
	const third = tab(world, here);
	assert.equal(await third.open(), false, "nor is it forgotten");
	await third.choose(true);
	assert.equal(await third.open(), true);
	assert.deepEqual([third.text, world.row?.text], ["mine", "mine"]);
});

it("what is chosen goes over what was shown, and not over what came meanwhile", async () => {
	const [world, here] = [pi(), browser()];
	const one = await opened(world, here);
	world.other("theirs");
	await one.save("mine");
	await until(() => one.state.question !== undefined, "asked");
	world.other("theirs, unseen");
	await one.choose(true);
	await until(() => one.state.question !== undefined, "asked again");
	assert.equal(world.row?.text, "theirs, unseen");
	await one.choose(true);
	await until(() => world.row?.text === "mine", "mine");
});

it("the confirmation that is lost: it isn't asked about its own", async () => {
	const [world, here] = [pi(), browser()];
	const one = await opened(world, here);
	world.way = "lost";
	await one.save("1");
	await until(() => world.row?.text === "1", "it got there");
	await one.save("2");
	world.way = "open";
	await until(() => world.row?.text === "2" && here.entries.size === 0, "kept");
	assert.equal(one.state.question, undefined);
	// Also when the tab closed before it was known.
	world.way = "lost";
	await one.save("3");
	await until(() => world.row?.text === "3", "3");
	await one.save("4");
	one.close();
	world.way = "open";
	const next = await opened(world, here);
	assert.equal(next.text, "4");
});

it("one deleted elsewhere is asked about: a number that comes back is never taken for the one it was", async () => {
	const [world, here] = [pi(), browser()];
	const one = await opened(world, here);
	await one.save("1");
	await until(() => world.row?.rev === 1 && here.entries.size === 0, "1");
	world.forget();
	const third = await opened(world, browser());
	assert.equal(third.text, "");
	await third.save("new");
	await until(() => world.row?.text === "new", "new");
	await one.save("2");
	await until(() => one.state.question?.kind === "newer", "asked");
	assert.equal(world.row?.text, "new");
	// And with nothing after it, it is said that it was deleted.
	world.forget();
	await one.choose(true);
	await until(() => one.state.question?.kind === "gone", "asked of that");
	assert.equal(world.row?.text, "");
	await one.choose(true);
	await until(() => world.row?.text === "2", "2");
});

it("one that got there late doesn't go over a later one", async () => {
	const world = pi();
	const sent = (seq: number, text: string) => world.keep({ by: "a", seq, base: 0, text, at: seq });
	await sent(2, "2");
	assert.equal((await sent(1, "1")).kind, "kept");
	assert.equal(world.row?.text, "2");
});

it("what doesn't fit in Pi stays in the browser, and is what opens next there", async () => {
	const [world, here] = [pi(), browser()];
	const huge = "x".repeat(BIG + 1);
	const one = await opened(world, here);
	await one.save("small");
	await until(() => world.row?.text === "small", "small");
	await one.save(huge);
	await until(() => one.state.isBig, "told");
	assert.equal(await one.open(), true);
	assert.equal(one.text, huge, "by the button");
	one.close();
	const next = await opened(world, here);
	assert.equal(next.text, huge, "and after the browser closed");
	assert.equal(next.state.isBig, true);
	assert.equal(world.row?.text, "small");
	assert.equal(here.entries.size, 1);
	// It fits again.
	await next.save("small, later");
	await until(() => world.row?.text === "small, later" && !next.state.isBig && here.entries.size === 0, "kept");
	// And with a newer one in Pi, it is asked.
	await next.save(`${huge}!`);
	await until(() => next.state.isBig, "told again");
	next.close();
	world.other("theirs");
	const third = tab(world, here);
	assert.equal(await third.open(), false);
	await third.choose(true);
	assert.equal(await third.open(), true);
	assert.equal(third.text, `${huge}!`);
});

it("one too big, over one whose confirmation never came: it isn't asked about its own", async () => {
	const [world, here] = [pi(), browser()];
	const one = await opened(world, here);
	world.way = "lost";
	await one.save("small");
	await until(() => world.row?.text === "small", "it got there");
	const huge = "x".repeat(BIG + 1);
	await one.save(huge);
	one.close();
	world.way = "open";
	const next = await opened(world, here);
	assert.equal(next.text, huge);
	assert.equal(next.state.question, undefined);
	await next.save("small, later");
	await until(() => world.row?.text === "small, later", "kept");
	assert.equal(next.state.question, undefined);
});

it("a long one over a slow way gets there: only a way where nothing moves is given up", async () => {
	const [world, here] = [pi(), browser()];
	const one = await opened(world, here);
	Object.assign(world, { slow: PATIENCE * 2, parts: 8 });
	await one.save("long");
	await until(() => one.state.isLate, "told");
	await until(() => world.row?.text === "long" && !one.state.isLate, "kept");
	assert.equal(world.sent, 1, "never from the start");
	Object.assign(world, { slow: 0, parts: 1, way: "silent" });
	await one.save("stuck");
	await until(() => world.sent === 3, "sent again once nothing moved");
	world.way = "open";
	await until(() => world.row?.text === "stuck", "kept too");
});

it("opened again and again while it goes over a slow way: it is sent once, and gets there", async () => {
	const [world, here] = [pi(), browser()];
	const one = await opened(world, here);
	Object.assign(world, { slow: PATIENCE, parts: 6 });
	await one.save("long");
	one.close();
	const next = tab(world, here);
	const before = world.sent;
	const tries: Promise<boolean>[] = [];
	for (let n = 0; n < 5; n += 1) {
		tries.push(next.open());
		await pause(PATIENCE);
	}
	assert.deepEqual(await Promise.all(tries), [false, false, false, false, true]);
	assert.equal(next.text, "long");
	assert.equal(world.sent - before, 1);
});

it("opened with what Pi has while another goes, and a new one saved: both get there, and it is asked", async () => {
	const [world, here] = [pi(), browser()];
	const one = await opened(world, here);
	Object.assign(world, { slow: PATIENCE, parts: 6 });
	await one.save("before");
	one.close();
	const next = tab(world, here);
	void next.open();
	await pause(PATIENCE * 2);
	assert.equal(await next.open(true), true);
	assert.equal(next.text, "");
	await next.save("after");
	const again = next.open();
	await until(() => next.state.question !== undefined, "asked");
	assert.equal(await again, false);
	await next.choose(true);
	assert.equal(await next.open(), true);
	assert.deepEqual([...world.had].toSorted(), ["after", "before"]);
	assert.equal(here.entries.size, 0);
});

it("what was left goes by itself after the person chose to wait for the page", async () => {
	const [world, here] = [pi(), browser()];
	const copies = new Copies({
		...{ by: "a", journal: here.journal, keep: world.link(), sender: new Sender() },
		...{ changed: () => {}, patience: PATIENCE },
	});
	copies.got(0);
	copies.silent();
	await copies.saved("1");
	await pause(PATIENCE);
	assert.equal(world.row, undefined);
	await copies.choose(false);
	await until(() => world.row?.text === "1", "kept");
});

/** The same walk for the same `seed`. */
const dice = (seed: number) => {
	let now = seed;
	return (sides: number) => {
		now = (now * 1_103_515_245 + 12_345) % 2_147_483_648;
		return Math.floor((now / 2_147_483_648) * sides);
	};
};
it("whatever is done, over whatever way: all that was saved last gets to Pi in the end", async () => {
	const walk = async (seed: number) => {
		const roll = dice(seed);
		const [world, here] = [pi(), browser()];
		Object.assign(world, { slow: roll(3) * 4, parts: 1 + roll(6) });
		let one = await opened(world, here);
		/** The last of each opening, as long as nobody said to give it up. */
		const last = new Map<object, string>();
		let mark = {};
		let said = 0;
		const open = async (isPast: boolean) => {
			if (await one.open(isPast)) mark = {};
		};
		for (let step = 0; step < 14; step += 1) {
			const what = roll(8);
			if (what < 3 && one.text !== undefined) {
				const text = `${seed}-${++said}`;
				last.set(mark, text);
				await one.save(text);
			} else if (what === 3) void open(false);
			else if (what === 4) void open(true);
			else if (what === 5) {
				one.close();
				one = tab(world, here);
				mark = {};
				void open(false);
			} else if (what === 6) world.way = (["open", "silent", "cut", "lost"] as const)[roll(4)]!;
			else if (one.state.question !== undefined) await one.choose(true);
			await pause(roll(12));
		}
		world.way = "open";
		await until2(async () => {
			if (one.state.question !== undefined) await one.choose(true);
			await Promise.race([open(false), pause(40)]);
			return here.entries.size === 0 && one.state.question === undefined;
		}, `${seed}: nothing is left`);
		for (const text of last.values()) assert.ok(world.had.has(text), `${seed}: ${text} got there`);
		one.close();
	};
	for (let from = 1; from <= 200; from += 25) await Promise.all(Array.from({ length: 25 }, (_, n) => walk(from + n)));
});

it("the copy that never got to the page: nothing is sent, and what the page has instead is asked about", async () => {
	const [world, here] = [pi(), browser()];
	world.other("level 50");
	const copies = tab(world, here);
	await copies.save("level 1");
	await pause(PATIENCE);
	assert.equal(world.sent, 0);
	assert.equal(world.row?.text, "level 50");
	await copies.stray("level 1");
	await until(() => copies.state.question?.kind === "newer", "asked");
	assert.equal(world.row?.text, "level 50");
	await copies.choose(false);
	assert.equal(await copies.open(), true);
	assert.equal(copies.text, "level 50");
});

it("without the right to it nothing is taken nor lost: it waits here", async () => {
	const [world, here] = [pi(), browser()];
	const one = await opened(world, here);
	world.way = "cut";
	await one.save("1");
	one.close();
	await pause(PATIENCE * 2);
	assert.equal(here.entries.size, 1);
	assert.equal(world.row, undefined);
});

it("a browser that can't write anything down says so, and still sends", async () => {
	const [world, here] = [pi(), browser()];
	const one = await opened(world, here);
	here.fill();
	await one.save("1");
	assert.equal(one.state.isLoose, true);
	await until(() => world.row?.text === "1" && !one.state.isLoose, "kept, and no more said of it");
});

it("a page that doesn't answer is opened again only when the person says so", async () => {
	const [world, here] = [pi(), browser()];
	const copies = new Copies({
		by: "a",
		journal: here.journal,
		keep: world.link(),
		sender: new Sender(),
		changed: () => {},
	});
	copies.silent();
	assert.equal((await copies.settle()).kind, "wait");
	await copies.choose(false);
	assert.equal((await copies.settle()).kind, "open");
});

it("Pi's rule, whole", () => {
	const row = { rev: 5, by: "a", seq: 3 };
	const sent = (by: string, seq: number, base: number) => verdict(row, { by, seq, base });
	assert.equal(verdict(undefined, { by: "b", seq: 1, base: 4 }), "write", "deleted meanwhile");
	assert.deepEqual([sent("b", 1, 5), sent("b", 9, 4), sent("b", 1, -1)], ["write", "newer", "newer"]);
	assert.deepEqual([sent("a", 4, 0), sent("a", 3, 5), sent("a", 2, 5)], ["write", "had", "had"]);
});
