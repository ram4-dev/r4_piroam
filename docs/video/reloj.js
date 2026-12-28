// The page's clock, in the recorder's hands: timers, frames, dates and every CSS animation go by it and by nothing else.
// Until `take()` it runs with the machine's; from there on `step(ms)` alone moves it, however long a frame takes to draw.
(() => {
	if (window.__clock !== undefined) return;
	const real = {
		now: performance.now.bind(performance),
		date: Date,
		timeout: window.setTimeout.bind(window),
		interval: window.setInterval.bind(window),
		clearInterval: window.clearInterval.bind(window),
		frame: window.requestAnimationFrame.bind(window),
	};
	const dateAt = real.date.now() - real.now();
	let now = real.now();
	let taken = false;
	let next = 1;
	const timers = new Map();
	let frames = new Map();

	// The same field each time it is recorded, as far as chance goes.
	let seed = 164;
	Math.random = () => {
		seed = (seed * 16807) % 2147483647;
		return (seed - 1) / 2147483646;
	};
	performance.now = () => now;
	window.Date = class extends real.date {
		constructor(...given) {
			super(...(given.length === 0 ? [Math.floor(dateAt + now)] : given));
		}
		static now() {
			return Math.floor(dateAt + now);
		}
	};
	const later = (call, wait, args, every) => {
		const ms = Math.max(0, Number(wait) || 0);
		const id = next++;
		timers.set(id, { at: now + ms, call, args, every: every ? Math.max(4, ms) : undefined });
		return id;
	};
	window.setTimeout = (call, wait, ...args) => later(call, wait, args, false);
	window.setInterval = (call, wait, ...args) => later(call, wait, args, true);
	window.clearTimeout = window.clearInterval = (id) => void timers.delete(id);
	window.requestAnimationFrame = (call) => {
		const id = next++;
		frames.set(id, call);
		return id;
	};
	window.cancelAnimationFrame = (id) => void frames.delete(id);
	const run = (call, args) => {
		try {
			call(...args);
		} catch (error) {
			reportError(error);
		}
	};
	const advance = (to) => {
		for (let guard = 0; guard < 5_000; guard++) {
			let id;
			let due;
			for (const [each, timer] of timers)
				if (timer.at <= to && (due === undefined || timer.at < due.at)) [id, due] = [each, timer];
			if (due === undefined) break;
			now = Math.max(now, due.at);
			if (due.every === undefined) timers.delete(id);
			else due.at += due.every;
			run(due.call, due.args);
		}
		now = to;
		const called = frames;
		frames = new Map();
		for (const call of called.values()) run(call, [now]);
	};

	// A smooth scroll is the browser's own and goes by its clock: here it goes by this one.
	const scrollTo = Element.prototype.scrollTo;
	const SCROLL_MS = 460;
	Element.prototype.scrollTo = function (...given) {
		const [to] = given;
		if (typeof to !== "object" || to?.behavior !== "smooth") return scrollTo.apply(this, given);
		const from = [this.scrollLeft, this.scrollTop];
		const end = [to.left ?? from[0], to.top ?? from[1]];
		const start = now;
		this.style.scrollSnapType = "none";
		const go = () => {
			const part = Math.min(1, (now - start) / SCROLL_MS);
			const eased = part < 0.5 ? 4 * part ** 3 : 1 - (-2 * part + 2) ** 3 / 2;
			scrollTo.call(this, {
				left: from[0] + (end[0] - from[0]) * eased,
				top: from[1] + (end[1] - from[1]) * eased,
				behavior: "instant",
			});
			if (part < 1) requestAnimationFrame(go);
			else this.style.removeProperty("scroll-snap-type");
		};
		requestAnimationFrame(go);
	};

	const met = new WeakSet();
	/** Takes every animation from the browser's clock; those met before go on by `ms`. */
	const animate = (ms) => {
		for (const each of document.getAnimations()) {
			if (each.playState === "finished" || each.playState === "idle") continue;
			const known = met.has(each);
			met.add(each);
			const at = known
				? Number(each.currentTime ?? 0) + ms * (each.playbackRate || 1)
				: taken && ms > 0
					? 0
					: Number(each.currentTime ?? 0);
			const end = Number(each.effect?.getComputedTiming().endTime ?? Number.POSITIVE_INFINITY);
			if (Number.isFinite(end) && at >= end) {
				each.finish();
				continue;
			}
			each.pause();
			each.currentTime = at;
		}
	};
	const breath = () => new Promise((done) => real.timeout(done, 0));
	const painted = () => new Promise((done) => real.frame(() => real.timeout(done, 0)));

	const free = real.interval(() => advance(real.now()), 4);
	window.__clock = {
		take() {
			real.clearInterval(free);
			taken = true;
			animate(0);
		},
		async step(ms) {
			animate(ms);
			advance(now + ms);
			await breath();
			await breath();
			// What this frame started begins now.
			animate(0.001);
			await painted();
			animate(0.001);
			return now;
		},
		/** Lets what just changed be drawn as it ends, with no time going by: from day to night and back. */
		async settle() {
			for (let twice = 0; twice < 2; twice++) {
				await breath();
				advance(now);
				await breath();
				for (const each of document.getAnimations()) if (each instanceof CSSTransition) each.finish();
				await painted();
			}
		},
	};
})();
