// The plugin as somebody installs it, turned off and on again: the bridge closes, and what was saved stays.
import assert from "node:assert/strict";
import { it } from "node:test";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	type PiRoamPrincipal,
	type Reference,
	until,
} from "@earendil-works/pi-roam/v1";
import { owner as machineOwner, testServer, within } from "@earendil-works/pi-roam/v1/testing";
import { Visit } from "../contract.ts";
import { setWorld } from "../world.ts";
import { HOST, site } from "./site.ts";
import { add, as, asServer, CARRIER, carrier, handed, installed, piOf } from "./world.ts";

it("off, nothing is open; on again, what was saved is there", async () => {
	const there = await site();
	const t = await testServer({ plugins: [CARRIER], leaveOut: ["radius"] }, context);
	try {
		const { turn } = await installed(t);
		setWorld({ ask: there.ask });
		const pi = await piOf(t);
		const ana = await machineOwner(t, context);
		await assert.rejects(add(t, ana, pi, `${HOST}/play/`), "it comes turned off");
		await turn(true);
		const game = await add(t, ana, pi, `${HOST}/play/`);
		const visiting = <T>(
			visit: string,
			fn: (origin: string, cookie: string, held: Reference<typeof Visit>, ctx: Ctx<PiRoamPrincipal>) => Promise<T>,
		) =>
			as(t, ana, async (ctx) => {
				const held = await ctx.get(Visit, { workspace: pi, site: game, visit: visit.repeat(32) });
				const { url } = await held.open(
					{ framers: ["https://pi.example.org"], local: false, start: "", base: 0 },
					ctx,
				);
				const cookie = (await fetch(url, { redirect: "manual" })).headers.get("set-cookie")!.split(";")[0]!;
				await until(held.entered, (is) => is, within("the page", ctx));
				return fn(new URL(url).origin, cookie, held, ctx);
			});
		await visiting("a", async (origin, cookie, held, ctx) => {
			const headers = { cookie };
			await handed(held, { game: "level 3" }, ctx);
			assert.equal(carrier.open.size, 1);
			await turn(false);
			await assert.rejects(fetch(`${origin}/game.js`, { headers }), "nobody listens there");
			assert.equal(carrier.open.size, 0, "and its address is closed");
		}).catch((error) => {
			// Its own hold went with the plugin.
			if (error instanceof assert.AssertionError) throw error;
		});
		await turn(true);
		await visiting("b", async (origin, cookie) => {
			const script = await (await fetch(`${origin}/__pi-web/keeper.js`, { headers: { cookie } })).text();
			assert.match(script, /level 3/);
		});
	} finally {
		await t.close(context);
		there.close();
	}
});
