import type { Trouble } from "./contract.ts";

/** What went wrong, as a word: what a site or a provider said may hold what isn't to be shown. */
export class FeedError extends Error {
	readonly trouble: Trouble;
	constructor(trouble: Trouble) {
		super(`feed: ${trouble}`);
		this.trouble = trouble;
	}
}
