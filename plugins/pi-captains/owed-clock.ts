// The clock of what the collies owe an answer to: one for the whole server. It knows the collies that have something
// waiting or a session at work, and no others: with neither it has no timer, asks nothing and sends nothing.

import {
	type Ctx,
	contribute,
	epochNow,
	type FacetHost,
	type PiRoamPrincipal,
	reportError,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { ServerRuntime, serveRequestTypes } from "@earendil-works/pi-roam/v1/server";
import { homes, logbookOf, pause } from "./board-clock.ts";
import { MINUTE } from "./minute.ts";
import { OwedDesk, Unattended } from "./owed-contract.ts";
import { onOwed } from "./owed-desk.ts";
import { clockBegan, rest } from "./pauses.ts";
import { captainsPlugin } from "./plugin.ts";

type Root = Ctx<PiRoamPrincipal>;

/** After a start, so that what the restart cut off goes on first; and after something changed. */
const FIRST_MS = MINUTE / 2;
const SOON_MS = MINUTE / 60;

class Clock {
	readonly #due = new Map<string, { readonly home: WorkspaceId; at: number }>();
	/** The collies looked at now. */
	readonly #looking = new Map<string, Promise<void>>();
	#poked = Promise.withResolvers<void>();

	poke({ home, thing }: { readonly home: WorkspaceId; readonly thing: string }): void {
		this.#due.set(thing, { home, at: Math.min(this.#due.get(thing)?.at ?? Infinity, epochNow() + SOON_MS) });
		this.#wake();
	}

	async run(ctx: Root): Promise<void> {
		clockBegan(epochNow());
		await pause(FIRST_MS, ctx);
		// Once: from here on, whoever keeps a report says so.
		for (let tries = 0; ctx.abortSignal?.aborted !== true; tries++) {
			try {
				for (const home of await homes(ctx, captainsPlugin.id("owed-watch"))) {
					const thing = await logbookOf(home, ctx);
					if (thing !== undefined) this.poke({ home, thing });
				}
				break;
			} catch (error) {
				ctx.abortSignal?.throwIfAborted();
				if (tries === 0) reportError("collies: the reports that wait could not be looked for", error, ctx);
				await pause(MINUTE * Math.min(2 ** tries, 30), ctx);
			}
		}
		try {
			for (;;) {
				ctx.abortSignal?.throwIfAborted();
				const poked = this.#poked.promise;
				// Each collie at its own pace: one whose sessions are slow to answer keeps no other waiting.
				const free = [...this.#due].filter(([thing]) => !this.#looking.has(thing));
				for (const [thing, { home, at }] of free) if (at <= epochNow()) this.#start(thing, home, ctx);
				const next = Math.min(...free.filter(([thing]) => !this.#looking.has(thing)).map(([, { at }]) => at));
				await rest(next === Infinity ? undefined : Math.max(0, next - epochNow()), poked, ctx.abortSignal);
			}
		} finally {
			await Promise.all(this.#looking.values());
		}
	}

	#wake(): void {
		this.#poked.resolve();
		this.#poked = Promise.withResolvers<void>();
	}

	#start(thing: string, home: WorkspaceId, ctx: Root): void {
		// Poked while it is looked at, it is looked at again.
		this.#due.delete(thing);
		const look = this.#look(thing, home, ctx).finally(() => {
			this.#looking.delete(thing);
			this.#wake();
		});
		this.#looking.set(thing, look);
	}

	/** Never rejects. */
	async #look(thing: string, home: WorkspaceId, ctx: Root): Promise<void> {
		let wait: number | null;
		try {
			wait = await (await ctx.get(OwedDesk, { thing })).look({ home, now: epochNow() }, ctx);
		} catch (error) {
			if (ctx.abortSignal?.aborted === true) return;
			reportError("collies: what a collie has to see to could not be looked at", error, ctx);
			wait = 10 * MINUTE;
		}
		if (wait !== null)
			this.#due.set(thing, { home, at: Math.min(this.#due.get(thing)?.at ?? Infinity, epochNow() + wait) });
	}
}

export function serveOwedClock(host: FacetHost<PiRoamPrincipal>): void {
	contribute(host, captainsPlugin.id("owed-watch"), (self) => {
		const runtime = self.registry(ServerRuntime);
		serveRequestTypes(self, [Unattended]);
		self.onLive(async (ctx) => {
			const clock = new Clock();
			const stop = onOwed((desk) => clock.poke(desk));
			try {
				await runtime.value.host.root((root) => clock.run(root), ctx);
			} finally {
				stop();
			}
		});
	});
}
