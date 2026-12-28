// The way from one panel to Pi, that takes one thing at a time: Pi's server puts together one for each panel, and two at
// once would undo each other. What is asked for while something goes waits its turn, and the same thing asked for again
// joins the one that goes.

/** Called with each part that got there. It throws once nobody waits for what is being sent. */
export type Moved = () => void;
type Going = { readonly wanted: Set<() => boolean>; readonly answer: Promise<unknown> };

const STILL_MS = 60_000;

export class Sender {
	readonly #still: number;
	readonly #going = new Map<string, Going>();
	#line: Promise<unknown> = Promise.resolve();

	/** `still`: how long nothing may move before what goes is given up, for the next to go. */
	constructor(still = STILL_MS) {
		this.#still = still;
	}

	/** Does `work`, known as `key`, once what goes before it ended. `isWanted`: whether who asks still waits for it. */
	send<T>(key: string, work: (moved: Moved) => Promise<T>, isWanted: () => boolean): Promise<T> {
		const same = this.#going.get(key);
		if (same !== undefined) {
			same.wanted.add(isWanted);
			return same.answer as Promise<T>;
		}
		const wanted = new Set([isWanted]);
		const answer = this.#line
			.then(() => this.#alone(work, () => [...wanted].some((is) => is())))
			.finally(() => this.#going.delete(key));
		this.#going.set(key, { wanted, answer });
		this.#line = answer.catch(() => undefined);
		return answer;
	}

	#alone<T>(work: (moved: Moved) => Promise<T>, isWanted: () => boolean): Promise<T> {
		return new Promise<T>((resolve, reject) => {
			let isOver = false;
			let timer: ReturnType<typeof setTimeout> | undefined;
			const end = (how: () => void) => {
				isOver = true;
				clearTimeout(timer);
				how();
			};
			const moved = () => {
				if (isOver || !isWanted()) throw new Error("web: nobody waits for it");
				clearTimeout(timer);
				timer = setTimeout(end, this.#still, () => reject(new Error("web: nothing moves")));
			};
			(async () => {
				moved();
				return work(moved);
			})().then(
				(value) => end(() => resolve(value)),
				(error) => end(() => reject(error)),
			);
		});
	}
}
