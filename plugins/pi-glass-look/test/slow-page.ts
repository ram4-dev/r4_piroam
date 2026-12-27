// A page with a clock of its own, to see what `watchFrames` does frame by frame: a real browser with no window gives frames
// when it likes, so what it does there says nothing.
import { type Step, watchFrames } from "../budget.ts";

type Job = { readonly at: number; readonly run: () => void; readonly id: number };

/** `frame`: how long a frame takes (ms), by what the page wears, whether it scrolls, and the time. */
export function slowPage(frame: (worn: Step, scrolls: boolean, at: number) => number) {
	let now = 0;
	let ids = 0;
	let jobs: Job[] = [];
	let frames: (() => void)[] = [];
	let hear: ((event: { target: unknown }) => void) | undefined;
	let worn: Step = "lens";
	const steps: Step[] = [];
	class Chat {
		matches = () => true;
		querySelector = () => null;
	}
	const chat = new Chat();
	const fakes = {
		Element: Chat,
		performance: { now: () => now },
		document: {
			addEventListener: (_: string, fn: typeof hear) => {
				hear = fn;
			},
			removeEventListener: () => {
				hear = undefined;
			},
		},
		requestAnimationFrame: (run: () => void) => frames.push(run),
		cancelAnimationFrame: () => {
			frames = [];
		},
		setTimeout: (run: () => void, wait = 0) => {
			ids += 1;
			jobs.push({ at: now + wait, run, id: ids });
			return ids;
		},
		clearTimeout: (id: number) => {
			jobs = jobs.filter((job) => job.id !== id);
		},
	};
	const wear = (all: Readonly<Record<string, unknown>>) => {
		for (const [name, value] of Object.entries(all))
			Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
	};
	const real = Object.fromEntries(Object.keys(fakes).map((name) => [name, Reflect.get(globalThis, name)]));
	wear(fakes);
	const stop = watchFrames(false, (step) => {
		worn = step;
		if ((steps.at(-1) ?? "lens") !== step) steps.push(step);
	});
	/** Frames for so long, as a browser draws them: the scroll is told first, then who asked for the frame. */
	const runs = (ms: number, scrolls: boolean) => {
		for (const until = now + ms; now < until; ) {
			if (scrolls) hear?.({ target: chat });
			now += frame(worn, scrolls, now);
			const asked = frames;
			frames = [];
			for (const each of asked) each();
			for (const job of jobs.filter(({ at }) => at <= now)) {
				jobs = jobs.filter((each) => each !== job);
				job.run();
			}
		}
	};
	return {
		worn: () => worn,
		steps: (): readonly Step[] => steps,
		rests: (ms: number) => runs(ms, false),
		/** Short gestures with a rest after each, as a hand does. */
		flicks: (times: number, ms = 400) => {
			for (let n = 0; n < times; n += 1) {
				runs(ms, true);
				runs(700, false);
			}
		},
		end: () => {
			stop();
			wear(real);
		},
	};
}
