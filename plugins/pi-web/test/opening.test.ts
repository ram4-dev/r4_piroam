// What is seen of a site as it is opened (`DESIGN.md`): by hand, one rule at a time, and then whatever happens in any
// order, against a server, a site and a browser that take their time, by a clock of its own.
import assert from "node:assert/strict";
import { it } from "node:test";
import { type Event, NOTHING, Openings, type Said, type State, step, TIMERS, timersOf, view } from "../opening.ts";

/** A clock that is moved by hand. */
function clock() {
	let now = 0;
	let last = 0;
	const waiting = new Map<number, { readonly at: number; readonly run: () => void }>();
	const after = (run: () => void, ms: number) => {
		const id = ++last;
		waiting.set(id, { at: now + ms, run });
		return () => void waiting.delete(id);
	};
	/** `each`: called after everything that happens. */
	const move = (ms: number, each: () => void = () => {}) => {
		const end = now + ms;
		for (;;) {
			const next = [...waiting]
				.filter(([, { at }]) => at <= end)
				.toSorted((a, b) => a[1].at - b[1].at || a[0] - b[0])[0];
			if (next === undefined) break;
			waiting.delete(next[0]);
			now = next[1].at;
			next[1].run();
			each();
		}
		now = end;
	};
	return { after, move, now: () => now };
}

const seen = (state: State) => {
	const now = view(state, false);
	return now.kind === "failed" ? `failed: ${now.why}` : now.kind;
};
const told = (isLocal: boolean, ...events: Event[]) => {
	const openings = new Openings(
		isLocal,
		() => {},
		() => {},
		() => () => {},
	);
	for (const event of events) openings.tell(event);
	return openings.state;
};
const settled = (round: number): Event => ({ kind: "settled", round });
const opened = (round: number, run: number): Event => ({ kind: "opened", round, run, url: `u${run}` });
const said = (run: number, more: Partial<Said> = {}): Event => ({ kind: "said", said: { ...NOTHING, run, ...more } });
const timer = (round: number, which: "far" | "near" | "lost" | "retry"): Event => ({
	kind: "timer",
	round,
	timer: which,
});

it("what is told of another opening counts for nothing", () => {
	const again: Event = { kind: "again" };
	const second = told(false, settled(1), opened(1, 7), again, settled(2));
	assert.deepEqual([second.round, second.stage, seen(second)], [2, "asking", "opening"]);
	for (const old of [opened(1, 7), settled(1), timer(1, "far"), said(7, { failed: "down" }), said(7, { came: true })])
		assert.equal(seen(step(second, old)), "opening");
	for (const old of [said(7, { failed: "down" }), said(7, { came: true })])
		assert.equal(seen(step(step(second, old), opened(2, 8))), "opening", "nor once this one is there");
	assert.equal(seen(step(second, { kind: "blocked", url: "u7" })), "opening");
	const refused: Event = { kind: "refused", round: 1, error: "x", isFinal: true };
	assert.equal(step(second, refused), second);
	// What is told of this one before it is known here isn't lost.
	assert.equal(seen(step(step(second, said(8, { came: true })), opened(2, 8))), "page");
});

it("a page that came is seen, whatever is told after, until the next is asked for", () => {
	const page = told(false, settled(1), opened(1, 7), said(7, { entered: true, came: true }));
	assert.equal(seen(page), "page");
	assert.equal(seen(step(page, said(7, { failed: "down" }))), "page");
	const next = step(page, said(0));
	assert.deepEqual([next.round, next.stage, seen(next)], [2, "settling", "page"], "Pi started again");
	assert.equal(seen(step(next, settled(2))), "opening");
	// Late, and then it comes.
	const late = told(false, settled(1), opened(1, 7), said(7), timer(1, "far"));
	assert.equal(seen(late), "failed: late");
	assert.equal(seen(step(late, said(7, { came: true }))), "page");
});

it("nothing that isn't resolved is without a clock, and each reason is said", () => {
	const asking = told(true, settled(1));
	assert.deepEqual(timersOf(asking), ["far"]);
	const unnamed = step(asking, opened(1, 7));
	assert.deepEqual(timersOf(unnamed), ["lost"]);
	const near = step(unnamed, said(7));
	assert.deepEqual(timersOf(near), ["near"]);
	assert.equal(step(near, timer(1, "near")).isLocal, false);
	assert.deepEqual(timersOf(step(near, said(7, { entered: true }))), ["far"]);
	assert.equal(seen(step(near, said(7, { failed: "elsewhere" }))), "failed: elsewhere");
	assert.equal(seen(step(near, { kind: "blocked", url: "u7" })), "blocked");
	assert.deepEqual(timersOf(step(near, { kind: "blocked", url: "u7" })), []);
	const refused = step(asking, { kind: "refused", round: 1, error: "No way", isFinal: false });
	assert.deepEqual([seen(refused), timersOf(refused)], ["opening", ["retry"]]);
	const final = step(asking, { kind: "refused", round: 1, error: "No way", isFinal: true });
	assert.deepEqual(view(final, false), { kind: "failed", why: "refused", error: "No way" });
	assert.equal(view(near, true).kind, "question");
	assert.equal(
		seen(step(step(told(false, settled(1), opened(1, 7)), { kind: "again" }), { kind: "stayed" })),
		"opening",
	);
});

const dice = (seed: number) => {
	let now = seed;
	return (sides: number) => {
		now = (now * 1_103_515_245 + 12_345) % 2_147_483_648;
		return Math.floor((now / 2_147_483_648) * sides);
	};
};
/** The longest that nothing may be said: a few openings by itself, and the last one's whole time. */
const PATIENCE = 60_000;

function walk(seed: number) {
	const roll = dice(seed);
	const { after, move, now } = clock();
	const trail: string[] = [];
	/** Pi's server: what it has goes with it, and what is asked while it starts waits. */
	const server = {
		isUp: true,
		life: 0,
		runs: 0,
		going: undefined as Said | undefined,
		waiting: [] as (() => void)[],
	};
	const place = { isDown: false, slow: 200, reaches: roll(4) !== 0, isAllowed: roll(3) !== 0 };
	let panel!: Openings;
	let isOpen = true;
	/** Since when it is covered, and nothing new happened to it. */
	let since = 0;
	const say = () => {
		const { going, life } = server;
		const target = panel;
		after(() => life === server.life && target.tell({ kind: "said", said: going ?? NOTHING }), 5 + roll(30));
	};
	const mark = (run: number, what: Partial<Said>) => {
		if (server.going?.run !== run) return;
		server.going = { ...server.going, ...what };
		say();
	};
	/** The browser, with a new address in its frame. */
	const load = (url: string, run: number, isLocal: boolean, life: number) => {
		const target = panel;
		after(() => {
			if (panel !== target || target.state.page?.url !== url) return;
			if (!place.isAllowed && !isLocal) return target.tell({ kind: "blocked", url });
			if ((isLocal && !place.reaches) || life !== server.life || !server.isUp) return;
			mark(run, { entered: true });
			after(() => {
				if (life !== server.life || target.state.page?.url !== url) return;
				mark(run, place.isDown ? { failed: "down" } : { came: true, failed: "", asked: true });
			}, place.slow);
		}, 20 + roll(60));
	};
	const begin = () => {
		let coming: { answer: { url: string; run: number } | "refused" | undefined; heard: (() => void)[] } | undefined;
		const target: Openings = new Openings(
			roll(2) === 0,
			({ round, isLocal }) => {
				const answered = (one: NonNullable<typeof coming>) => {
					const { answer } = one;
					if (answer === "refused") target.tell({ kind: "refused", round, error: "x", isFinal: false });
					else if (answer !== undefined && target.state.round === round) {
						target.tell({ kind: "opened", round, ...answer });
						load(answer.url, answer.run, isLocal, server.life);
					}
				};
				if (coming !== undefined) {
					target.tell(settled(round));
					const one = coming;
					one.heard.push(() => answered(one));
					return;
				}
				after(() => {
					if (target.state.round !== round) return;
					target.tell(settled(round));
					const one: NonNullable<typeof coming> = { answer: undefined, heard: [] };
					one.heard.push(() => answered(one));
					coming = one;
					const end = (answer: typeof one.answer) => {
						one.answer = answer;
						if (coming === one) coming = undefined;
						for (const heard of one.heard) heard();
					};
					const ask = () => {
						const { life } = server;
						server.runs += 1;
						const run = server.runs;
						server.going = { ...NOTHING, run };
						say();
						after(() => end(life === server.life ? { url: `u${run}`, run } : "refused"), 10 + roll(400));
					};
					if (server.isUp) ask();
					else server.waiting.push(ask);
				}, roll(300));
			},
			(state) => {
				if (state.isLate) coming = undefined;
			},
			after,
		);
		panel = target;
		isOpen = true;
		since = now();
		panel.begin();
		say();
	};
	begin();
	const check = () => {
		const kind = isOpen ? view(panel.state, false).kind : "page";
		if (kind !== "opening") since = now();
		assert.ok(now() - since <= PATIENCE, `${seed}: covered for ${now() - since} ms after ${trail.join(", ")}`);
	};
	const ask = () => {
		panel.tell({ kind: "again" });
		since = now();
	};
	const start = () => {
		if (server.isUp) return;
		server.isUp = true;
		since = now();
		for (const ask of server.waiting.splice(0)) ask();
		say();
	};
	for (let n = 0; n < 12; n += 1) {
		const what = roll(9);
		if (what < 3) {
			trail.push("again");
			for (let times = 1 + roll(3); times > 0; times -= 1) {
				if (isOpen) ask();
				move(roll(120), check);
			}
		} else if (what === 3 && server.isUp) {
			trail.push("Pi starts again");
			Object.assign(server, { isUp: false, going: undefined, life: server.life + 1 });
			say();
			since = now();
			after(start, roll(6_000));
		} else if (what === 4) {
			place.isDown = roll(2) === 0;
			trail.push(place.isDown ? "site down" : "site up");
		} else if (what === 5) place.slow = [50, 800, 5_000, 30_000][roll(4)]!;
		else if (what === 6) {
			trail.push("closed and back");
			panel.end();
			isOpen = false;
			server.going = undefined;
			move(roll(500), check);
			begin();
		} else if (what === 7 && view(panel.state, false).kind === "blocked") {
			trail.push("Pi's page loaded again");
			panel.end();
			place.isAllowed = true;
			begin();
		}
		move([20, 300, 3_000, 40_000][roll(4)]!, check);
	}
	place.isDown = roll(3) === 0;
	place.slow = 300;
	trail.push(place.isDown ? "at last down" : "at last up");
	start();
	const { page } = panel.state;
	const had = page?.came === true;
	move(120_000, check);
	if (seen(panel.state) === "blocked") {
		panel.end();
		place.isAllowed = true;
		begin();
		move(120_000, check);
	}
	// It is said why, and there is a way out: it leads to the page as soon as there is one.
	if (seen(panel.state).startsWith("failed")) {
		ask();
		move(120_000, check);
		if (seen(panel.state) === "blocked") {
			panel.end();
			place.isAllowed = true;
			begin();
			move(120_000, check);
		}
	}
	const last = seen(panel.state);
	if (place.isDown)
		assert.ok(
			last === "failed: down" || (had && last === "page") || last === "page",
			`${seed}: ${last}: ${trail.join(", ")}`,
		);
	else assert.equal(last, "page", `${seed}: ${trail.join(", ")}`);
}

it("whatever happens, and whenever: a site that answers is seen, one that doesn't says why, and none stays covered", () => {
	assert.equal(TIMERS.far, 25_000);
	for (let seed = 1; seed <= 20_000; seed += 1) walk(seed);
});
