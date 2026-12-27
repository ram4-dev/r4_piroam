import type { Trouble } from "./contract.ts";

/** What went wrong, as a word: what a site or a provider said may hold what isn't to be shown. */
export class FeedError extends Error {
	readonly trouble: Trouble;
	constructor(trouble: Trouble) {
		super(`feed: ${trouble}`);
		this.trouble = trouble;
	}
}
/** It answers nobody now: out of money, of reach or of time. All that would be asked of it rests for a while. */
export class Silent extends FeedError {
	constructor() {
		super("model");
	}
}
/** Not the model's doing: Pi put a new version in, or the session's process ended. `asked`: it may have gone out. */
export class Cut extends Error {
	readonly asked: boolean;
	constructor(asked: boolean, cause: unknown) {
		super("feed: cut", { cause });
		this.asked = asked;
	}
}
