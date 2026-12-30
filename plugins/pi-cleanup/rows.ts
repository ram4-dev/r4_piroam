// All the rows of a selection, live. Pi hands them by pages of 50, and a page only comes to who is watching: so one watch
// is kept, and asks until it has them all. It is opened anew from time to time, so that a watch that went quiet is never
// what says that nothing is new; the one before is let go only once the new one has them all.

import {
	type Context,
	type Ctx,
	PI_WORKSPACE,
	type PiRoamPrincipal,
	reportError,
	SelectionList,
	withCancel,
} from "@earendil-works/pi-roam/v1";
import { over, soon, within } from "./limits.ts";
import { cleanupPlugin } from "./plugin.ts";

type Root = Ctx<PiRoamPrincipal>;
type Row = Awaited<ReturnType<typeof listOf>>["list"]["value"]["rows"][number];
type Scope = (fn: (root: Root) => Promise<void>, context: Context) => Promise<unknown>;

const AGAIN_MS = 1_000;
const WHOLE_MS = 60_000;

const listOf = (selection: string, screen: string, root: Root) =>
	root.get(SelectionList, { screen: cleanupPlugin.id(screen), selection, workspace: PI_WORKSPACE });

export type RowsOn = {
	readonly now: () => number;
	/** They changed. */
	readonly heard: () => void;
	/** They couldn't be read: something may go by unseen until they are. */
	readonly broke: () => void;
	/** How often it is opened anew. */
	readonly anewMs: number;
};

export class Rows {
	readonly #selection: string;
	readonly #on: RowsOn;
	#rows: readonly Row[] = [];
	#whole = false;
	#at = 0;

	constructor(selection: string, on: RowsOn) {
		this.#selection = selection;
		this.#on = on;
	}

	get rows(): readonly Row[] {
		return this.#rows;
	}

	/** Whether `rows` are all there are, as far as Pi says. */
	get whole(): boolean {
		return this.#whole;
	}

	/** When they were last read whole; 0: never, or not since that failed. */
	get at(): number {
		return this.#at;
	}

	#fail(error: unknown, context: Context): void {
		if (over(context)) return;
		reportError("cleanup: a list of Pi's can't be read whole", error, context);
		this.#at = 0;
		this.#on.broke();
	}

	/** Follows them until `context` ends; `scope` runs work as Pi's server. */
	async run(scope: Scope, context: Context): Promise<void> {
		let last: () => void = () => undefined;
		let slot = 0;
		for (let turn = 0; !over(context); turn++) {
			const { context: own, cancel } = withCancel(context);
			let whole = false;
			try {
				await within(
					`${this.#selection}, page by page`,
					new Promise<void>((settle, fail) => {
						scope(
							(root) =>
								this.#follow(slot, root, () => {
									whole = true;
									settle();
								}),
							own,
						).then(
							() => fail(new Error("it ended")),
							(error) => {
								fail(error);
								// It had them all, and follows them no more.
								if (whole && !over(own)) this.#fail(error, own);
							},
						);
					}),
					WHOLE_MS,
				);
				last();
				last = cancel;
				slot = 1 - slot;
				this.#at = this.#on.now();
				this.#on.heard();
			} catch (error) {
				// The one before goes on: it may still tell of something.
				this.#fail(error, context);
				cancel();
			}
			// None at all may be a Pi that is still starting: asked again soon, for a while.
			await soon(whole && (this.#rows.length > 0 || turn > 10) ? this.#on.anewMs : AGAIN_MS, context);
		}
		last();
	}

	async #follow(slot: number, root: Root, whole: () => void): Promise<void> {
		const list = await within("the list", listOf(this.#selection, `rows-${slot}`, root));
		const watch = await within("the list's watch", list.list.watch(root));
		let paging = true;
		const take = () => {
			if (over(root)) return;
			const { rows, moreAfter } = watch.value;
			// Not all of them: what there was stays until it is, or until that is known to fail.
			if (moreAfter) {
				if (!paging) void page().catch((error) => this.#fail(error, root));
				return;
			}
			this.#rows = rows;
			this.#whole = true;
			this.#on.heard();
		};
		const page = async () => {
			paging = true;
			while (!over(root) && watch.value.moreAfter) {
				const had = watch.value.rows.length;
				await within("the next page", list.more(root));
				for (let tries = 0; watch.value.moreAfter && watch.value.rows.length === had; tries++) {
					if (tries > 400) throw new Error("the next page never came");
					await soon(20, root);
				}
				take();
			}
			paging = false;
		};
		watch.start(async () => take());
		await page();
		take();
		whole();
		await new Promise<void>((resolve) => {
			if (over(root)) resolve();
			root.abortSignal?.addEventListener("abort", () => resolve(), { once: true });
		});
	}
}
