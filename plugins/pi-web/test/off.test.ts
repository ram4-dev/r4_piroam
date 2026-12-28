// The plugin as somebody installs it, turned off and on again: the bridge closes, and what was saved stays.
import assert from "node:assert/strict";
import { cp, mkdir, realpath, symlink } from "node:fs/promises";
import { basename, join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context, until } from "@earendil-works/pi-roam/v1";
import { ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { owner as machineOwner, testServer, within } from "@earendil-works/pi-roam/v1/testing";
import { Visit } from "../contract.ts";
import { setWorld } from "../world.ts";
import { HOST, site } from "./site.ts";
import { add, as, asServer, CARRIER, carrier, piOf, WEB } from "./world.ts";

it("off, nothing is open; on again, what was saved is there", async () => {
	const there = await site();
	const t = await testServer({ plugins: [CARRIER], leaveOut: ["radius"] }, context);
	try {
		const to = join(t.userRoot, "pi-web");
		const own = (path: string) => !["node_modules", "test"].includes(basename(path));
		await cp(WEB, to, { recursive: true, filter: own });
		await mkdir(join(to, "node_modules"));
		const roam = "node_modules/@earendil-works";
		await symlink(await realpath(join(WEB, roam)), join(to, roam));
		await t.apply(context);
		const turn = (on: boolean) =>
			asServer(t, async (ctx) => {
				const { plugins } = (await t.host.registry(ServerRuntime, context)).value;
				const answer = await plugins.change(
					{ kind: "switch", request: { plugins: ["ram4.web"], on } } as never,
					ctx,
				);
				assert.notEqual((answer as { kind: string }).kind, "refused", JSON.stringify(answer));
			});
		setWorld({ ask: there.ask });
		const pi = await piOf(t);
		const ana = await machineOwner(t, context);
		await assert.rejects(add(t, ana, pi, `${HOST}/play/`), "it comes turned off");
		await turn(true);
		const game = await add(t, ana, pi, `${HOST}/play/`);
		const visiting = <T>(visit: string, fn: (origin: string, cookie: string) => Promise<T>) =>
			as(t, ana, async (ctx) => {
				const held = await ctx.get(Visit, { workspace: pi, site: game, visit: visit.repeat(32) });
				const { url } = await held.open({ framers: ["https://pi.example.org"], local: false }, ctx);
				const cookie = (await fetch(url, { redirect: "manual" })).headers.get("set-cookie")!.split(";")[0]!;
				await until(held.entered, (is) => is, within("the page", ctx));
				return fn(new URL(url).origin, cookie);
			});
		await visiting("a", async (origin, cookie) => {
			const headers = { cookie, "content-type": "application/json" };
			await fetch(`${origin}/__pi-web/keeper.js`, { headers });
			const body = '{"game":"level 3"}';
			assert.equal((await fetch(`${origin}/__pi-web/keep`, { method: "POST", headers, body })).status, 200);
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
